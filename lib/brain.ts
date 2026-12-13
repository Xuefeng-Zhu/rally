/**
 * Rally's brain: one Nebius Token Factory call per considered message, structured JSON out.
 * Output contract: { should_speak, reason, action, reply, confidence, topic, options, lock_option, lang }.
 */
import { chatWithNebius, isNebiusConfigured, type ChatMessage, type NebiusCompletionResult, type NebiusTelemetry } from "./nebius/client";
import { detectLang, type Lang } from "./lang";
import type { BrainAction, BrainOutput } from "./policy";
import { nowForPrompt, offsetString, tzOffsetMinutes, upcomingDays } from "./time";
import type { Plan } from "./plan";

export type LLM = (messages: ChatMessage[]) => Promise<NebiusCompletionResult>;

export interface BrainInput {
  text: string;
  history?: { who: string; text: string }[];
  isGroup: boolean;
  addressed: boolean;
  plan?: Plan | null;
  lang?: Lang;
  tz: string;
  now?: Date;
}

export interface BrainRun {
  output: BrainOutput;
  telemetry: NebiusTelemetry | null;
  source: "nebius" | "fallback";
  error?: string;
}

const ACTIONS: BrainAction[] = ["none", "reply", "propose_options", "record_vote", "lock_plan", "cancel_plan", "mute", "unmute", "help"];

export const SYSTEM_PROMPT = `You are Rally, a butler that lives in iMessage group chats (and 1:1 chats). You help friends and families turn "we should hang out" into a locked plan: propose 2-3 concrete time/place options, run the vote, lock it, remind on the day.

Your #1 rule: know when to shut up. In a group you were NOT addressed in, stay silent unless a real plan is clearly forming (a time/place/RSVP is being discussed and nobody is organizing it). Small talk, jokes, news, logistics already settled: silent.

Return ONLY a JSON object:
{"should_speak":bool,"confidence":0..1,"reason":"<=12 words","action":"none|reply|propose_options|lock_plan|cancel_plan|help","topic":"2-4 word plan topic","reply":"what you would text","options":[{"label":"short option text","start_iso":"ISO8601 with offset or null","place":"or null"}],"lock_option":null|0-based index,"lang":"zh|en"}

Actions:
- propose_options: a plan is forming or someone asks you to organize. Give 2-3 options. Resolve relative dates with CALENDAR (e.g. "Saturday" = the Sat listed there). Default evening times for dinner, daytime for kids/outdoors. Never invent restaurant or venue names: only use a place someone in the chat named, otherwise place=null and the label is just day + time (+ activity). Labels are short, e.g. "Fri 7pm" or "Sat 10am park". reply = ONE short line inviting people to vote; do NOT list or number the options in reply (they are sent as a poll).
- lock_plan: someone asks to lock/confirm/choose an option of the CURRENT PLAN. Set lock_option.
- cancel_plan: someone asks to cancel the current plan.
- help: asked what you do. reply: one or two lines; say anyone can add you to a group, mention "Rally" to call you, "Rally quiet" mutes.
- reply: addressed with a question you can answer briefly.
- none: nothing to do.

Style: text like a sharp, warm human. 1-2 short sentences, no markdown, no lists, at most one emoji, NEVER include links or URLs. Reply in the group's language (lang): Chinese if the chat writes Chinese (简体中文), else English.`;

function planSummary(plan?: Plan | null): string {
  if (!plan || plan.status === "idle") return "none";
  const opts = plan.options.map((o, i) => `${i + 1}) ${o.label}`).join("; ");
  return `${plan.status}: "${plan.topic}" options: ${opts}${plan.lockedOption != null ? ` locked=${plan.lockedOption + 1}` : ""}`;
}

export function buildMessages(input: BrainInput): ChatMessage[] {
  const hist = (input.history ?? []).slice(-12).map((h) => `${h.who}: ${h.text}`).join("\n");
  const ctx = [
    `NOW: ${nowForPrompt(input.tz, input.now)}`,
    `CALENDAR: ${upcomingDays(input.tz, input.now)} (use offset ${offsetString(tzOffsetMinutes(input.tz, input.now ?? new Date()))} in start_iso)`,
    `CHAT: ${input.isGroup ? "group" : "1:1"}; ADDRESSED: ${input.addressed ? "yes (you must reply)" : "no"}`,
    `GROUP LANGUAGE: ${input.lang ?? detectLang(input.text)}`,
    `CURRENT PLAN: ${planSummary(input.plan)}`,
    `RECENT MESSAGES:\n${hist || "(none)"}`,
    `NEW MESSAGE: ${input.text}`,
  ].join("\n");
  return [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: ctx },
  ];
}

