import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Standard Webhooks verification (https://www.standardwebhooks.com/), as Linq documents it:
 * signed content = `${webhook-id}.${webhook-timestamp}.${rawBody}`, key = base64-decoded secret
 * after the `whsec_` prefix, signature header = space-separated `v1,<base64>` entries.
 */
export const WEBHOOK_TOLERANCE_SEC = 300;

export type VerifyResult = { ok: true } | { ok: false; reason: string };

export function signStandardWebhook(secret: string, id: string, timestamp: number | string, rawBody: string): string {
  const key = Buffer.from(secret.startsWith("whsec_") ? secret.slice(6) : secret, "base64");
  return "v1," + createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest("base64");
}

export function verifyStandardWebhook(
  secret: string,
  headers: { get(name: string): string | null },
  rawBody: string,
  nowSec: number = Math.floor(Date.now() / 1000),
  toleranceSec: number = WEBHOOK_TOLERANCE_SEC
): VerifyResult {
  if (!secret) return { ok: false, reason: "no secret configured" };
  const id = headers.get("webhook-id");
  const ts = headers.get("webhook-timestamp");
  const sigHeader = headers.get("webhook-signature");
  if (!id || !ts || !sigHeader) return { ok: false, reason: "missing webhook-* headers" };
  if (!/^\d+$/.test(ts)) return { ok: false, reason: "bad timestamp" };
  const tsNum = Number(ts);
  if (Math.abs(nowSec - tsNum) > toleranceSec) return { ok: false, reason: "timestamp outside tolerance" };
  const expected = Buffer.from(signStandardWebhook(secret, id, ts, rawBody).slice(3), "base64");
  for (const part of sigHeader.split(" ")) {
    const [ver, sig] = part.split(",", 2);
    if (ver !== "v1" || !sig) continue;
    const got = Buffer.from(sig, "base64");
    if (got.length === expected.length && timingSafeEqual(got, expected)) return { ok: true };
  }
  return { ok: false, reason: "signature mismatch" };
}
