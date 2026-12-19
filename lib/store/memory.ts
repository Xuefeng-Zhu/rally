import type { KV } from "./types";

type Entry = { v: string; exp?: number };

export class MemoryKV implements KV {
  protected data = new Map<string, Entry>();

  protected alive(key: string): Entry | undefined {
    const e = this.data.get(key);
    if (!e) return undefined;
    if (e.exp && e.exp < Date.now()) {
      this.data.delete(key);
      return undefined;
    }
    return e;
  }
  async get<T>(key: string): Promise<T | null> {
    const e = this.alive(key);
    return e ? (JSON.parse(e.v) as T) : null;
  }
  async set<T>(key: string, value: T, opts?: { ttlSec?: number }): Promise<void> {
    this.data.set(key, { v: JSON.stringify(value), exp: opts?.ttlSec ? Date.now() + opts.ttlSec * 1000 : undefined });
    this.changed();
  }
  async del(key: string): Promise<void> {
    this.data.delete(key);
    this.changed();
  }
  async setNX(key: string, value: unknown, opts?: { ttlSec?: number }): Promise<boolean> {
    if (this.alive(key)) return false;
    await this.set(key, value, opts);
    return true;
  }
  async compareAndSet<T>(key: string, before: T, after: T, ttlSec: number): Promise<boolean> {
    if (this.alive(key)?.v !== JSON.stringify(before)) return false;
    await this.set(key, after, { ttlSec });
    return true;
  }
  async keys(prefix: string): Promise<string[]> {
    return [...this.data.keys()].filter((k) => k.startsWith(prefix) && this.alive(k));
  }
  protected changed(): void {}
}