const URL_RE = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;

/** Robustly parse + sanitize model output into BrainOutput. */
export function parseBrainOutput(raw: string, fallbackLang: Lang): BrainOutput {
  let txt = raw.trim();
  txt = txt.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  // strip <think>...</think> blocks some open models emit
  txt = txt.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const start = txt.indexOf("{");
  const end = txt.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in model output");
  const j = JSON.parse(txt.slice(start, end + 1)) as Record<string, unknown>;
  const action = ACTIONS.includes(j.action as BrainAction) ? (j.action as BrainAction) : "none";
  const options = Array.isArray(j.options)
    ? (j.options as Record<string, unknown>[])
        .map((o) => ({
          label: String(o?.label ?? "").slice(0, 80),
          start_iso: typeof o?.start_iso === "string" && !Number.isNaN(Date.parse(o.start_iso)) ? o.start_iso : null,
          place: typeof o?.place === "string" && o.place.trim() ? o.place.slice(0, 80) : null,
        }))
        .filter((o) => o.label)
        .slice(0, 4)
    : [];
  const lang: Lang = j.lang === "zh" || j.lang === "en" ? j.lang : fallbackLang;
  const lockOption = typeof j.lock_option === "number" && Number.isInteger(j.lock_option) ? j.lock_option : null;
  return {
    should_speak: Boolean(j.should_speak),
    confidence: typeof j.confidence === "number" ? Math.max(0, Math.min(1, j.confidence)) : 0,
    reason: String(j.reason ?? "").slice(0, 160),
    action,
    topic: String(j.topic ?? "").slice(0, 60),
    reply: String(j.reply ?? "").replace(URL_RE, "").trim().slice(0, 400),
    options,
    lock_option: lockOption,
    lang,
  };
}

/** Deterministic answer when the model is unavailable, slow, or returns junk. Keeps replies under 15 s. */
export function fallbackOutput(input: BrainInput, why: string): BrainOutput {
  const lang = input.lang ?? detectLang(input.text);
  if (!input.addressed) return { should_speak: false, confidence: 0, reason: `fallback: ${why}`, action: "none", reply: "", lang };
  const reply =
    lang === "zh"
      ? "我是 Rally，群聊小管家：说个计划（比如“Rally 周五吃饭”），我来出选项、发投票、定下来并提醒大家。说“Rally 安静”我就闭嘴。"
      : "I'm Rally, your group-chat butler: say a plan (like \"Rally dinner Friday\") and I'll offer options, run the vote, lock it in and remind everyone. \"Rally quiet\" mutes me.";
  return { should_speak: true, confidence: 1, reason: `fallback: ${why}`, action: "help", reply, lang };
}

// Reasoning models (e.g. DeepSeek V4.1 Flash) spend tokens thinking before the JSON; leave room for both.
const MAX_TOKENS = Number(process.env.NEBIUS_MAX_TOKENS || 1200);

let defaultLLM: LLM = async (messages) => {
  try {
    return await chatWithNebius(messages, { json: true, maxTokens: MAX_TOKENS, temperature: 0.2 });
  } catch (err) {
    // Some models reject response_format; retry once without it.
    if (/HTTP 4\d\d/.test(String(err)) && /response_format|json/i.test(String(err))) {
      return chatWithNebius(messages, { maxTokens: MAX_TOKENS, temperature: 0.2 });
    }
    throw err;
  }
};

export function setDefaultLLM(llm: LLM) {
  defaultLLM = llm;
}

export async function runBrain(input: BrainInput, llm?: LLM): Promise<BrainRun> {
  const lang = input.lang ?? detectLang(input.text);
  const useLLM = llm ?? (isNebiusConfigured() ? defaultLLM : null);
  if (!useLLM) return { output: fallbackOutput(input, "NEBIUS_API_KEY/NEBIUS_MODEL_ID not set"), telemetry: null, source: "fallback", error: "nebius not configured" };
  try {
    const res = await useLLM(buildMessages({ ...input, lang }));
    try {
      return { output: parseBrainOutput(res.text, lang), telemetry: res.telemetry, source: "nebius" };
    } catch (err) {
      return { output: fallbackOutput(input, "unparseable model output"), telemetry: res.telemetry, source: "fallback", error: (err as Error).message };
    }
  } catch (err) {
    const msg = (err as Error).name === "AbortError" ? "model timeout" : (err as Error).message;
    return { output: fallbackOutput(input, msg), telemetry: null, source: "fallback", error: msg };
  }
}
