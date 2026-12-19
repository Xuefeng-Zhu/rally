"use client";
import { useEffect, useRef, useState } from "react";
import { CONFIDENCE_THRESHOLD, type BrainOutput, type FinalDecision } from "@/lib/policy";
import type { NebiusTelemetryJson } from "@/lib/nebius/badge-helper";
import { NebiusModelBadge } from "./NebiusModelBadge";

const EXAMPLES = [
  "@Rally dinner this Friday? 4 of us",
  "lol did you see that video",
  "Rally 周六带娃去公园还是吃早茶？",
  "anyone free sat for brunch?",
];

interface Result {
  source: "nebius" | "policy" | "fallback";
  decision: FinalDecision & { gate: string };
  brain: BrainOutput;
  telemetry: NebiusTelemetryJson | null;
}

function explanation({ source, decision, brain }: Result) {
  if (source === "fallback") return decision.reason;
  if (source === "policy") {
    if (brain.action === "mute") return "Rally would acknowledge the request and mute this chat.";
    if (brain.action === "unmute") return "Rally would confirm it can speak in this chat again.";
    return decision.reason === "no plan forming"
      ? "Rally waits for a clearer sign of a plan before joining in."
      : decision.reason;
  }

  let rule = "Rally only joins an unprompted conversation to propose a plan.";
  if (decision.gate === "mentioned") rule = "You called Rally by name, so it replies.";
  else if (decision.speak) rule = "Rally spotted a plan and would offer a vote.";
  else if (!brain.should_speak) rule = "Rally sees no need to step in.";
  else if ((brain.confidence ?? 0) < CONFIDENCE_THRESHOLD) {
    rule = "Rally needs at least " + CONFIDENCE_THRESHOLD * 100 + "% confidence to speak unprompted.";
  }
  return rule;
}

function Verdict({ result }: { result: Result }) {
  const { decision, brain, source, telemetry } = result;
  const label = { nebius: "Nebius model", policy: "Rally rules · no model needed", fallback: "Fallback rules" };
  return (
    <div className="verdict" data-speak={decision.speak}>
      <div className="row">
        <strong>{decision.speak ? "Speak" : "Stay quiet"}</strong>
        <span>{label[source]}</span>
        {source === "nebius" && brain.confidence != null &&
          <span>Model confidence {Math.round(brain.confidence * 100)}%</span>}
      </div>
      <p>{explanation(result)}</p>
      {source === "nebius" && brain.reason && <p className="model-reason">“{brain.reason}”</p>}
      {decision.speak && brain.reply && <div className="b rally">{brain.reply}</div>}
      {decision.speak && brain.action === "propose_options" && !!brain.options?.length &&
        <ol>{brain.options.map((o, i) => <li key={i}>{o.label}</li>)}</ol>}
      {telemetry && <NebiusModelBadge telemetry={telemetry} />}
    </div>
  );
}

export function BrainPlayground() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");

  const status = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (busy || result || error) status.current?.scrollIntoView({ block: "nearest" });
  }, [busy, result, error]);

  function edit(value: string) {
    setText(value);
    setResult(null);
    setError("");
  }

  async function run(message: string) {
    if (busy || !message.trim()) return;
    edit(message);
    setBusy(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 21000);
    const { signal } = controller;
    try {
      const r = await fetch("/api/brain", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: message, is_group: true }), signal,
      });
      if (r.status === 429) {
        setError("Too many tests in a row. Wait a minute and try again.");
        return;
      }
      if (!r.ok) throw new Error();
      const data: Result = await r.json();
      if (!data?.brain || typeof data.decision?.speak !== "boolean") throw new Error();
      setResult(data);
    } catch {
      setError(signal.aborted ? "Rally took too long. Try again." : "Couldn’t load a decision. Check your connection and try again.");
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }

  return (
    <div className="card tester">
      <p>Tap a message to test it, or write your own. No iPhone needed. Nothing goes to a group chat.</p>
      <div className="samples">
        {EXAMPLES.map(e => (
          <button key={e} type="button" aria-pressed={e === text} disabled={busy} onClick={() => run(e)}>{e}</button>
        ))}
      </div>
      <form onSubmit={e => { e.preventDefault(); run(text); }}>
        <input value={text} onChange={e => edit(e.target.value)} maxLength={1000} readOnly={busy}
          aria-label="Message to test" placeholder="Write a group message…" />
        <button disabled={busy || !text.trim()}>{busy ? "Testing…" : error ? "Try again" : "Test message"}</button>
      </form>
      <div ref={status} role="status" aria-live="polite" aria-atomic="true">
        {busy && <div className="sub">Checking whether Rally would reply…</div>}
        {error && <p className="test-error">{error}</p>}
        {result && <Verdict result={result} />}
      </div>
      {result && <details><summary>View JSON</summary><pre>{JSON.stringify(result, null, 2)}</pre></details>}
    </div>
  );
}
