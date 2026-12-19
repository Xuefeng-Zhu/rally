import { runBrain } from "@/lib/brain";
import { gate, finalize, type PolicyContext } from "@/lib/policy";
import { detectLang, groupLang } from "@/lib/lang";
import { env } from "@/lib/env";
import { toNebiusTelemetryJson } from "@/lib/nebius/badge-helper";
import { setBadge } from "@/lib/state";
import { allow } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

/**
 * Judges' test endpoint: POST { text, history?: [{who?, text}|string], is_group?: boolean }
 * Returns the brain JSON plus the speak decision and live Nebius badge telemetry. No iMessage needed.
 */
export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") || "anon").split(",")[0].trim();
  if (!allow(`brain:${ip}`)) return Response.json({ error: "slow down: 20 requests per minute" }, { status: 429 });
  let body: { text?: unknown; history?: unknown; is_group?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "send JSON: {\"text\": \"...\"}" }, { status: 400 });
  }
  const text = typeof body.text === "string" ? body.text.slice(0, 1000).trim() : "";
  if (!text) return Response.json({ error: "text is required" }, { status: 400 });
  const history = (Array.isArray(body.history) ? body.history : [])
    .slice(-12)
    .map((h, i) => (typeof h === "string" ? { who: `p${i % 3}`, text: h } : { who: String((h as { who?: string })?.who ?? `p${i % 3}`).slice(0, 12), text: String((h as { text?: string })?.text ?? "").slice(0, 500) }))
    .filter((h) => h.text);
  const isGroup = body.is_group !== false;
  const lang = history.length ? groupLang([...history.map((h) => h.text), text]) : detectLang(text);

  const ctx: PolicyContext = {
    text, isGroup, muted: false, planStatus: "idle", isNumberedVote: false,
    proactiveToday: 0, totalToday: 0, proactiveCap: env.proactiveDailyCap, hardCap: env.hardDailyCap, spokenTopics: [],
  };
  const g = gate(ctx);
  const started = Date.now();
  const run = g.callLLM ? await runBrain({ text, history, isGroup, addressed: g.addressed, lang, tz: env.timezone }) : null;
  const llmCalled = !!run && run.error !== "nebius not configured";
  const telemetry = run?.telemetry ? toNebiusTelemetryJson(run.telemetry) : null;
  // A mirror outage must not hide a successful decision from the tester.
  if (telemetry) await setBadge({ ...telemetry, at: new Date().toISOString() }).catch(() => {
    console.warn("Unable to update the live model badge");
  });
  if (run?.source === "fallback") {
    // Provider error bodies can contain request details. Only return known reasons.
    const reason = run.error === "nebius not configured" ? "Nebius is not configured."
      : run.error === "model timeout" ? "Nebius took too long to respond."
      : run.telemetry ? "Nebius returned an unreadable answer."
      : "Nebius is temporarily unavailable.";
    run.error = reason;
    run.output.reason = reason;
    delete run.output.confidence;
  }
  const fin = finalize(ctx, g, run?.output ?? null);

  if (run?.source === "fallback") {
    fin.reason = run.output.reason + (g.addressed
      ? " You called Rally by name, so it would send its help message."
      : " Without a model decision, Rally only replies when called by name.");
  }
  return Response.json({
    brain: run?.output ?? { should_speak: false, reason: g.reason, action: g.forced ?? "none", reply: "" },
    decision: { speak: fin.speak, proactive: fin.proactive, reason: fin.reason, gate: g.reason, plan_signal: g.signal, llm_called: llmCalled },
    source: run?.source ?? "policy",
    error: run?.error,
    telemetry,
    elapsed_ms: Date.now() - started,
  });
}

export function GET() {
  return Response.json({
    usage: "POST {\"text\": \"@Rally dinner this Friday?\", \"history\": [\"anyone free this week?\"], \"is_group\": true}",
  });
}
