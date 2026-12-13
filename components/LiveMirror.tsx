"use client";
import { useEffect, useState } from "react";
import { NebiusModelBadge } from "./NebiusModelBadge";
import type { NebiusTelemetryJson } from "@/lib/nebius/badge-helper";

interface Turn { id: string; at: string; chat: string; group: boolean; role: "user" | "rally"; who: string; text: string; latency_ms?: number }
interface TurnsResponse { turns: Turn[]; badge: (NebiusTelemetryJson & { at: string }) | null; median_reply_latency_ms: number | null }

export function LiveMirror() {
  const [data, setData] = useState<TurnsResponse | null>(null);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/turns", { cache: "no-store" });
        if (r.ok && alive) setData(await r.json());
      } catch { /* keep last */ }
    };
    load();
    const t = setInterval(load, 4000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 12, justifyContent: "space-between" }}>
        <span className="eyebrow">Last 5 turns · refreshes every 4 s</span>
        {data?.badge ? <NebiusModelBadge telemetry={data.badge} /> : <span className="eyebrow">Nebius badge appears after the first live completion</span>}
      </div>
      <div className="bubbles">
        {!data?.turns?.length && <div className="sub">No turns yet. Text START to Rally and watch this update.</div>}
        {data?.turns?.map((t) => (
          <div key={t.id} style={{ display: "flex", flexDirection: "column" }}>
            <span className={`meta ${t.role === "rally" ? "r" : ""}`}>
              {t.role === "rally" ? `Rally${t.latency_ms != null ? ` · ${(t.latency_ms / 1000).toFixed(1)} s` : ""}` : t.who} · {t.group ? "group" : "1:1"} {t.chat}
            </span>
            <div className={`b ${t.role}`}>{t.text}</div>
          </div>
        ))}
      </div>
      {data?.median_reply_latency_ms != null && <div className="sub">Median reply latency: {(data.median_reply_latency_ms / 1000).toFixed(1)} s</div>}
    </div>
  );
}
