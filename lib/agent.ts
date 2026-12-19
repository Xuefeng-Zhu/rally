/**
 * Orchestration: Linq webhook event -> policy -> Nebius brain -> plan state machine -> Linq sends.
 * All I/O goes through `deps` so it can be tested without network.
 */
import { randomUUID } from "node:crypto";
import { env } from "./env";
import { getKV } from "./store";
import { bridgeMessage, privateCommand, sharedPoll, tickShared } from "./bridge";
import { WA, WINDOW_MS, sendWhatsApp } from "./whatsapp";
import { personId, chatPublicId, normalizeHandle } from "./hash";
import { redactText } from "./redact";
import { detectLang, groupLang, type Lang } from "./lang";
import { gate, finalize, topicKey, type BrainOutput, type PolicyContext } from "./policy";
import { runBrain, type LLM } from "./brain";
import * as P from "./plan";
import { rsvpPrompt } from "./rsvp";
import { copy, pick } from "./copy";
import { formatWhen, localDay } from "./time";
import { toNebiusTelemetryJson } from "./nebius/badge-helper";
import { createLinqClient, URL_IN_TEXT, type LinqClient, type TextPart } from "./linq";
import { pingRealUser } from "./telemetry";
import {
  firstTimeEvent, loadChat, saveChat, loadPlan, savePlan, planIdForPoll, pushTurn, setBadge, recordLatency, type ChatState,
} from "./state";

export interface AgentDeps {
  linq: LinqClient;
  whatsapp?: typeof sendWhatsApp;
  llm?: LLM;
  ping?: (handle: string) => Promise<unknown>;
  now?: () => number;
}

export function defaultDeps(): AgentDeps {
  return { linq: createLinqClient(), ping: (h) => pingRealUser(h) };
}

// ---------- webhook payload parsing (2026-02-03 and 2025-01-01 shapes) ----------
export interface InboundMessage {
  sentAt?: number;
  eventId: string;
  chatId: string;
  isGroup: boolean;
  sender: string;
  text: string;
  mentionedMe: boolean;
  service?: string;
}

type AnyObj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function parseMessageReceived(evt: AnyObj): InboundMessage | null {
  if (evt?.event_type !== "message.received") return null;
  const d = evt.data ?? {};
  const v2026 = !!d.chat;
  const chatId: string | undefined = v2026 ? d.chat?.id : d.chat_id;
  const isGroup: boolean = Boolean(v2026 ? d.chat?.is_group : d.is_group);
  const senderH = v2026 ? d.sender_handle : d.from_handle;
  const sender: string | undefined = senderH?.handle ?? d.from;
  const isMe = Boolean(senderH?.is_me || d.is_from_me || d.direction === "outbound");
  const parts: AnyObj[] = (v2026 ? d.parts : d.message?.parts) ?? [];
  const textParts = parts.filter((p) => p?.type === "text");
  const text = textParts.map((p) => String(p.value ?? "")).join("\n").trim();
  const mentionedMe = textParts.some((p) => Array.isArray(p.mentions) && p.mentions.some((m: AnyObj) => m?.is_me));
  if (!chatId || chatId.startsWith(WA) || !sender || isMe || !text) return null;
  return { eventId: String(evt.event_id ?? randomUUID()), chatId, isGroup, sender, text, mentionedMe, service: d.service };
}

export interface PollVote {
  eventId: string;
  chatId: string;
  messageId: string;
  optionId: string;
  voter: string;
  op: "add" | "remove";
}

export function parsePollVote(evt: AnyObj): PollVote | null {
  if (evt?.event_type !== "poll.vote.added" && evt?.event_type !== "poll.vote.removed") return null;
  const d = evt.data ?? {};
  if (d.sender_handle?.is_me) return null;
  if (!d.message_id || !d.option_id || !d.sender_handle?.handle) return null;
  return {
    eventId: String(evt.event_id ?? randomUUID()),
    chatId: d.chat?.id ?? d.chat_id,
    messageId: d.message_id,
    optionId: d.option_id,
    voter: d.sender_handle.handle,
    op: evt.event_type === "poll.vote.added" ? "add" : "remove",
  };
}

