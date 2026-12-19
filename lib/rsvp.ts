import { normalizeHandle } from "./hash";
import type { Plan, RSVP } from "./plan";

// Only whole commands count. An ordinary sentence containing "in" is never an RSVP.
export function parseRSVP(command: string): RSVP | "count" | null {
  const match = /^(?:rsvp\s+)?(in|out|参加|不参加)[.!。！]?$/i.exec(command);
  if (match) return /^(in|参加)$/i.test(match[1]) ? "in" : "out";
  return /^(headcount|rsvp|人数)$/i.test(command) ? "count" : null;
}

export function canRSVP(plan: Plan) {
  return plan.status === "locked" || plan.status === "reminded";
}

export function headcount(plan: Plan) {
  const people = new Set(plan.participants.map(normalizeHandle));
  let attending = 0, declined = 0;
  for (const id of people) {
    if (plan.rsvps?.[id] === "in") attending++;
    if (plan.rsvps?.[id] === "out") declined++;
  }
  return { attending, declined, pending: people.size - attending - declined };
}

export function attendanceLine(plan: Plan) {
  const { attending, declined, pending } = headcount(plan);
  if (plan.lang === "zh") {
    return `${attending} 人参加 · ${declined} 人不参加 · ${pending} 人待回复${pending ? "" : "\n所有人都已回复。"}`;
  }
  return `${attending} attending · ${declined} declined · ${pending} pending${pending ? "" : "\nEveryone has replied."}`;
}

export function rsvpPrompt(plan: Plan) {
  return plan.lang === "zh" ? "回复「参加」或「不参加」确认出席。发送 Rally 人数 查看统计。"
    : "Reply IN or OUT to RSVP. Send Rally headcount for totals.";
}

export function respond(plan: Plan, room: string, who: string, answer: RSVP, now: number): Plan | string {
  const zh = plan.lang === "zh";
  if (plan.status === "cancelled") return zh ? "计划已取消。" : "This plan has been cancelled.";
  if (!canRSVP(plan)) return zh ? "时间确定后再回复参加或不参加。" : "Vote for a time first. RSVP opens when the plan locks.";
  const members = plan.bridge ? plan.bridge.rooms.find(r => r.id === room)?.voters
    : room === plan.chatId ? plan.participants : undefined;
  if (!members?.some(id => normalizeHandle(id) === who) || !plan.participants.some(id => normalizeHandle(id) === who)) {
    return zh ? "你不在此计划中。" : "You’re not on this plan.";
  }
  if (plan.rsvps?.[who] === answer) {
    const ack = zh ? "已经记录。" : `Already marked ${answer.toUpperCase()}.`;
    return ack + "\n" + attendanceLine(plan);
  }
  return { ...plan, rsvps: { ...plan.rsvps, [who]: answer }, updatedAt: now };
}
