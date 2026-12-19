"use client";
import { useState } from "react";
import { CONFIDENCE_THRESHOLD, type BrainOutput, type FinalDecision } from "@/lib/policy";
import type { NebiusTelemetryJson } from "@/lib/nebius/badge-helper";
import { NebiusModelBadge } from "./NebiusModelBadge";

const PAIR = ["@Rally dinner tomorrow at 6 or 7 PM?", "lol did you see that video"];
const EXAMPLES = ["Rally 周六下午三点还是五点看电影？", "Rally, hike Saturday at 9 or 10 AM?"];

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

type Check = { status: "loading" } | { status: "error"; message: string } | { status: "done"; result: Result };

async function checkMessage(text: string): Promise<Check> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 21000);
  try {
    const response = await fetch("/api/brain", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, is_group: true }), signal: controller.signal,
    });
    if (response.status === 429) return { status: "error", message: "Too many tests. Try again in a minute." };
    if (!response.ok) throw new Error();
    const result: Result = await response.json();
    if (!result?.brain || typeof result.decision?.speak !== "boolean") throw new Error();
    return { status: "done", result };
  } catch {
    return { status: "error", message: controller.signal.aborted ? "Rally took too long." : "Couldn’t load this decision." };
  } finally {
    clearTimeout(timer);
  }
}

function Outcome({ check }: { check?: Check }) {
  return (
    <div role="status" aria-live="polite" aria-atomic="true">
      {check?.status === "loading" && <div className="sub">Checking this message…</div>}
      {check?.status === "error" && <p className="test-error">{check.message} Check your connection and try again.
      </p>}
      {check?.status === "done" && <>
        <Verdict result={check.result} />
        <details><summary>View JSON</summary><pre>{JSON.stringify(check.result, null, 2)}</pre></details>
      </>}
    </div>
  );
}

export function BrainPlayground() {
  const [text, setText] = useState("");
  const [checks, setChecks] = useState<Record<string, Check>>({});
  const busy = Object.values(checks).some(c => c.status === "loading");
  const custom = checks.custom;

  // Settle each example independently so the quiet decision never waits on the model.
  async function run(slot: string, message: string) {
    if (busy || !message.trim()) return;
    setChecks(prev => ({ ...prev, [slot]: { status: "loading" } }));
    const result = await checkMessage(message);
    setChecks(prev => ({ ...prev, [slot]: result }));
  }

  function edit(message: string) {
    setText(message);
    if (custom) setChecks(({ custom: _, ...pair }) => pair);
  }

  function tryMessage(message: string) {
    setText(message);
    void run("custom", message);
  }

  return (
    <div className="tester">
      <div className="demo-head">
        <p>Compare a plan with casual conversation. Nothing goes to a real chat.</p>
        <button type="button" disabled={busy} onClick={() => PAIR.forEach((msg, i) => void run(String(i), msg))}>
          <span aria-hidden="true">⇄</span>
          {PAIR.some((_, i) => checks[i]?.status === "loading") ? "Checking…" : "Compare both"}
        </button>
      </div>
      <div className="pair">
        {PAIR.map((msg, i) => (
          <article key={msg} className="card" aria-label={i ? "Small talk" : "Dinner plan"}>
            <button className="prompt" type="button" disabled={busy} onClick={() => void run(String(i), msg)}>
              <span>{i ? "Small talk" : "Dinner plan"} <span className="play" aria-hidden="true">▶</span></span>
              <b>{msg}</b>
            </button>
            {checks[i] == null && <p className="expect">Expected · <strong>{i ? "Stay quiet" : "Speak"}</strong></p>}
            <Outcome check={checks[i]} />
          </article>
        ))}
      </div>
      <div className="custom">
        <div className="samples">
          {EXAMPLES.map(e => (
            <button key={e} type="button" aria-pressed={e === text} disabled={busy} onClick={() => tryMessage(e)}>{e}</button>
          ))}
        </div>
        <form onSubmit={e => { e.preventDefault(); void run("custom", text); }}>
          <input value={text} onChange={e => edit(e.target.value)}
            maxLength={1000} readOnly={busy} aria-label="Message to test" placeholder="Write a group message…" />
          <button disabled={busy || !text.trim()}>{custom?.status === "loading" ? "Testing…" : custom?.status === "error" ? "Try again" : "Test message"}</button>
        </form>
        <Outcome check={custom} />
      </div>
    </div>
  );
}
