import { describe, it, expect } from "vitest";
import { gate, finalize, isMention, isMuteCommand, isUnmuteCommand, planSignal, type PolicyContext, type BrainOutput } from "@/lib/policy";
import { runBrain, parseBrainOutput, buildMessages, type LLM } from "@/lib/brain";

const base: PolicyContext = {
  text: "", isGroup: true, muted: false, planStatus: "idle", isNumberedVote: false,
  proactiveToday: 0, totalToday: 0, proactiveCap: 6, hardCap: 40, spokenTopics: [],
};
const ctx = (o: Partial<PolicyContext>): PolicyContext => ({ ...base, ...o });

const mockLLM = (out: Partial<BrainOutput>): LLM => async () => ({
  text: JSON.stringify({ should_speak: false, confidence: 0, reason: "", action: "none", reply: "", ...out }),
  telemetry: { provider: "nebius-token-factory", model: "mock/model", latencyMs: 420, completionTokens: 84, tokensPerSec: 200 },
});

async function decide(c: PolicyContext, out: Partial<BrainOutput>) {
  const g = gate(c);
  const run = g.callLLM ? await runBrain({ text: c.text, isGroup: c.isGroup, addressed: g.addressed, tz: "America/Los_Angeles" }, mockLLM(out)) : null;
  return { g, fin: finalize(c, g, run?.output ?? null), run };
}

describe("detectors", () => {
  it("mentions", () => {
    expect(isMention("@Rally dinner?")).toBe(true);
    expect(isMention("rally, what's up")).toBe(true);
    expect(isMention("Rally 周五吃饭")).toBe(true);
    expect(isMention("rallying the troops")).toBe(false);
    expect(isMention("hi", true)).toBe(true);
  });
  it("mute / unmute", () => {
    expect(isMuteCommand("Rally 安静")).toBe(true);
    expect(isMuteCommand("Rally quiet please")).toBe(true);
    expect(isMuteCommand("shh rally")).toBe(true);
    expect(isMuteCommand("Rally dinner")).toBe(false);
    expect(isUnmuteCommand("Rally 回来")).toBe(true);
    expect(isUnmuteCommand("rally come back")).toBe(true);
  });
  it("plan signal", () => {
    expect(planSignal("anyone free saturday for brunch?")).toBeGreaterThanOrEqual(2);
    expect(planSignal("周六一起吃早茶吗")).toBeGreaterThanOrEqual(2);
    expect(planSignal("lol that video")).toBe(0);
  });
});