// ---------- outbound ----------
async function sendText(chat: ChatState, deps: AgentDeps, part: TextPart) {
  if (chat.chatId.startsWith(WA)) {
    const now = deps.now?.() ?? Date.now();
    if (!chat.lastInboundAt || now - chat.lastInboundAt >= WINDOW_MS) throw new Error("WhatsApp reply window closed");
    await (deps.whatsapp ?? sendWhatsApp)(chat.chatId, part.value);
  } else {
    await deps.linq.sendText(chat.chatId, part);
  }
}

// Invites, private relays and shared plan updates stay out of both the public mirror
// and the model history. Sending to another room must never overwrite its chat state.
function privateSender(deps: AgentDeps, current?: ChatState, planId?: string) {
  return async (id: string, text: string) => {
    const here = current?.chatId === id;
    const day = localDay(env.timezone, new Date(deps.now?.() ?? Date.now()));
    if (here) {
      if (current.totalToday >= env.hardDailyCap) throw new Error("Message cap reached");
      await sendText(current, deps, { type: "text", value: text });
      current.outboundCount++;
      current.totalToday++;
      return;
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      const old = await getKV().get<ChatState>("chat:" + id);
      if (!old || old.muted || old.planId !== (current?.planId ?? planId)) throw new Error("Chat no longer receiving updates");
      const total = old.day === day ? old.totalToday : 0;
      if (total >= env.hardDailyCap) throw new Error("Message cap reached");
      const next = { ...old, day, totalToday: total + 1, outboundCount: old.outboundCount + 1 };
      if (old.day !== day) Object.assign(next, { proactiveToday: 0, spokenTopics: [] });
      if (await getKV().compareAndSet("chat:" + id, old, next, 7 * 86400)) {
        await sendText(next, deps, { type: "text", value: text });
        return;
      }
    }
    throw new Error("Chat busy");
  };
}

export async function say(chat: ChatState, deps: AgentDeps, part: string | TextPart, meta: { startedAt?: number; model?: string; decision?: string } = {}) {
  const p: TextPart = typeof part === "string" ? { type: "text", value: part } : part;
  if (!p.value.trim()) return;
  if (chat.totalToday >= env.hardDailyCap) return;
  // Linq: no links in the first outbound message of a chat. Split the link into a follow-up.
  let follow: string | null = null;
  if (chat.outboundCount === 0 && URL_IN_TEXT.test(p.value)) {
    const m = p.value.match(/\bhttps?:\/\/\S+|\bwww\.\S+/i);
    follow = m ? m[0] : null;
    p.value = p.value.replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, "").trim() || "👋";
  }
  await sendText(chat, deps, p);
  chat.outboundCount++;
  chat.totalToday++;
  const now = deps.now?.() ?? Date.now();
  const latency = meta.startedAt ? now - meta.startedAt : undefined;
  if (latency != null) await recordLatency(latency);
  chat.history.push({ who: "Rally", text: p.value, at: now });
  await pushTurn({ id: randomUUID(), at: new Date(now).toISOString(), chat: chatPublicId(chat.chatId), group: chat.isGroup, role: "rally", who: "rally", text: redactText(p.value), latency_ms: latency, model: meta.model, decision: meta.decision });
  if (follow) await say(chat, deps, follow);
}

function describeOption(plan: P.Plan, idx: number): string {
  const o = plan.options[idx];
  const when = formatWhen(o.startISO, env.timezone, plan.lang);
  return [plan.topic, o.label, when && !o.label.includes(when) ? `(${when})` : "", o.place && !o.label.includes(o.place) ? `@ ${o.place}` : ""]
    .filter(Boolean)
    .join(" ");
}

function icsUrl(planId: string): string | null {
  return env.publicBaseUrl ? `${env.publicBaseUrl}/api/ics/${planId}` : null;
}

