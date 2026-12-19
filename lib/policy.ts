/**
 * "When to speak" policy: the agent that knows when to shut up.
 *
 * Stage 1 (gate, no LLM): hard rules + a cheap plan-signal detector decide whether the LLM is even consulted.
 * Stage 2 (finalize): combine the gate with the LLM's structured answer.
 *
 *  - 1:1 chat or an @Rally / "Rally" mention  -> always reply
 *  - "Rally 安静" / "Rally quiet"              -> mute (one short ack), "Rally 回来" / "Rally back" unmutes
 *  - group, not addressed                     -> speak only if the LLM is confident (>= 0.75) a plan is forming,
 *                                                no plan is already running, the topic has not been spoken to today,
 *                                                the chat is not muted, and the proactive daily cap is not hit
 *  - numbered reply while collecting votes    -> record silently (no message unless it locks the plan)
 *  - hard daily cap per chat                  -> nothing at all, even when addressed (loop breaker)
 */
import type { PlanStatus } from "./plan";

export type BrainAction =
  | "none"
  | "reply"
  | "propose_options"
  | "record_vote"
  | "lock_plan"
  | "cancel_plan"
  | "mute"
  | "unmute"
  | "help";

export interface BrainOutput {
  should_speak: boolean;
  reason: string;
  action: BrainAction;
  reply: string;
  confidence?: number;
  topic?: string;
  options?: { label: string; start_iso?: string | null; place?: string | null }[];
  lock_option?: number | null;
  lang?: "zh" | "en";
}

export interface PolicyContext {
  text: string;
  isGroup: boolean;
  mentionedByLinq?: boolean;
  muted: boolean;
  planStatus: PlanStatus;
  isNumberedVote: boolean;
  proactiveToday: number;
  totalToday: number;
  proactiveCap: number;
  hardCap: number;
  spokenTopics: string[];
}

export interface GateResult {
  callLLM: boolean;
  addressed: boolean;
  forced?: BrainAction;
  reason: string;
  signal: number;
}

export const CONFIDENCE_THRESHOLD = 0.75;

export function isMention(text: string, mentionedByLinq = false): boolean {
  return mentionedByLinq || /(^|[^\p{L}])@?rally(?![\p{L}])/iu.test(text);
}

export function isMuteCommand(text: string): boolean {
  return (
    /rally[\s,，:：]*(?:请|please\s*)?(安静|闭嘴|别说话|静音|quiet|shh+|hush|mute|be quiet|shut up|stop talking)/i.test(text) ||
    /(安静|quiet|shh+|hush|mute)[\s,，!！]*@?rally/i.test(text)
  );
}

export function isUnmuteCommand(text: string): boolean {
  return /rally[\s,，:：]*(回来|醒醒|可以说话|unmute|back\b|come back|wake up|you can talk|talk again)/i.test(text);
}

