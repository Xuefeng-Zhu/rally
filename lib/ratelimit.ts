/** Tiny per-instance fixed-window limiter for the public /api/brain endpoint (protects token spend). */
const hits = new Map<string, { n: number; reset: number }>();

export function allow(key: string, limit = 20, windowMs = 60_000, now = Date.now()): boolean {
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    return true;
  }
  h.n++;
  return h.n <= limit;
}