async function announceLock(chat: ChatState, plan: P.Plan, deps: AgentDeps, startedAt?: number) {
  const idx = plan.lockedOption ?? 0;
  await say(chat, deps, pick(copy.locked, plan.lang)(describeOption(plan, idx)) + "\n" + rsvpPrompt(plan), { startedAt, decision: "lock" });
  const url = icsUrl(plan.id);
  if (url && plan.eventStartISO) await say(chat, deps, `${pick(copy.icsLine, plan.lang)} ${url}`);
}

async function participantsFor(chat: ChatState, deps: AgentDeps): Promise<string[]> {
  try {
    const c = await deps.linq.getChat(chat.chatId);
    chat.service = c.service ?? chat.service;
    const hs = (c.handles ?? []).filter((h) => !h.is_me && h.status !== "left").map((h) => h.handle);
    if (hs.length) return hs;
  } catch {
    /* fall back to who has spoken */
  }
  return chat.knownHandles;
}

async function startPlan(chat: ChatState, sender: string, out: BrainOutput, deps: AgentDeps, startedAt: number, model?: string) {
  const now = deps.now?.() ?? Date.now();
  const lang: Lang = out.lang ?? chat.lang;
  // Only an open vote may be revised in place. Past calendar links must keep their original identity.
  const previous = await loadPlan(chat.planId);
  if (previous?.bridge && P.isCollecting(previous)) return;
  let plan = previous && P.isCollecting(previous) ? previous : P.newPlan(randomUUID(), chat.chatId, now, lang);
  plan.organizer = normalizeHandle(sender);
  const options: P.PlanOption[] = (out.options ?? []).map((o) => ({ label: o.label, startISO: o.start_iso ?? null, place: o.place ?? null }));
  const participants = chat.isGroup ? await participantsFor(chat, deps) : chat.knownHandles;
  // Native polls: iMessage only, chat must already exist (it does: we are replying to an inbound message).
  const nativePoll = chat.isGroup && (chat.service ?? "iMessage") === "iMessage";
  plan = P.proposeOptions(plan, { topic: out.topic || "plan", options, participants, voteMode: nativePoll ? "poll" : "numbered", now, lang });

  await say(chat, deps, out.reply || (lang === "zh" ? "我来发个投票：" : "Let me put it to a vote:"), { startedAt, model, decision: "propose" });
  if (plan.voteMode === "poll") {
    try {
      const env2 = await deps.linq.createPoll(chat.chatId, plan.options.map((o) => o.label), `poll-${plan.id}`);
      plan.pollMessageId = env2.message_id;
      for (const o of env2.poll?.options ?? []) {
        const i = plan.options.findIndex((x) => x.label.slice(0, 80) === o.text && !x.linqOptionId);
        if (i >= 0) plan.options[i].linqOptionId = o.option_id;
      }
    } catch (err) {
      console.warn("[rally] native poll failed, falling back to numbered", (err as Error).message);
      plan.voteMode = "numbered";
    }
  }
  if (plan.voteMode === "numbered") {
    const list = plan.options.map((o, i) => `${i + 1}. ${o.label}`).join("\n");
    const hint = env.bridgeReady ? (lang === "zh" ? "\n跨平台邀请朋友？请在投票前发送 Rally share。" : "\nInviting friends? Send Rally share before voting.") : "";
    await say(chat, deps, `${pick(copy.pollFallbackIntro, lang)}\n${list}${hint}`);
  }
  chat.planId = plan.id;
  await savePlan(plan);
}