describe("speak policy (mock LLM)", () => {
  it("always replies in 1:1, even if the model says no", async () => {
    const { fin } = await decide(ctx({ text: "hello", isGroup: false }), { should_speak: false, action: "reply", reply: "hi!" });
    expect(fin.speak).toBe(true);
  });
  it("always replies on mention", async () => {
    const { g, fin } = await decide(ctx({ text: "@Rally dinner this Friday?" }), { should_speak: true, action: "propose_options", confidence: 0.9 });
    expect(g.addressed).toBe(true);
    expect(fin.speak).toBe(true);
  });
  it("stays silent on small talk without calling the model", async () => {
    const { g, fin, run } = await decide(ctx({ text: "lol did you see that" }), { should_speak: true, confidence: 1, action: "propose_options" });
    expect(g.callLLM).toBe(false);
    expect(run).toBeNull();
    expect(fin.speak).toBe(false);
  });
  it("speaks proactively only when confident a plan is forming", async () => {
    const t = "anyone free saturday for brunch?";
    expect((await decide(ctx({ text: t }), { should_speak: true, confidence: 0.9, action: "propose_options", topic: "saturday brunch" })).fin.speak).toBe(true);
    expect((await decide(ctx({ text: t }), { should_speak: true, confidence: 0.5, action: "propose_options" })).fin.speak).toBe(false);
    expect((await decide(ctx({ text: t }), { should_speak: false, confidence: 0.9, action: "none" })).fin.speak).toBe(false);
    expect((await decide(ctx({ text: t }), { should_speak: true, confidence: 0.9, action: "reply" })).fin.speak).toBe(false);
  });
  it("at most once per topic", async () => {
    const { fin } = await decide(ctx({ text: "anyone free saturday for brunch?", spokenTopics: ["saturday brunch"] }), { should_speak: true, confidence: 0.95, action: "propose_options", topic: "Saturday brunch!" });
    expect(fin.speak).toBe(false);
    expect(fin.reason).toMatch(/topic/);
  });
  it("respects the proactive daily cap, mute, and running plans", async () => {
    const t = "anyone free saturday for brunch?";
    const yes = { should_speak: true, confidence: 0.95, action: "propose_options" as const };
    expect((await decide(ctx({ text: t, proactiveToday: 6 }), yes)).fin.speak).toBe(false);
    expect((await decide(ctx({ text: t, muted: true }), yes)).fin.speak).toBe(false);
    expect((await decide(ctx({ text: t, planStatus: "collecting" }), yes)).fin.speak).toBe(false);
    // mention still works while muted
    expect((await decide(ctx({ text: "Rally what's the plan?", muted: true }), yes)).fin.speak).toBe(true);
  });
  it("mute command forces a short ack without the model", () => {
    const g = gate(ctx({ text: "Rally 安静" }));
    expect(g.forced).toBe("mute");
    expect(finalize(ctx({ text: "Rally 安静" }), g, null).speak).toBe(true);
  });
  it("numbered votes are recorded silently", () => {
    const c = ctx({ text: "2", isNumberedVote: true, planStatus: "collecting" });
    const g = gate(c);
    expect(g.forced).toBe("record_vote");
    expect(finalize(c, g, null).speak).toBe(false);
  });
  it("hard cap silences everything, even mentions", () => {
    const g = gate(ctx({ text: "@Rally hi", totalToday: 40 }));
    expect(g.callLLM).toBe(false);
    expect(finalize(ctx({ text: "@Rally hi", totalToday: 40 }), g, null).speak).toBe(false);
  });
});

describe("brain output parsing", () => {
  it("parses fenced JSON, strips links and think blocks, clamps values", () => {
    const o = parseBrainOutput('<think>hmm</think>```json\n{"should_speak":true,"confidence":3,"reason":"x","action":"propose_options","reply":"Vote here https://evil.co","options":[{"label":"Fri 7pm","start_iso":"2026-12-18T19:00:00-08:00"},{"label":"Sat","start_iso":"nope"}],"lang":"zh"}\n```', "en");
    expect(o.confidence).toBe(1);
    expect(o.reply).toBe("Vote here");
    expect(o.options?.[1].start_iso).toBeNull();
    expect(o.lang).toBe("zh");
  });
  it("unknown actions become none", () => {
    expect(parseBrainOutput('{"action":"launch_missiles"}', "en").action).toBe("none");
  });
  it("falls back deterministically when the model fails", async () => {
    const bad: LLM = async () => { throw new Error("Nebius HTTP 503"); };
    const r = await runBrain({ text: "@Rally help", isGroup: true, addressed: true, tz: "UTC" }, bad);
    expect(r.source).toBe("fallback");
    expect(r.output.should_speak).toBe(true);
    const r2 = await runBrain({ text: "brunch sat?", isGroup: true, addressed: false, tz: "UTC" }, bad);
    expect(r2.output.should_speak).toBe(false);
  });
  it("prompt carries NOW, addressed flag and language", () => {
    const m = buildMessages({ text: "周五吃饭", isGroup: true, addressed: false, tz: "America/Los_Angeles", now: new Date("2026-12-13T23:06:00Z") });
    expect(m[1].content).toContain("2026-12-13T15:06 Sunday");
    expect(m[1].content).toContain("ADDRESSED: no");
    expect(m[1].content).toContain("GROUP LANGUAGE: zh");
  });
});
