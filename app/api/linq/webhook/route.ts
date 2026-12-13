import { after } from "next/server";
import { env } from "@/lib/env";
import { verifyStandardWebhook } from "@/lib/signature";
import { defaultDeps, handleInbound, handlePollVote, parseMessageReceived, parsePollVote, tick } from "@/lib/agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Linq webhook receiver. Verifies the Standard Webhooks signature (whsec_ secret, 300 s replay window),
 * returns 200 immediately, and processes the event after the response (Next.js `after`).
 * Subscribe to: message.received, poll.vote.added, poll.vote.removed.
 */
export async function POST(req: Request) {
  const startedAt = Date.now();
  const raw = await req.text();
  const secret = env.linqWebhookSecret;
  if (secret) {
    const v = verifyStandardWebhook(secret, req.headers, raw);
    if (!v.ok) return Response.json({ ok: false, error: v.reason }, { status: 401 });
  } else if (process.env.RALLY_ALLOW_UNSIGNED !== "1") {
    return Response.json({ ok: false, error: "LINQ_WEBHOOK_SECRET not configured" }, { status: 401 });
  }

  let evt: Record<string, unknown>;
  try {
    evt = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "bad json" }, { status: 400 });
  }

  const msg = parseMessageReceived(evt);
  const vote = msg ? null : parsePollVote(evt);
  if (msg || vote) {
    after(async () => {
      try {
        const deps = defaultDeps();
        const r: { decision: string; planId?: string } = msg ? await handleInbound(msg, deps, startedAt) : await handlePollVote(vote!, deps);
        console.log(`[rally] ${String(evt.event_type)} -> ${r.decision} (${Date.now() - startedAt} ms)`);
        // Opportunistic tick for this chat's plan (Vercel Hobby crons run only daily).
        if (msg && r.planId) await tick(deps, [r.planId]);
      } catch (err) {
        console.error("[rally] processing failed", (err as Error).message);
      }
    });
  }
  return Response.json({ ok: true, handled: Boolean(msg || vote), event_type: evt.event_type ?? null });
}
