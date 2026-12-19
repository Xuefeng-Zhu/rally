import { after } from "next/server";
import { env } from "@/lib/env";
import { verifyStandardWebhook } from "@/lib/signature";
import { parseWhatsApp } from "@/lib/whatsapp";
import { defaultDeps, handleInbound } from "@/lib/agent";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: Request) {
  const raw = await req.text();
  if (!env.waSecret || !env.waKey) return Response.json({ ok: false }, { status: 503 });
  if (!verifyStandardWebhook(env.waSecret, req.headers, raw).ok) return Response.json({ ok: false }, { status: 401 });
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  const msg = parseWhatsApp(event);
  if (msg) {
    after(async () => {
      try {
        await handleInbound(msg, defaultDeps());
      } catch {
        console.error("[rally] WhatsApp processing failed");
      }
    });
  }
  return Response.json({ ok: true, handled: Boolean(msg) });
}
