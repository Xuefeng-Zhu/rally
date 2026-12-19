/**
 * Per-chat plan state machine (pure functions, no I/O):
 *
 *   idle ──propose──▶ collecting ──(no reply after N min)──▶ nudging
 *                        │  ▲                                  │
 *                        │  └──────────── votes ───────────────┤
 *                        └──────(majority / all voted / told)──┴──▶ locked ──(event day)──▶ reminded
 *   any active state ──cancel──▶ cancelled        (reminded/cancelled ──propose──▶ collecting: new plan)
 */
export type PlanStatus = "idle" | "collecting" | "nudging" | "locked" | "reminded" | "cancelled";
// Keep v3 answers valid. An object represents one confirmed member bringing guests.
export type RSVP = "in" | "out" | { guests: number };
export type VoteMode = "poll" | "numbered";

export interface PlanOption {
  label: string;
  startISO: string | null;
  place: string | null;
  linqOptionId?: string;
}

export interface Plan {
  id: string;
  chatId: string;
  status: PlanStatus;
  topic: string;
  lang: "zh" | "en";
  options: PlanOption[];
  /** voter key (raw handle, server-side only) -> chosen option indexes */
  votes: Record<string, number[]>;
  /** raw handles of the people expected to vote (server-side only, never exposed) */
  participants: string[];
  /** One explicit attendance answer per normalized handle, independent of time votes. */
  rsvps?: Record<string, RSVP>;
  voteMode: VoteMode;
  pollMessageId?: string;
  organizer?: string;
  bridge?: {
    code: string;
    expires: number;
    rooms: { id: string; voters: string[]; relay?: boolean }[];
  };
  createdAt: number;
  updatedAt: number;
  collectingSince?: number;
  nudged: string[];
  lastNudgeAt?: number;
  lockedOption?: number;
  lockedAt?: number;
  eventStartISO?: string | null;
  reminderSentAt?: number;
}

export class PlanError extends Error {}

const ACTIVE: PlanStatus[] = ["collecting", "nudging"];
export const isCollecting = (p: Plan | null | undefined) => !!p && ACTIVE.includes(p.status);

export function newPlan(id: string, chatId: string, now: number, lang: "zh" | "en" = "en"): Plan {
  return { id, chatId, status: "idle", topic: "", lang, options: [], votes: {}, participants: [], voteMode: "numbered", createdAt: now, updatedAt: now, nudged: [] };
}

export function proposeOptions(
  plan: Plan,
  input: { topic: string; options: PlanOption[]; participants: string[]; voteMode: VoteMode; now: number; lang?: "zh" | "en" }
): Plan {
  if (plan.status === "locked") throw new PlanError("plan already locked; cancel it first");
  const options = input.options.filter((o) => o.label.trim()).slice(0, 4);
  if (options.length < 2) throw new PlanError("need at least 2 options");
  return {
    ...plan,
    status: "collecting",
    topic: input.topic || plan.topic,
    lang: input.lang ?? plan.lang,
    options,
    votes: {},
    rsvps: undefined,
    participants: [...new Set(input.participants)],
    voteMode: input.voteMode,
    collectingSince: input.now,
    nudged: [],
    lastNudgeAt: undefined,
    lockedOption: undefined,
    lockedAt: undefined,
    eventStartISO: undefined,
    reminderSentAt: undefined,
    pollMessageId: undefined,
    updatedAt: input.now,
  };
}

export function recordVote(plan: Plan, voter: string, optionIdxs: number[], now: number, op: "set" | "add" | "remove" = "set"): Plan {
  if (!isCollecting(plan)) throw new PlanError(`cannot vote while ${plan.status}`);
  const valid = optionIdxs.filter((i) => Number.isInteger(i) && i >= 0 && i < plan.options.length);
  if (!valid.length) throw new PlanError("no valid option");
  const prev = plan.votes[voter] ?? [];
  let next: number[];
  if (op === "set") next = [...new Set(valid)];
  else if (op === "add") next = [...new Set([...prev, ...valid])];
  else next = prev.filter((i) => !valid.includes(i));
  const votes = { ...plan.votes };
  if (next.length) votes[voter] = next.sort((a, b) => a - b);
  else delete votes[voter];
  const participants = plan.participants.includes(voter) ? plan.participants : [...plan.participants, voter];
  return { ...plan, votes, participants, updatedAt: now };
}

