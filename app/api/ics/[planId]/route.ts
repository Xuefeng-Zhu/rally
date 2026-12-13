import { loadPlan } from "@/lib/state";
import { buildIcs } from "@/lib/ics";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ planId: string }> }) {
  const { planId } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(planId)) return new Response("not found", { status: 404 });
  const plan = await loadPlan(planId);
  if (!plan || plan.lockedOption == null) return new Response("plan not locked yet", { status: 404 });
  const o = plan.options[plan.lockedOption];
  if (!o.startISO) return new Response("plan has no start time", { status: 404 });
  const ics = buildIcs({ uid: plan.id, title: `${plan.topic}: ${o.label}`.slice(0, 120), start: new Date(o.startISO), location: o.place, description: "Planned with Rally" });
  return new Response(ics, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="rally-${plan.id.slice(0, 8)}.ics"` },
  });
}