// ---------- main handlers ----------
export async function handleInbound(msg: InboundMessage, deps: AgentDeps, startedAt = Date.now()): Promise<{ decision: string; planId?: string }> {
  if (!(await firstTimeEvent(msg.eventId))) return { decision: "duplicate event" };
  const now = deps.now?.() ?? Date.now();
  if (deps.ping) await Promise.allSettled([deps.ping(msg.sender)]);

  const chat = await loadChat(msg.chatId, msg.isGroup, localDay(env.timezone, new Date(now)));
  // Only inbound chat metadata can correct the stored type. Reminder checks have no such metadata.
  chat.isGroup = msg.isGroup;
  if (!chat.knownHandles.includes(msg.sender)) chat.knownHandles.push(msg.sender);
  if (msg.service) chat.service = msg.service;
  chat.lastInboundAt = Math.max(chat.lastInboundAt ?? 0, Math.min(now, msg.sentAt ?? now));
  let plan = await loadPlan(chat.planId);
  if (privateCommand(msg.text) || plan?.bridge) {
    const result = await bridgeMessage(chat, msg, plan, now, privateSender(deps, chat, plan?.id));
    if (result) {
      await saveChat(chat);
      return { decision: result, planId: chat.planId };
    }
  }
  const who = personId(msg.sender);
  chat.history.push({ who, text: msg.text, at: now });
  chat.lang = groupLang(chat.history.filter((h) => h.who !== "Rally").slice(-8).map((h) => h.text));
  await pushTurn({ id: randomUUID(), at: new Date(now).toISOString(), chat: chatPublicId(chat.chatId), group: chat.isGroup, role: "user", who, text: redactText(msg.text) });

  const vote = plan && P.isCollecting(plan) ? P.parseNumberedVote(msg.text, plan.options.length) : null;
  const ctx: PolicyContext = {
    text: msg.text, isGroup: chat.isGroup, mentionedByLinq: msg.mentionedMe, muted: chat.muted,
    planStatus: plan?.status ?? "idle", isNumberedVote: !!vote, proactiveToday: chat.proactiveToday,
    totalToday: chat.totalToday, proactiveCap: env.proactiveDailyCap, hardCap: env.hardDailyCap, spokenTopics: chat.spokenTopics,
  };
  const g = gate(ctx);
  let decision = g.reason;

  try {
    if (g.forced === "help") {
      const welcome = chat.chatId.startsWith(WA)
        ? "Hi, I’m Rally 👋 Send JOIN and your invite code, or ask me to plan dinner. Send Rally share before voting to invite friends from iMessage."
        : pick(copy.welcome, detectLang(msg.text) === "zh" ? "zh" : chat.lang);
      await say(chat, deps, welcome, { startedAt, decision: "welcome" });
    } else if (g.forced === "mute") {
      chat.muted = true;
      await say(chat, deps, pick(copy.mutedAck, chat.lang), { startedAt, decision: "mute" });
    } else if (g.forced === "unmute") {
      chat.muted = false;
      await say(chat, deps, pick(copy.unmutedAck, chat.lang), { startedAt, decision: "unmute" });
    } else if (g.forced === "record_vote" && plan && vote) {
      plan = P.recordVote(plan, msg.sender, vote, now);
      const win = P.decideLock(plan);
      if (win != null) {
        plan = P.lock(plan, win, now);
        await announceLock(chat, plan, deps, startedAt);
      } else if (!chat.isGroup) {
        await say(chat, deps, pick(copy.voteNoted, chat.lang), { startedAt, decision: "vote" });
      }
      await savePlan(plan);
    } else if (g.callLLM) {
      if (g.addressed && !chat.chatId.startsWith(WA)) void deps.linq.startTyping(chat.chatId);
      const history = chat.history.slice(0, -1).map((h) => ({ who: h.who === "Rally" ? "Rally" : `p${h.who.slice(2, 6)}`, text: h.text }));
      const run = await runBrain({ text: msg.text, history, isGroup: chat.isGroup, addressed: g.addressed, plan, lang: chat.lang, tz: env.timezone, now: new Date(now) }, deps.llm);
      if (run.telemetry) await setBadge({ ...toNebiusTelemetryJson(run.telemetry), at: new Date().toISOString() });
      const fin = finalize(ctx, g, run.output);
      decision = fin.reason;
      const out = run.output;
      const model = run.telemetry?.model;
      if (fin.speak) {
        if (fin.proactive) chat.proactiveToday++;
        if (out.topic) chat.spokenTopics.push(topicKey(out.topic));
        if (out.action === "propose_options" && (out.options?.length ?? 0) >= 2) {
          await startPlan(chat, msg.sender, out, deps, startedAt, model);
        } else if (out.action === "lock_plan" && plan && P.isCollecting(plan) && out.lock_option != null && out.lock_option < plan.options.length) {
          plan = P.lock(plan, out.lock_option, now);
          await savePlan(plan);
          await announceLock(chat, plan, deps, startedAt);
        } else if (out.action === "cancel_plan" && plan && !plan.bridge && plan.status !== "cancelled") {
          plan = P.cancel(plan, now);
          await savePlan(plan);
          await say(chat, deps, out.reply || pick(copy.cancelled, chat.lang), { startedAt, model, decision });
        } else {
          await say(chat, deps, out.reply || pick(copy.voteNoted, chat.lang), { startedAt, model, decision });
        }
      }
    }
  } finally {
    await saveChat(chat);
  }
  return { decision, planId: chat.planId };
}