/** Parse "2", "1,3", "1 and 2", "选2", "#2", "option 2" into zero-based indexes. */
export function parseNumberedVote(text: string, nOptions: number): number[] | null {
  const m = text
    .trim()
    .match(/^(?:选|投|vote|option|opt|#)?\s*([1-9](?:\s*(?:,|，|、|和|and|&|\+|\/|\s)\s*[1-9])*)\s*(?:号)?\s*[!！.。👍]*$/i);
  if (!m) return null;
  const nums = [...m[1].matchAll(/[1-9]/g)].map((x) => Number(x[0]) - 1);
  if (!nums.length || nums.some((n) => n >= nOptions)) return null;
  return [...new Set(nums)];
}

export function tally(plan: Plan): number[] {
  const counts = plan.options.map(() => 0);
  for (const choice of Object.values(plan.votes)) for (const i of choice) counts[i]++;
  return counts;
}

export function nonResponders(plan: Plan): string[] {
  return plan.participants.filter((p) => !plan.votes[p]);
}

/** Lock when everyone voted, or one option has a strict majority of participants. Ties go to the earlier option. */
export function decideLock(plan: Plan): number | null {
  if (!isCollecting(plan)) return null;
  const counts = tally(plan);
  const voters = Object.keys(plan.votes).length;
  const total = Math.max(plan.participants.length, voters);
  if (!voters) return null;
  const best = counts.indexOf(Math.max(...counts));
  if (counts[best] * 2 > total) return best;
  if (voters >= total && total > 0) return best;
  return null;
}

export function lock(plan: Plan, optionIdx: number, now: number): Plan {
  if (!isCollecting(plan)) throw new PlanError(`cannot lock while ${plan.status}`);
  if (optionIdx < 0 || optionIdx >= plan.options.length) throw new PlanError("bad option");
  return { ...plan, status: "locked", lockedOption: optionIdx, lockedAt: now, eventStartISO: plan.options[optionIdx].startISO, updatedAt: now };
}

/** Next person to nudge (one at a time), or null. */
export function nextNudge(plan: Plan, now: number, afterMin: number): string | null {
  if (!isCollecting(plan) || !plan.collectingSince) return null;
  const since = plan.lastNudgeAt ?? plan.collectingSince;
  if (now - since < afterMin * 60_000) return null;
  return nonResponders(plan).find((p) => !plan.nudged.includes(p)) ?? null;
}

export function markNudged(plan: Plan, who: string, now: number): Plan {
  if (!isCollecting(plan)) throw new PlanError(`cannot nudge while ${plan.status}`);
  return { ...plan, status: "nudging", nudged: [...new Set([...plan.nudged, who])], lastNudgeAt: now, updatedAt: now };
}

/** Remind within `leadMin` before the event start (default 3 h), once. */
export function dueForReminder(plan: Plan, now: number, leadMin = 180): boolean {
  if (plan.status !== "locked" || plan.reminderSentAt || !plan.eventStartISO) return false;
  const start = Date.parse(plan.eventStartISO);
  if (Number.isNaN(start)) return false;
  return now >= start - leadMin * 60_000 && now < start;
}

export function markReminded(plan: Plan, now: number): Plan {
  if (plan.status !== "locked") throw new PlanError("only locked plans get reminders");
  return { ...plan, status: "reminded", reminderSentAt: now, updatedAt: now };
}

export function cancel(plan: Plan, now: number): Plan {
  return { ...plan, status: "cancelled", updatedAt: now };
}
