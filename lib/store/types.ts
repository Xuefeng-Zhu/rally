/** Minimal key-value contract. Values are JSON-serializable. */
export interface KV {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, opts?: { ttlSec?: number }): Promise<void>;
  del(key: string): Promise<void>;
  /** Set only if absent; returns true when this call created the key (used for idempotency). */
  setNX(key: string, value: unknown, opts?: { ttlSec?: number }): Promise<boolean>;
  /** Atomic JSON comparison and replacement for concurrent votes on one plan. */
  compareAndSet<T>(key: string, before: T, after: T, ttlSec: number): Promise<boolean>;
  /** Keys with a prefix (small datasets only; used by the cron tick). */
  keys(prefix: string): Promise<string[]>;
}
