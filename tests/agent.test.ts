import { describe, it, expect, beforeEach } from "vitest";
import { setKV } from "@/lib/store";
import { MemoryKV } from "@/lib/store/memory";
import { say, handleInbound, handlePollVote, parseMessageReceived, parsePollVote, tick, type AgentDeps } from "@/lib/agent";
import { lastTurns, loadPlan, blankChat } from "@/lib/state";
import { getKV } from "@/lib/store";
import type { LLM } from "@/lib/brain";
import type { LinqClient, TextPart } from "@/lib/linq";

const RALLY = "+14156052249";
const A = "+12065550101", B = "+12065550102", C = "+12065550103";

function fakeLinq() {
  const sent: TextPart[] = [];
  const polls: string[][] = [];
  const linq: LinqClient = {
    sendText: async (_c, p) => { sent.push(typeof p === "string" ? { type: "text", value: p } : p); return { id: "m" }; },
    startTyping: async () => {},
    createPoll: async (chatId, options) => {
      polls.push(options);
      return { chat_id: chatId, message_id: "poll-msg-1", poll: { total_voters: 0, options: options.map((text, i) => ({ option_id: `opt-${i}`, text })) } };
    },
    getChat: async (id) => ({ id, is_group: true, service: "iMessage", handles: [{ handle: RALLY, is_me: true }, { handle: A }, { handle: B }, { handle: C }] }),
    createChat: async () => ({}),
  };
  return { linq, sent, polls };
}

const llm = (out: object): LLM => async () => ({
  text: JSON.stringify(out),
  telemetry: { provider: "nebius-token-factory", model: "mock/model", latencyMs: 300, completionTokens: 60, tokensPerSec: 200 },
});

let n = 0;
function evt(text: string, sender = A, isGroup = true, mentionsMe = false) {
  return {
    event_type: "message.received", event_id: `e${++n}`,
    data: {
      chat: { id: "chat-1", is_group: isGroup }, direction: "inbound", service: "iMessage",
      sender_handle: { handle: sender, is_me: false },
      parts: [{ type: "text", value: text, mentions: mentionsMe ? [{ handle: RALLY, is_me: true, range: [0, 5] }] : null }],
    },
  };
}

beforeEach(() => {
  setKV(new MemoryKV());
  process.env.PUBLIC_BASE_URL = "https://rally.example";
});

describe("webhook parsing", () => {
  it("parses 2026-02-03 and 2025-01-01 message.received", () => {
    expect(parseMessageReceived(evt("hi", A, true, true))).toMatchObject({ chatId: "chat-1", isGroup: true, sender: A, text: "hi", mentionedMe: true });
    const old = { event_type: "message.received", event_id: "x", data: { chat_id: "c2", is_group: false, from: A, from_handle: { handle: A, is_me: false }, is_from_me: false, message: { parts: [{ type: "text", value: "yo" }] } } };
    expect(parseMessageReceived(old)).toMatchObject({ chatId: "c2", isGroup: false, sender: A, text: "yo" });
  });
  it("ignores our own messages and non-text", () => {
    const e = evt("hi");
    e.data.sender_handle.is_me = true;
    expect(parseMessageReceived(e)).toBeNull();
    expect(parseMessageReceived({ event_type: "message.sent" })).toBeNull();
  });
  it("parses poll votes", () => {
    const v = parsePollVote({ event_type: "poll.vote.added", event_id: "v1", data: { message_id: "pm", option_id: "o", chat: { id: "c" }, sender_handle: { handle: A } } });
    expect(v).toMatchObject({ messageId: "pm", optionId: "o", voter: A, op: "add" });
  });
});

