import { normalizeHandle } from "./handle";
import type { Plan, RSVP } from "./plan";

// Reserve malformed guest commands for private help, keeping them out of the model and public feed.
export function parseRSVP(command: string): RSVP | "count" | "invalid" | null {
  const text = command.trim().replace(/^(?:rsvp\s+)/i, "").replace(/＋/g, "+");
  const yes = /^(?:in|参加)(?:\s*\+\s*(\d{1,2}))?[.!。！]?$/i.exec(text);
  if (yes) {
    const guests = Number(yes[1] ?? 0);
    return guests ? { guests } : "in";
  }
  if (/^(out|不参加)[.!。！]?$/i.test(text)) return "out";
  if (/^(headcount|rsvp|人数)$/i.test(text)) return "count";
  if (/^(?:in|out|参加|不参加)\s*(?:\+|[-−]\s*\d)/i.test(text)) return "invalid";
  return null;
}

export function guestHelp(plan: Plan) {
  return plan.lang === "zh" ? "回复「参加 +2」表示你和两位同行者（可带 0–99 人）。独自参加请回复「参加」，取消出席请回复「不参加」。"
    : "Use IN +2 for you and two guests (0–99 guests). Reply IN for just you or OUT to decline.";
}

export function rsvpLabel(answer: RSVP, lang: Plan["lang"]) {
  const yes = lang === "zh" ? "参加" : "IN";
  if (answer === "out") return lang === "zh" ? "不参加" : "OUT";
  return answer === "in" ? yes : `${yes} +${answer.guests}`;
}

export function canRSVP(plan: Plan) {
  return plan.status === "locked" || plan.status === "reminded";
}

export function headcount(plan: Plan) {
  const people = new Set(plan.participants.map(normalizeHandle));
  let confirmed = 0, guests = 0, declined = 0;
  for (const id of people) {
    const answer = plan.rsvps?.[id];
    if (!answer) continue;
    if (answer === "out") declined++;
    else {
      confirmed++;
      if (answer !== "in") guests += answer.guests;
    }
  }
  return { attending: confirmed + guests, confirmed, guests, declined, pending: people.size - confirmed - declined };
}

export function attendanceLine(plan: Plan) {
  const { attending, confirmed, guests, declined, pending } = headcount(plan);
  if (plan.lang === "zh") {
    const size = guests ? `共 ${attending} 人参加（${confirmed} 人确认，另带 ${guests} 人）\n` : `${attending} 人参加 · `;
    return `${size}${declined} 人不参加 · ${pending} 人待回复${pending ? "" : "\n所有人都已回复。"}`;
  }
  const size = guests
    ? `Party of ${attending} (${confirmed} confirmed + ${guests} guest${guests === 1 ? "" : "s"})\n`
    : `${attending} attending · `;
  return `${size}${declined} declined · ${pending} pending${pending ? "" : "\nEveryone has replied."}`;
}

export function rsvpPrompt(plan: Plan) {
  return plan.lang === "zh" ? "回复「参加」或「不参加」。带一位朋友请回复「参加 +1」。发送 Rally 人数 查看统计。"
    : "Reply IN or OUT to RSVP. Bringing a guest? Send IN +1. Send Rally headcount for totals.";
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
  const prev = plan.rsvps?.[who];
  if (prev === answer || (typeof prev === "object" && typeof answer === "object" && prev.guests === answer.guests)) {
    const label = rsvpLabel(answer, plan.lang);
    const ack = zh ? `已经记录${label}。` : `Already marked ${label}.`;
    return ack + "\n" + attendanceLine(plan);
  }
  return { ...plan, rsvps: { ...plan.rsvps, [who]: answer }, updatedAt: now };
}
