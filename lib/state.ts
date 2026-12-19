/** Persistence helpers on top of the KV adapter: chat state, plans, the public turn mirror, badge telemetry. */
import { getKV } from "./store";
import type { Plan } from "./plan";
import type { NebiusTelemetryJson } from "./nebius/badge-helper";
import type { Lang } from "./lang";

export interface HistoryLine {
  who: string; // hashed person id or "Rally"
  text: string; // raw text, server-side only, 24h TTL
  at: number;
}

export interface ChatState {
  chatId: string;
  isGroup: boolean;
  lang: Lang;
  outboundCount: number;
  muted: boolean;
  day: string;
  proactiveToday: number;
  totalToday: number;
  spokenTopics: string[];
  knownHandles: string[]; // raw handles seen in this chat (server-side only)
  history: HistoryLine[];
  planId?: string;
  service?: string;
  lastInboundAt?: number;
}

export interface Turn {
  id: string;
  at: string;
  chat: string; // c_<hash>
  group: boolean;
  role: "user" | "rally";
  who: string; // u_<hash> or "rally"
  text: string; // redacted
  latency_ms?: number;
  model?: string;
  decision?: string;
}

const CHAT_TTL = 7 * 24 * 3600;
const HISTORY_TTL_MS = 24 * 3600 * 1000;

export function blankChat(chatId: string, isGroup: boolean, day: string): ChatState {
  return { chatId, isGroup, lang: "en", outboundCount: 0, muted: false, day, proactiveToday: 0, totalToday: 0, spokenTopics: [], knownHandles: [], history: [] };
}

export async function loadChat(chatId: string, defaultIsGroup: boolean, day: string): Promise<ChatState> {
  const c = (await getKV().get<ChatState>(`chat:${chatId}`)) ?? blankChat(chatId, defaultIsGroup, day);
  if (c.day !== day) Object.assign(c, { day, proactiveToday: 0, totalToday: 0, spokenTopics: [] });
  const cutoff = Date.now() - HISTORY_TTL_MS;
  c.history = c.history.filter((h) => h.at >= cutoff).slice(-30);
  return c;
}

export async function saveChat(c: ChatState): Promise<void> {
  await getKV().set(`chat:${c.chatId}`, c, { ttlSec: CHAT_TTL });
}

export async function loadPlan(id: string | undefined): Promise<Plan | null> {
  return id ? getKV().get<Plan>(`plan:${id}`) : null;
}
export async function savePlan(p: Plan): Promise<void> {
  await getKV().set(`plan:${p.id}`, p, { ttlSec: 30 * 24 * 3600 });
  if (p.pollMessageId) await getKV().set(`poll:${p.pollMessageId}`, p.id, { ttlSec: 30 * 24 * 3600 });
}
export async function planIdForPoll(messageId: string): Promise<string | null> {
  return getKV().get<string>(`poll:${messageId}`);
}

export async function pushTurn(t: Turn): Promise<void> {
  const kv = getKV();
  const turns = (await kv.get<Turn[]>("turns")) ?? [];
  turns.push(t);
  await kv.set("turns", turns.slice(-20));
}
export async function lastTurns(n = 5): Promise<Turn[]> {
  return ((await getKV().get<Turn[]>("turns")) ?? []).slice(-n);
}

export async function setBadge(t: NebiusTelemetryJson & { at: string }): Promise<void> {
  await getKV().set("badge:last", t);
}
export async function getBadge(): Promise<(NebiusTelemetryJson & { at: string }) | null> {
  return getKV().get("badge:last");
}

/** Webhook idempotency (Linq is at-least-once): true the first time an event id is seen. */
export async function firstTimeEvent(eventId: string): Promise<boolean> {
  return getKV().setNX(`evt:${eventId}`, 1, { ttlSec: 48 * 3600 });
}

export async function recordLatency(ms: number): Promise<void> {
  const kv = getKV();
  const arr = (await kv.get<number[]>("latencies")) ?? [];
  arr.push(ms);
  await kv.set("latencies", arr.slice(-100));
}
export async function medianLatency(): Promise<number | null> {
  const arr = [...((await getKV().get<number[]>("latencies")) ?? [])].sort((a, b) => a - b);
  return arr.length ? arr[Math.floor(arr.length / 2)] : null;
}
