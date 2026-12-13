/** Small timezone helpers (Intl only, no deps). */
export function tzOffsetMinutes(tz: string, at: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUTC = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return Math.round((asUTC - at.getTime()) / 60000);
}

export function offsetString(min: number): string {
  const s = min >= 0 ? "+" : "-";
  const a = Math.abs(min);
  return `${s}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}

/** "2026-12-13T15:06 Sunday (America/Los_Angeles, UTC-08:00)" for the prompt. */
export function nowForPrompt(tz: string, at: Date = new Date()): string {
  const d = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  const wd = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(at);
  return `${d}T${t} ${wd} (${tz}, UTC${offsetString(tzOffsetMinutes(tz, at))})`;
}

export function localDay(tz: string, at: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

export function formatWhen(iso: string | null | undefined, tz: string, lang: "zh" | "en"): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
}

/** "Mon 2026-12-14, Tue 2026-12-15, ..." for the next `days` days, so the model resolves "this Friday" correctly. */
export function upcomingDays(tz: string, at: Date = new Date(), days = 8): string {
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(at.getTime() + i * 86_400_000);
    const wd = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(d);
    out.push(`${i === 0 ? "today " : i === 1 ? "tomorrow " : ""}${wd} ${localDay(tz, d)}`);
  }
  return out.join(", ");
}
