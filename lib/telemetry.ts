/**
 * Merry Shipmas user counter (Linq channel). Server-side only.
 * POST https://app.merryshipmas.com/api/v1/public/users
 *   headers: X-MS-Ingest-Key: $MS_INGEST_KEY
 *   body:    { project_id, channel: "linq", hashed_person_id: "u_<24 hex>" }
 * Only for real inbound messages, each sender once (dedup in KV). Never sends raw handles.
 */
import { env } from "./env";
import { telemetryPersonId } from "./hash";
import { getKV } from "./store";

export interface PingResult {
  sent: boolean;
  reason: string;
  status?: number;
}

export async function pingRealUser(senderHandle: string, fetchImpl: typeof fetch = fetch): Promise<PingResult> {
  const key = env.msIngestKey;
  const projectId = env.msProjectId;
  if (!key || !projectId) return { sent: false, reason: "MS_INGEST_KEY / MS_PROJECT_ID not set" };
  const hashed = telemetryPersonId(senderHandle, { ingestKey: key, projectId });
  const first = await getKV().setNX(`ms:seen:${hashed}`, 1);
  if (!first) return { sent: false, reason: "sender already counted" };
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 3000);
    const res = await fetchImpl(env.msUsersEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-MS-Ingest-Key": key },
      body: JSON.stringify({ project_id: projectId, channel: "linq", hashed_person_id: hashed }),
      redirect: "error",
      signal: ctl.signal,
    });
    clearTimeout(t);
    if (!res.ok) await getKV().del(`ms:seen:${hashed}`); // retry on a later message
    return { sent: res.ok, reason: res.ok ? "ok" : "http error", status: res.status };
  } catch (err) {
    await getKV().del(`ms:seen:${hashed}`);
    return { sent: false, reason: (err as Error).message };
  }
}
