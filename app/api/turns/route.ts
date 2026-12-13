import { lastTurns, getBadge, medianLatency } from "@/lib/state";
import { redactText } from "@/lib/redact";

export const dynamic = "force-dynamic";

/** Last 5 turns across all chats, redacted: hashed person/chat ids, no numbers, names, emails or links. */
export async function GET() {
  const [turns, badge, median] = await Promise.all([lastTurns(5), getBadge(), medianLatency()]);
  return Response.json(
    {
      turns: turns.map((t) => ({ ...t, text: redactText(t.text) })),
      badge,
      median_reply_latency_ms: median,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
