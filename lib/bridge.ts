import { randomBytes } from "node:crypto";
import { normalizeHandle } from "./hash";
import { env } from "./env";
import { getKV } from "./store";
import { loadPlan, type ChatState } from "./state";
import * as P from "./plan";
import { attendanceLine, canRSVP, parseRSVP, respond, rsvpLabel, rsvpPrompt, guestHelp } from "./rsvp";
import { isMuteCommand, isUnmuteCommand } from "./policy";
import { formatWhen } from "./time";
import { WINDOW_MS } from "./whatsapp";
import type { InboundMessage, PollVote } from "./agent";

type Shared = P.Plan & { bridge: NonNullable<P.Plan["bridge"]> };
type Send = (chatId: string, text: string) => Promise<void>;
const day = WINDOW_MS / 1000;
const prefix = /^@?rally[\s,，:：]+/i;
const commands = /^(share|join|status|leave|chat|say|invite|共享|加入|进度|退出)(?:\s|$)/i;
const unavailable = "This invite is invalid, expired or closed. Ask the organizer for a new one.";

export function privateCommand(text: string) {
  return !!parseRSVP(text.trim().replace(prefix, "")) || /\bjoin\s+[a-f\d]{12}\b/i.test(text) || commands.test(text.trim().replace(prefix, "")) || /^start\s+[a-z0-9]{6}$/i.test(text.trim());
}

function summary(p: P.Plan) {
  if (p.status === "cancelled") return "This shared plan has been cancelled.";
  const counts = P.tally(p);
  const option = (i: number) => {
    const o = p.options[i];
    const when = formatWhen(o.startISO, env.timezone, p.lang);
    return [o.label, when && `${when} (${env.timezone})`, o.place].filter(Boolean).join(" · ");
  };
  if (p.lockedOption != null) {
    const link = p.eventStartISO && env.publicBaseUrl
      ? `\n${env.publicBaseUrl}/api/ics/${p.id}` : "\nNo calendar file • no start time was set.";
    return `Locked ✅ ${p.topic} — ${option(p.lockedOption)}\n${attendanceLine(p)}\n${rsvpPrompt(p)}${link}`;
  }
  return [p.topic, ...counts.map((n,i) => `${i+1}. ${option(i)} — ${n} vote${n===1?"":"s"}`),
    `${Object.keys(p.votes).length}/${p.participants.length} voted. Reply with a number.${p.bridge ? " Rally leave exits the plan." : ""}`].join("\n");
}

// Re-read and reapply pure changes on contention. Only the successful writer sends notifications.
async function changePlan(id: string, apply: (p: P.Plan) => P.Plan | string): Promise<P.Plan | string> {
  for (let i = 0; i < 12; i++) {
    const old = await loadPlan(id);
    if (!old) return unavailable;
    const next = apply(structuredClone(old));
    if (typeof next === "string") return next;
    if (await getKV().compareAndSet("plan:" + id, old, next, 30 * day)) return next;
  }
  return "Several replies arrived together. Please try again.";
}

async function change(id: string, apply: (p: Shared) => P.Plan | string): Promise<Shared | string> {
  const updated = await changePlan(id, p => p.bridge ? apply({ ...p, bridge: p.bridge }) : unavailable);
  if (typeof updated === "string") return updated;
  return updated.bridge ? { ...updated, bridge: updated.bridge } : unavailable;
}

async function broadcast(p: Shared, send: Send, text: string, except?: string) {
  const results = await Promise.allSettled(p.bridge.rooms.filter(r => r.id !== except).map(r => send(r.id, text)));
  if (results.some(r => r.status === "rejected")) console.warn("[rally] shared update incomplete; participants can request Rally status");
}

function ballot(p: Shared, room: string, voter: string, indexes: number[], now: number, op: "add"|"remove"|"set") {
  const member = p.bridge.rooms.find(r => r.id === room);
  if (!member || !P.isCollecting(p)) return "Voting is closed.";
  const who = normalizeHandle(voter);
  if (!member.voters.includes(who)) {
    if (room !== p.chatId || !who) return "You haven't joined this plan.";
    member.voters.push(who);
  }
  const voted = P.recordVote(p, who, indexes, now, op);
  const winner = p.bridge.rooms.length >= 2 ? P.decideLock(voted) : null;
  return winner == null ? voted : P.lock(voted, winner, now);
}

export async function sharedPoll(plan: P.Plan, v: PollVote, now: number, send: Send) {
  const updated = await change(plan.id, p => {
    const i = p.options.findIndex(o => o.linqOptionId === v.optionId);
    if (p.pollMessageId !== v.messageId || v.chatId !== p.chatId || i < 0) return "invalid poll";
    return ballot(p, p.chatId, v.voter, [i], now, v.op);
  });
  if (typeof updated === "string") return updated;
  await broadcast(updated, send, summary(updated));
  return updated.lockedOption != null ? "locked" : "vote recorded";
}

