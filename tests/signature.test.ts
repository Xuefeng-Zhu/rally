import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { signStandardWebhook, verifyStandardWebhook } from "@/lib/signature";

// Expected value computed independently, exactly as Linq's docs describe:
// HMAC-SHA256(base64decode(secret without "whsec_"), `${id}.${ts}.${body}`), base64, prefixed "v1,".
const SECRET = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw7Jxx2Oll+OE=";
const ID = "msg_p5jXN8AQM9LWM0D4loKWxJek";
const TS = 1614265330;
const BODY = '{"test": 2432232314}';
const EXPECTED =
  "v1," + createHmac("sha256", Buffer.from(SECRET.slice(6), "base64")).update(`${ID}.${TS}.${BODY}`).digest("base64");

const headers = (h: Record<string, string>) => ({ get: (n: string) => h[n.toLowerCase()] ?? null });

describe("Standard Webhooks signature", () => {
  it("signs per the documented algorithm", () => {
    expect(signStandardWebhook(SECRET, ID, TS, BODY)).toBe(EXPECTED);
  });
  it("accepts a valid signature within tolerance", () => {
    const r = verifyStandardWebhook(SECRET, headers({ "webhook-id": ID, "webhook-timestamp": String(TS), "webhook-signature": EXPECTED }), BODY, TS + 10);
    expect(r.ok).toBe(true);
  });
  it("accepts when one of several space-separated signatures matches", () => {
    const r = verifyStandardWebhook(SECRET, headers({ "webhook-id": ID, "webhook-timestamp": String(TS), "webhook-signature": `v1,AAAA ${EXPECTED}` }), BODY, TS);
    expect(r.ok).toBe(true);
  });
  it("rejects a tampered body", () => {
    const r = verifyStandardWebhook(SECRET, headers({ "webhook-id": ID, "webhook-timestamp": String(TS), "webhook-signature": EXPECTED }), BODY + " ", TS);
    expect(r).toEqual({ ok: false, reason: "signature mismatch" });
  });
  it("rejects replays older than 300 s and future timestamps", () => {
    const h = headers({ "webhook-id": ID, "webhook-timestamp": String(TS), "webhook-signature": EXPECTED });
    expect(verifyStandardWebhook(SECRET, h, BODY, TS + 301).ok).toBe(false);
    expect(verifyStandardWebhook(SECRET, h, BODY, TS - 301).ok).toBe(false);
    expect(verifyStandardWebhook(SECRET, h, BODY, TS + 300).ok).toBe(true);
  });
  it("rejects missing headers, wrong secret, and no secret", () => {
    expect(verifyStandardWebhook(SECRET, headers({}), BODY, TS).ok).toBe(false);
    const h = headers({ "webhook-id": ID, "webhook-timestamp": String(TS), "webhook-signature": EXPECTED });
    expect(verifyStandardWebhook("whsec_" + Buffer.from("other").toString("base64"), h, BODY, TS).ok).toBe(false);
    expect(verifyStandardWebhook("", h, BODY, TS).ok).toBe(false);
  });
});