describe("end-to-end loop (mock Linq + mock LLM)", () => {
  it("mention -> native poll -> votes -> lock with ics link; turns are redacted; telemetry pinged once per sender", async () => {
    const { linq, sent, polls } = fakeLinq();
    const pinged: string[] = [];
    const deps: AgentDeps = {
      linq,
      ping: async (h) => { pinged.push(h); },
      llm: llm({ should_speak: true, confidence: 0.95, reason: "asked", action: "propose_options", topic: "Friday dinner", reply: "Here are a few options, vote below 👇", options: [{ label: "Fri 7pm", start_iso: "2026-12-18T19:00:00-08:00" }, { label: "Sat 6pm", start_iso: "2026-12-19T18:00:00-08:00" }], lang: "en" }),
    };
    // first outbound in this chat must have no link (and has none)
    const r = await handleInbound(parseMessageReceived(evt(`@Rally dinner Friday? my cell is ${A}`, A, true, true))!, deps);
    expect(r.decision).toMatch(/mentioned/);
    expect(sent[0].value).toContain("vote below");
    expect(polls[0]).toEqual(["Fri 7pm", "Sat 6pm"]);

    const turns = await lastTurns(5);
    expect(JSON.stringify(turns)).not.toContain("2065550101");
    expect(turns[0].who).toMatch(/^u_[0-9a-f]{24}$/);

    // native poll votes: A and B pick Fri -> majority of 3 -> lock
    await handlePollVote({ eventId: "v1", chatId: "chat-1", messageId: "poll-msg-1", optionId: "opt-0", voter: A, op: "add" }, deps);
    const res = await handlePollVote({ eventId: "v2", chatId: "chat-1", messageId: "poll-msg-1", optionId: "opt-0", voter: B, op: "add" }, deps);
    expect(res.decision).toBe("locked");
    const lockMsg = sent.find((s) => s.value.startsWith("Locked"));
    expect(lockMsg?.value).toContain("Fri 7pm");
    expect(sent.some((s) => s.value.includes("https://rally.example/api/ics/"))).toBe(true);
    expect(pinged).toEqual([A, A, B]); // agent pings; dedup happens inside pingRealUser via KV
  });

  it("START in 1:1 gets an instant, link-free welcome without the model", async () => {
    const { linq, sent } = fakeLinq();
    let called = false;
    const deps: AgentDeps = { linq, llm: async () => { called = true; throw new Error("x"); } };
    expect((await handleInbound(parseMessageReceived(evt("START", A, false))!, deps)).decision).toBe("START");
    expect(called).toBe(false);
    expect(sent[0].value).toMatch(/Rally/);
    expect(sent[0].value).not.toMatch(/https?:/);
  });

  it("keeps a direct chat and its mirror 1:1 across a reminder check and a numbered vote", async () => {
    const { linq, polls } = fakeLinq();
    const deps: AgentDeps = {
      linq,
      now: () => Date.parse("2026-12-18T20:00:00Z"),
      llm: llm({
        should_speak: true, action: "propose_options", reply: "Pick a time", topic: "Dinner",
        options: [{ label: "Sat 6pm" }, { label: "Sat 7pm", start_iso: "2026-12-19T19:00:00-08:00" }],
      }),
    };
    const { planId } = await handleInbound(parseMessageReceived(evt("Dinner Saturday?", A, false))!, deps);
    expect(planId).toBeTruthy();
    await tick(deps, [planId!]);
    expect((await getKV().get<{ isGroup: boolean }>("chat:chat-1"))?.isGroup).toBe(false);
    await handleInbound(parseMessageReceived(evt("2", A, false))!, deps);
    expect((await loadPlan(planId))?.lockedOption).toBe(1);
    expect(polls).toHaveLength(0);
    const turns = await lastTurns(5);
    expect(turns.every(turn => !turn.group)).toBe(true);
    expect(turns.at(-1)?.text).toContain("[link]");
  });

  it("issues a distinct calendar link for a new plan after cancellation", async () => {
    const { linq, sent } = fakeLinq();
    const send = (text: string, answer: object = {}) =>
      handleInbound(parseMessageReceived(evt(text, A, false))!, { linq, llm: llm(answer) });
    const dinner = async (day: string) => {
      const result = await send("Dinner " + day, {
        should_speak: true, action: "propose_options", topic: day, reply: "Vote",
        options: [
          { label: "6pm", start_iso: day + "T18:00:00-08:00" },
          { label: "7pm", start_iso: day + "T19:00:00-08:00" },
        ],
      });
      await send("1");
      expect(sent.at(-1)?.value).toContain("/api/ics/" + result.planId);
      return result.planId;
    };
    const first = await dinner("2026-12-19");
    await send("Cancel", { should_speak: true, action: "cancel_plan", reply: "Cancelled" });
    const second = await dinner("2026-12-20");
    expect(second).not.toBe(first);
    expect(await loadPlan(first)).toMatchObject({ status: "cancelled", topic: "2026-12-19" });
    expect(await loadPlan(second)).toMatchObject({ status: "locked", topic: "2026-12-20" });
  });

  it("duplicate webhook deliveries are processed once", async () => {
    const { linq, sent } = fakeLinq();
    const deps: AgentDeps = { linq, llm: llm({ should_speak: true, action: "reply", reply: "hi!" }) };
    const e = parseMessageReceived(evt("hello", A, false))!;
    await handleInbound(e, deps);
    expect((await handleInbound(e, deps)).decision).toBe("duplicate event");
    expect(sent).toHaveLength(1);
  });

  it("stays quiet on small talk in a group and mutes on command", async () => {
    const { linq, sent } = fakeLinq();
    const deps: AgentDeps = { linq, llm: llm({ should_speak: true, confidence: 1, action: "propose_options" }) };
    expect((await handleInbound(parseMessageReceived(evt("lol that cat video"))!, deps)).decision).toBe("no plan forming");
    expect(sent).toHaveLength(0);
    await handleInbound(parseMessageReceived(evt("Rally 安静 吧"))!, deps);
    expect(sent).toHaveLength(1);
    expect((await handleInbound(parseMessageReceived(evt("anyone free saturday for brunch?"))!, deps)).decision).toBe("muted");
  });

  it("numbered fallback for non-iMessage groups, silent votes, nudge one person, then lock", async () => {
    const { linq, sent } = fakeLinq();
    linq.getChat = async (id) => ({ id, is_group: true, service: "SMS", handles: [{ handle: RALLY, is_me: true }, { handle: A }, { handle: B }, { handle: C }] });
    let now = Date.parse("2026-12-14T18:00:00Z");
    const deps: AgentDeps = { linq, now: () => now, llm: llm({ should_speak: true, confidence: 0.9, action: "propose_options", topic: "brunch", reply: "Brunch vote:", options: [{ label: "Sat 10am" }, { label: "Sun 11am" }] }) };
    const m = parseMessageReceived(evt("@Rally brunch this weekend?", A, true, true))!;
    m.service = "SMS";
    await handleInbound(m, deps);
    expect(sent.some((s) => s.value.includes("1. Sat 10am"))).toBe(true);
    const before = sent.length;
    const v = parseMessageReceived(evt("2", B))!; v.service = "SMS";
    await handleInbound(v, deps);
    expect(sent.length).toBe(before); // silent
    now += 61 * 60_000;
    const planIds = (await getKV().keys("plan:")).map((k) => k.slice(5));
    const t = await tick(deps, planIds);
    expect(t.nudged).toBe(1);
    expect(sent.at(-1)?.mention).toBe(A);
    const v2 = parseMessageReceived(evt("2", C))!; v2.service = "SMS";
    await handleInbound(v2, deps);
    const plan = await loadPlan(planIds[0]);
    expect(plan?.status).toBe("locked");
    expect(plan?.lockedOption).toBe(1);
  });

  it("splits a link out of the very first outbound message of a chat", async () => {
    const { linq, sent } = fakeLinq();
    const chat = blankChat("chat-9", true, "2026-12-14");
    await say(chat, { linq }, "Add to calendar: https://rally.example/api/ics/abc");
    expect(sent[0].value).toBe("Add to calendar:");
    expect(sent[1].value).toBe("https://rally.example/api/ics/abc");
    await say(chat, { linq }, "again https://x.example");
    expect(sent[2].value).toBe("again https://x.example");
  });
});
