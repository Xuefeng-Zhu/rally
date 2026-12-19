import type { KV } from "./types";

/**
 * Upstash Redis / Vercel KV adapter over the REST API (KV_REST_API_URL + KV_REST_API_TOKEN,
 * or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN).
 * STUB STATUS: written against the documented REST command format but not yet exercised against a live
 * database. Select it with RALLY_STORE=upstash once the env vars exist.
 */
export class UpstashKV implements KV {
  constructor(private url: string, private token: string) {}

  private async cmd<T>(...args: (string | number)[]): Promise<T> {
    const res = await fetch(this.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Upstash HTTP ${res.status}`);
    const data = (await res.json()) as { result: T; error?: string };
    if (data.error) throw new Error(data.error);
    return data.result;
  }
  async get<T>(key: string): Promise<T | null> {
    const v = await this.cmd<string | null>("GET", key);
    return v == null ? null : (JSON.parse(v) as T);
  }
  async set<T>(key: string, value: T, opts?: { ttlSec?: number }): Promise<void> {
    const args: (string | number)[] = ["SET", key, JSON.stringify(value)];
    if (opts?.ttlSec) args.push("EX", opts.ttlSec);
    await this.cmd(...args);
  }
  async del(key: string): Promise<void> {
    await this.cmd("DEL", key);
  }
  async setNX(key: string, value: unknown, opts?: { ttlSec?: number }): Promise<boolean> {
    const args: (string | number)[] = ["SET", key, JSON.stringify(value), "NX"];
    if (opts?.ttlSec) args.push("EX", opts.ttlSec);
    return (await this.cmd<string | null>(...args)) === "OK";
  }
  async compareAndSet<T>(key: string, before: T, after: T, ttlSec: number): Promise<boolean> {
    const script = "if redis.call('GET',KEYS[1]) ~= ARGV[1] then return 0 end " +
      "redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]) return 1";
    return (await this.cmd<number>("EVAL", script, 1, key, JSON.stringify(before), JSON.stringify(after), ttlSec)) === 1;
  }
  async keys(prefix: string): Promise<string[]> {
    // SCAN would be better at scale; KEYS is fine for hackathon-sized data.
    return this.cmd<string[]>("KEYS", `${prefix}*`);
  }
}
