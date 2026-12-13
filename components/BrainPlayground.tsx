"use client";
import { useState } from "react";
import { NebiusModelBadge } from "./NebiusModelBadge";

const EXAMPLES = [
  "@Rally dinner this Friday? 4 of us",
  "lol did you see that video",
  "Rally 周六带娃去公园还是吃早茶？",
  "anyone free sat for brunch?",
];

export function BrainPlayground() {
  const [text, setText] = useState(EXAMPLES[0]);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Record<string, unknown> | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/brain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, is_group: true }) });
      setRes(await r.json());
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 8 }}>
        {EXAMPLES.map((e) => (
          <button key={e} type="button" onClick={() => setText(e)} style={{ background: "#eef0f4", color: "#14161a", fontWeight: 500, padding: "6px 12px" }}>{e}</button>
        ))}
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label="message to test" />
      <div className="row" style={{ marginTop: 8 }}>
        <button type="button" onClick={run} disabled={busy || !text.trim()}>{busy ? "Thinking…" : "Would Rally speak?"}</button>
        {res?.telemetry ? <NebiusModelBadge telemetry={res.telemetry as never} /> : null}
      </div>
      {res && <pre>{JSON.stringify(res, null, 2)}</pre>}
    </div>
  );
}
