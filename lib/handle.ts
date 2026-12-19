/** Normalize a handle so "+1 (415) 555-0100" and "+14155550100" hash the same. */
export function normalizeHandle(handle: string): string {
  const h = handle.trim();
  if (h.startsWith("wa-user:")) return h;
  if (h.includes("@")) return h.toLowerCase();
  const digits = h.replace(/[^\d+]/g, "");
  return digits.startsWith("+") ? digits : `+${digits}`;
}