const EN_TIME = /\b(today|tonight|tomorrow|tmrw|this (?:week|weekend)|next (?:week|weekend|mon|tue|wed|thu|fri|sat|sun)\w*|mon(day)?|tues?(day)?|wed(nesday)?|thu(rs)?(day)?|fri(day)?|sat(urday)?|sun(day)?|weekend|noon|morning|afternoon|evening|\d{1,2}(:\d{2})?\s?(am|pm)|\d{1,2}:\d{2})\b/i;
const EN_ACTIVITY = /\b(dinner|lunch|brunch|breakfast|coffee|drinks?|beers?|movie|hike|meet ?up|meet|hang ?out|hang|party|bbq|potluck|game night|playdate|picnic|walk|run|gym|karaoke|trip)\b/i;
const EN_RSVP = /\b(who'?s in|i'?m in|count me|can'?t make|works for me|are you free|free on|available|down for|anyone up|when works|what time|where should)\b/i;
const ZH_TIME = /(今天|今晚|明天|后天|大后天|周[一二三四五六日末]|星期[一二三四五六日天]|礼拜[一二三四五六日天]|下周|这周|本周|周末|上午|中午|下午|晚上|几点|\d{1,2}点|[一二三四五六七八九十]+点)/;
const ZH_ACTIVITY = /(吃饭|晚饭|午饭|早饭|早茶|火锅|烧烤|聚餐|聚会|聚一下|聚聚|喝咖啡|喝酒|看电影|爬山|徒步|遛娃|约饭|唱歌|野餐|打球|出去玩)/;
const ZH_RSVP = /(有空|有时间|来吗|去吗|一起|报名|算我|我可以|我不行|去不去|约吗|哪天|在哪|几个人)/;

/** 0-3: how strongly the text looks like a plan forming (time + activity/RSVP). */
export function planSignal(text: string): number {
  const time = EN_TIME.test(text) || ZH_TIME.test(text);
  const act = EN_ACTIVITY.test(text) || ZH_ACTIVITY.test(text);
  const rsvp = EN_RSVP.test(text) || ZH_RSVP.test(text);
  return Number(time) + Number(act) + Number(rsvp);
}

export function topicKey(topic: string): string {
  return topic.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").slice(0, 4).join(" ");
}

export function gate(ctx: PolicyContext): GateResult {
  const addressed = !ctx.isGroup || isMention(ctx.text, ctx.mentionedByLinq);
  const signal = planSignal(ctx.text);
  if (ctx.totalToday >= ctx.hardCap) return { callLLM: false, addressed, reason: "hard daily cap reached", signal };
  if (!ctx.isGroup && /^\s*(start|开始|hi rally|hello rally)\s*[!！.。]*\s*$/i.test(ctx.text))
    return { callLLM: false, addressed: true, forced: "help", reason: "START", signal };
  if (isMuteCommand(ctx.text)) return { callLLM: false, addressed: true, forced: "mute", reason: "mute command", signal };
  if (isUnmuteCommand(ctx.text)) return { callLLM: false, addressed: true, forced: "unmute", reason: "unmute command", signal };
  if (ctx.isNumberedVote && (ctx.planStatus === "collecting" || ctx.planStatus === "nudging"))
    return { callLLM: false, addressed, forced: "record_vote", reason: "numbered vote", signal };
  if (addressed) return { callLLM: true, addressed, reason: ctx.isGroup ? "mentioned" : "direct chat", signal };
  if (ctx.muted) return { callLLM: false, addressed, reason: "muted", signal };
  if (ctx.planStatus === "collecting" || ctx.planStatus === "nudging")
    return { callLLM: false, addressed, reason: "plan already collecting; stay quiet", signal };
  if (ctx.proactiveToday >= ctx.proactiveCap) return { callLLM: false, addressed, reason: "proactive daily cap reached", signal };
  if (signal >= 2) return { callLLM: true, addressed, reason: "plan signal; ask the model", signal };
  return { callLLM: false, addressed, reason: "no plan forming", signal };
}

export interface FinalDecision {
  speak: boolean;
  proactive: boolean;
  reason: string;
}

export function finalize(ctx: PolicyContext, g: GateResult, out: BrainOutput | null): FinalDecision {
  if (g.forced) return { speak: g.forced !== "record_vote", proactive: false, reason: g.reason };
  if (!g.callLLM) return { speak: false, proactive: false, reason: g.reason };
  if (g.addressed) return { speak: true, proactive: false, reason: g.reason + (out ? `; model: ${out.reason}` : "") };
  if (!out) return { speak: false, proactive: false, reason: "model unavailable; stay quiet when not addressed" };
  const conf = out.confidence ?? 0;
  if (!out.should_speak) return { speak: false, proactive: true, reason: `model chose silence: ${out.reason}` };
  if (conf < CONFIDENCE_THRESHOLD) return { speak: false, proactive: true, reason: `confidence ${conf} < ${CONFIDENCE_THRESHOLD}` };
  if (out.action !== "propose_options") return { speak: false, proactive: true, reason: `proactive only for plans (got ${out.action})` };
  const key = topicKey(out.topic || "");
  if (key && ctx.spokenTopics.includes(key)) return { speak: false, proactive: true, reason: "already spoke on this topic today" };
  return { speak: true, proactive: true, reason: `confident plan forming (${conf})` };
}