async function share(plan: P.Plan, now: number) {
  const code = randomBytes(6).toString("hex").toUpperCase();
  if (!await getKV().setNX("invite:" + code, plan.id, { ttlSec: day })) return "Please try sharing again.";
  const voters = [...new Set(plan.participants.map(normalizeHandle))];
  const votes = Object.fromEntries(Object.entries(plan.votes).map(([id, picks]) => [normalizeHandle(id), picks]));
  const next = { ...plan, votes, participants: voters, bridge: {
    code, expires: now + WINDOW_MS, rooms: plan.bridge?.rooms ?? [{ id: plan.chatId, voters }],
  }};
  if (!await getKV().compareAndSet("plan:" + plan.id, plan, next, 30 * day)) return "This plan changed. Send Rally share again.";
  return `Send friends this private invite. Have them message Rally in either app within 24 hours.\nJOIN ${code}\nAnyone with the code can see the plan and vote. Wait for friends to join before voting.`;
}

export async function bridgeMessage(chat: ChatState, msg: InboundMessage, plan: P.Plan | null, now: number, send: Send): Promise<string | null> {
  const cmd = msg.text.trim().replace(prefix, "");
  const answer = parseRSVP(cmd);
  if (chat.isGroup && !(answer && plan && canRSVP(plan)) && !prefix.test(msg.text.trim()) && !msg.mentionedMe &&
      !P.parseNumberedVote(cmd, plan?.options.length ?? 0) && !/^join\s/i.test(cmd)) return "quiet";
  const who = normalizeHandle(msg.sender);
  const host = plan?.chatId === chat.chatId && plan.organizer === who;
  const reply = async (text: string, decision = "bridge") => { await send(chat.chatId, text); return decision; };
  if (answer) {
    if (!plan) return reply("Start or join a plan first. RSVP opens after the vote.");
    if (answer === "invalid") return reply(guestHelp(plan));
    if (answer === "count") {
      if (!canRSVP(plan)) return reply(plan.status === "cancelled" ? "This plan has been cancelled." : "RSVP opens when the plan locks.");
      return reply(plan.topic + "\n" + attendanceLine(plan) + "\n" + rsvpPrompt(plan), "headcount");
    }
    const updated = await changePlan(plan.id, p => respond(p, chat.chatId, who, answer, now));
    if (typeof updated === "string") return reply(updated);
    const tally = updated.topic + "\n" + attendanceLine(updated);
    const label = rsvpLabel(answer, updated.lang);
    const ack = updated.lang === "zh" ? `已确认${label}。` : `RSVP recorded: ${label}.`;
    // Only aggregate totals travel to other rooms. No identities or raw replies.
    await Promise.all([
      send(chat.chatId, ack + "\n" + tally),
      updated.bridge && broadcast({ ...updated, bridge: updated.bridge }, send, tally, chat.chatId),
    ]);
    return "rsvp";
  }
  if (/^start\s+[a-z0-9]{6}$/i.test(cmd)) return "sandbox pairing";
  if (/^(share|共享|invite)$/i.test(cmd)) {
    if (!env.bridgeReady) return reply("WhatsApp sharing isn’t connected yet.");
    if (!plan || !P.isCollecting(plan)) return reply("Ask me to plan something, then send Rally share before voting.");
    if (!host) return reply("Only the organizer can create an invite.");
    return reply(await share(plan, now), "invite");
  }
  if (/^(join|加入)\b/i.test(cmd) || cmd.startsWith("加入")) {
    if (chat.isGroup) return reply("Send the invite to Rally in a direct chat.");
    const code = cmd.split(/\s+/)[1]?.toUpperCase();
    const id = env.bridgeReady && /^[0-9A-F]{12}$/.test(code ?? "") ? await getKV().get<string>("invite:" + code) : null;
    if (!id) return reply(unavailable);
    if (plan && plan.id !== id && P.isCollecting(plan)) return reply("Finish or leave your current plan first.");
    const updated = await change(id, p => {
      if (!P.isCollecting(p) || p.bridge.code !== code || p.bridge.expires <= now) return unavailable;
      if (p.bridge.rooms.some(r => r.id === chat.chatId)) return summary(p);
      if (p.bridge.rooms.length >= 12) return "This plan is full.";
      return { ...p, participants: [...new Set([...p.participants, who])],
        bridge: { ...p.bridge, rooms: [...p.bridge.rooms, { id: chat.chatId, voters: [who] }] } };
    });
    if (typeof updated === "string") return reply(updated);
    chat.planId = id;
    await Promise.allSettled([send(chat.chatId, "Joined ✅\n" + summary(updated)),
      send(updated.chatId, `A chat joined. ${updated.participants.length} people can vote. Send Rally status for the tally.`)]);
    return "joined";
  }
  const room = plan?.bridge?.rooms.find(r => r.id === chat.chatId);
  if (!room || !plan?.bridge) {
    if (plan && !plan.bridge && /^(status|进度)$/i.test(cmd)) return reply(summary(plan));
    if (privateCommand(msg.text)) return reply("Start a plan and send Rally share, or send JOIN followed by your invite code.");
    return null;
  }
  if (isMuteCommand(msg.text) || isUnmuteCommand(msg.text)) {
    chat.muted = !isUnmuteCommand(msg.text);
    if (chat.muted) await change(plan.id, p => ({ ...p, bridge: { ...p.bridge, rooms:
      p.bridge.rooms.map(r => r.id === chat.chatId ? { ...r, relay: false } : r) } }));
    return reply(chat.muted ? "Shared updates muted. Send Rally back to resume." : "Shared updates are back.");
  }
  if (/^(status|进度)$/i.test(cmd)) return reply(summary(plan));
  if (/^(leave|退出)$/i.test(cmd)) {
    if (chat.chatId === plan.chatId) return reply("The organizer can send Rally cancel to end this plan.");
    const updated = await change(plan.id, p => {
      const rooms = p.bridge.rooms.filter(r => r.id !== chat.chatId);
      const participants = [...new Set(rooms.flatMap(r => r.voters))];
      const votes = Object.fromEntries(Object.entries(p.votes).filter(([k]) => participants.includes(k)));
      const rsvps = Object.fromEntries(Object.entries(p.rsvps ?? {}).filter(([k]) => participants.includes(k)));
      return { ...p, participants, votes: P.isCollecting(p) ? votes : p.votes, rsvps, bridge: { ...p.bridge, rooms } };
    });
    if (typeof updated === "string") return reply(updated);
    if (canRSVP(updated) && updated.participants.length !== plan.participants.length) {
      await broadcast(updated, send, updated.topic + "\n" + attendanceLine(updated));
    }
    delete chat.planId;
    return reply("You left the shared plan.", "left");
  }
  if (plan.status === "cancelled") return privateCommand(msg.text) ? reply(summary(plan)) : null;
  if (prefix.test(msg.text.trim()) && /^chat (on|off)$/i.test(cmd) && !chat.isGroup) {
    const relay = /on$/i.test(cmd);
    const updated = await change(plan.id, p => ({ ...p, bridge: { ...p.bridge, rooms:
      p.bridge.rooms.map(r => r.id === chat.chatId ? { ...r, relay } : r) } }));
    return reply(typeof updated === "string" ? updated : relay
      ? "Plan chat is on. Only messages starting with Rally say go to other opted-in chats. Rally chat off stops sharing."
      : "Plan chat is off.");
  }
  if (prefix.test(msg.text.trim()) && /^say\s+/i.test(cmd)) {
    if (chat.isGroup || !room.relay) return reply("Both people must send Rally chat on in direct chats first.");
    const body = cmd.slice(4).trim();
    if (body.length > 500 || /\bjoin\s+[a-f\d]{12}/i.test(body)) return reply("Use up to 500 characters and keep invite codes private.");
    const peers = plan.bridge.rooms.filter(r => r.id !== chat.chatId && r.relay);
    if (!peers.length) return reply("No other chats have opted in yet.");
    const sent = await Promise.allSettled(peers.map(r => send(r.id, "Plan chat · " + body)));
    return reply(`Sent to ${sent.filter(r => r.status === "fulfilled").length} of ${peers.length} opted-in chats.`, "relay");
  }
  const lock = cmd.match(/^(?:lock|定)\s*([1-4])$/i);
  const cancel = /^(cancel|取消)$/i.test(cmd);
  const vote = P.parseNumberedVote(cmd, plan.options.length);
  if (lock || cancel || vote) {
    const updated = await change(plan.id, p => {
      if ((cancel || lock) && !host) return "Only the organizer can lock or cancel.";
      if (cancel) return P.cancel(p, now);
      if (!P.isCollecting(p)) return summary(p);
      if (lock) return Number(lock[1]) <= p.options.length ? P.lock(p, Number(lock[1])-1, now) : "Choose an option on the list.";
      return ballot(p, chat.chatId, who, vote!, now, "set");
    });
    if (typeof updated === "string") return reply(updated);
    await broadcast(updated, send, summary(updated));
    return cancel ? "cancelled" : updated.lockedOption != null ? "locked" : "vote recorded";
  }
  if (privateCommand(msg.text)) return reply("Try Rally status, Rally leave or Rally chat on.");
  if (!P.isCollecting(plan)) return null;
  if (chat.isGroup && !msg.mentionedMe && !prefix.test(msg.text)) return "quiet";
  return reply("Reply with a number to vote, or send Rally status. The organizer can send Rally lock 2 or Rally cancel.");
}

export async function tickShared(p: P.Plan, now: number, send: Send) {
  if (P.dueForReminder(p, now)) {
    const updated = await change(p.id, latest => P.dueForReminder(latest, now) ? P.markReminded(latest, now) : "skip");
    if (typeof updated !== "string") {
      await broadcast(updated, send, "Reminder 👋\n" + summary(updated));
      return "reminder";
    }
  }
  const target = P.nextNudge(p, now, env.nudgeAfterMin);
  if (!target) return;
  const updated = await change(p.id, latest => P.nextNudge(latest, now, env.nudgeAfterMin) === target
    ? P.markNudged(latest, target, now) : "skip");
  if (typeof updated === "string") return;
  const room = updated.bridge.rooms.find(r => r.voters.includes(target));
  if (room) {
    await send(room.id, "Still deciding? Reply with a number to vote.").catch(() => undefined);
    return "nudge";
  }
}
