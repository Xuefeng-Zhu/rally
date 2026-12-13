import { env } from "@/lib/env";
import { getKV } from "@/lib/store";
import { defaultDeps, tick } from "@/lib/agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Nudges + reminders. Call from Vercel Cron (Authorization: Bearer $CRON_SECRET) or any external pinger. */
export async function GET(req: Request) {
  const auth = req.headers.get("authorization");
  if (!env.cronSecret || auth !== `Bearer ${env.cronSecret}`) return Response.json({ ok: false }, { status: 401 });
  const ids = (await getKV().keys("plan:")).map((k) => k.slice(5));
  const r = await tick(defaultDeps(), ids);
  return Response.json({ ok: true, plans: ids.length, ...r });
}