export async function handlePollVote(v: PollVote, deps: AgentDeps): Promise<{ decision: string }> {
  if (!(await firstTimeEvent(v.eventId))) return { decision: "duplicate event" };
  const planId = await planIdForPoll(v.messageId);
  let plan = await loadPlan(planId ?? undefined);
  if (!plan || !P.isCollecting(plan)) return { decision: "no active plan for poll" };
  const idx = plan.options.findIndex((o) => o.linqOptionId === v.optionId);
  if (idx < 0) return { decision: "unknown option" };
  const now = deps.now?.() ?? Date.now();
  if (deps.ping) await Promise.allSettled([deps.ping(v.voter)]);
  if (plan.bridge) return { decision: await sharedPoll(plan, v, now, privateSender(deps, undefined, plan.id)) };
  plan = P.recordVote(plan, v.voter, [idx], now, v.op);
  const win = P.decideLock(plan);
  if (win != null) {
    plan = P.lock(plan, win, now);
    const chat = await loadChat(plan.chatId, true, localDay(env.timezone, new Date(now)));
    await announceLock(chat, plan, deps);
    await saveChat(chat);
  }
  await savePlan(plan);
  return { decision: win != null ? "locked" : "vote recorded" };
}

/** Cron tick: one nudge per collecting plan (one person at a time), reminders on the event day. */
export async function tick(deps: AgentDeps, planIds: string[]): Promise<{ nudged: number; reminded: number }> {
  const now = deps.now?.() ?? Date.now();
  let nudged = 0, reminded = 0;
  for (const id of planIds) {
    let plan = await loadPlan(id);
    if (!plan) continue;
    if (plan.bridge) {
      const result = await tickShared(plan, now, privateSender(deps, undefined, plan.id));
      if (result === "reminder") reminded++;
      if (result === "nudge") nudged++;
      continue;
    }
    const chat = await loadChat(plan.chatId, true, localDay(env.timezone, new Date(now)));
    if (chat.muted || (chat.chatId.startsWith(WA) && now - (chat.lastInboundAt ?? 0) >= WINDOW_MS)) continue;
    const target = P.nextNudge(plan, now, env.nudgeAfterMin);
    if (target) {
      const text = pick(copy.nudge, plan.lang);
      // mention needs a group chat; 👋 is 2 UTF-16 units
      await say(chat, deps, chat.isGroup ? { type: "text", value: text, mention: target, mention_range: [0, 2] } : text, { decision: "nudge" });
      plan = P.markNudged(plan, target, now);
      nudged++;
    }
    if (P.dueForReminder(plan, now)) {
      // Claim the reminder without overwriting a concurrent RSVP. A changed plan is retried next tick.
      const next = P.markReminded(plan, now);
      if (!await getKV().compareAndSet("plan:" + id, plan, next, 30 * 86400)) continue;
      await say(chat, deps, pick(copy.reminder, plan.lang)(describeOption(plan, plan.lockedOption ?? 0)), { decision: "reminder" });
      reminded++;
    }
    if (target) await savePlan(plan);
    if (target || P.dueForReminder(plan, now)) await saveChat(chat);
  }
  return { nudged, reminded };
}

export { detectLang };
