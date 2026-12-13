import path from "node:path";
import type { KV } from "./types";
import { MemoryKV } from "./memory";
import { FileKV } from "./file";
import { UpstashKV } from "./upstash";

export type { KV } from "./types";

let kv: KV | null = null;

/** Pick a store: RALLY_STORE=memory|file|upstash. Default: upstash if its env exists, else file. */
export function getKV(): KV {
  if (kv) return kv;
  const driver = process.env.RALLY_STORE || "";
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (driver === "upstash" || (!driver && url && token)) {
    if (!url || !token) throw new Error("RALLY_STORE=upstash needs KV_REST_API_URL and KV_REST_API_TOKEN");
    kv = new UpstashKV(url, token);
  } else if (driver === "memory" || process.env.VITEST) {
    kv = new MemoryKV();
  } else {
    const file = process.env.RALLY_DATA_FILE || (process.env.VERCEL ? "/tmp/rally-state.json" : path.join(process.cwd(), ".data", "state.json"));
    kv = new FileKV(file);
  }
  return kv;
}

/** Tests only. */
export function setKV(next: KV | null) {
  kv = next;
}
