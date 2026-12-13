import { env } from "@/lib/env";
import { isNebiusConfigured } from "@/lib/nebius/client";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({
    ok: true,
    service: "rally",
    time: new Date().toISOString(),
    linq: { configured: Boolean(env.linqApiKey), webhook_secret: Boolean(env.linqWebhookSecret), phone: Boolean(env.linqPhone) },
    nebius: { configured: isNebiusConfigured(), model: process.env.NEBIUS_MODEL_ID || null },
    telemetry: { configured: Boolean(env.msIngestKey && env.msProjectId) },
  });
}
