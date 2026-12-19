import { createHmac, randomBytes } from "node:crypto";

// Without HASH_SECRET we never use a guessable key in production: a random per-process key keeps
// ids unlinkable to phone numbers (they just will not be stable across restarts).
const EPHEMERAL_KEY = randomBytes(32).toString("hex");
function mirrorKey(secret: string): string {
  if (secret) return secret;
  return process.env.NODE_ENV === "production" ? EPHEMERAL_KEY : "rally-dev-only-secret";
}

/** `u_` + first 24 lowercase hex chars of HMAC-SHA256(key, message). */
export function hmacId(key: string, message: string, prefix = "u_"): string {
  if (!key) throw new Error("hash key missing");
  return prefix + createHmac("sha256", key).update(message).digest("hex").slice(0, 24);
}

/** Normalize a handle so "+1 (415) 555-0100" and "+14155550100" hash the same. */
export function normalizeHandle(handle: string): string {
  const h = handle.trim();
  if (h.startsWith("wa-user:")) return h;
  if (h.includes("@")) return h.toLowerCase();
  const digits = h.replace(/[^\d+]/g, "");
  return digits.startsWith("+") ? digits : `+${digits}`;
}

/**
 * Public / mirror id for a sender: HMAC-SHA256(HASH_SECRET, handle) -> u_<24 hex>.
 * Used everywhere a person appears outside our server (the /api/turns mirror, logs).
 */
export function personId(handle: string, secret = process.env.HASH_SECRET || ""): string {
  return hmacId(mirrorKey(secret), normalizeHandle(handle));
}

/** Chat id for the public mirror (never expose Linq chat ids). */
export function chatPublicId(chatId: string, secret = process.env.HASH_SECRET || ""): string {
  return hmacId(mirrorKey(secret), `chat:${chatId}`, "c_").slice(0, 14);
}

/**
 * Merry Shipmas telemetry id, exactly as the shipmas-starter README specifies for Linq:
 * "u_" + HMAC_SHA256(MS_INGEST_KEY, `${MS_PROJECT_ID}:linq:${sender}`).hex().slice(0, 24)
 * Falls back to HASH_SECRET as the key only if MS_INGEST_KEY is unset (no ping is sent then anyway).
 */
export function telemetryPersonId(
  handle: string,
  opts: { ingestKey?: string; projectId?: string } = {}
): string {
  const key = opts.ingestKey ?? process.env.MS_INGEST_KEY ?? "";
  const projectId = opts.projectId ?? process.env.MS_PROJECT_ID ?? "";
  return hmacId(key, `${projectId}:linq:${normalizeHandle(handle)}`);
}
