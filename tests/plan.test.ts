import { describe, it, expect } from "vitest";
import * as P from "@/lib/plan";

const T0 = Date.parse("2026-12-14T18:00:00Z");
const opts: P.PlanOption[] = [
  { label: "Fri 7pm Sichuan", startISO: "2026-12-18T19:00:00-08:00", place: "Sichuan House" },
  { label: "Sat 6pm Ramen", startISO: "2026-12-19T18:00:00-08:00", place: null },
  { label: "Sun brunch", startISO: null, place: null },
];
const people = ["+1A", "+1B", "+1C", "+1D"];
const fresh = () => P.proposeOptions(P.newPlan("p1", "c1", T0), { topic: "dinner", options: opts, participants: people, voteMode: "numbered", now: T0 });

describe("plan state machine", () => {
  it("idle -> collecting with 2-4 options", () => {
    const p = fresh();
    expect(p.status).toBe("collecting");
    expect(p.options).toHaveLength(3);
    expect(() => P.proposeOptions(P.newPlan("x", "c", T0), { topic: "t", options: [opts[0]], participants: [], voteMode: "numbered", now: T0 })).toThrow(P.PlanError);
  });

  it("parses numbered votes in en/zh", () => {
    expect(P.parseNumberedVote("2", 3)).toEqual([1]);
    expect(P.parseNumberedVote("1, 3", 3)).toEqual([0, 2]);
    expect(P.parseNumberedVote("1 and 2!", 3)).toEqual([0, 1]);
    expect(P.parseNumberedVote("选2", 3)).toEqual([1]);
    expect(P.parseNumberedVote("1和3", 3)).toEqual([0, 2]);
    expect(P.parseNumberedVote("4", 3)).toBeNull();
    expect(P.parseNumberedVote("I have 2 kids", 3)).toBeNull();
  });

  it("records votes, tallies, and locks on strict majority", () => {
    let p = fresh();
    p = P.recordVote(p, "+1A", [0], T0);
    p = P.recordVote(p, "+1B", [0, 1], T0);
    expect(P.tally(p)).toEqual([2, 1, 0]);
    expect(P.decideLock(p)).toBeNull(); // 2 of 4 is not > half
    p = P.recordVote(p, "+1C", [0], T0);
    expect(P.decideLock(p)).toBe(0);
    p = P.lock(p, 0, T0);
    expect(p.status).toBe("locked");
    expect(p.eventStartISO).toBe(opts[0].startISO);
    expect(() => P.recordVote(p, "+1D", [1], T0)).toThrow(P.PlanError);
  });

  it("locks when everyone voted even without majority (tie -> earliest)", () => {
    let p = P.proposeOptions(P.newPlan("p2", "c", T0), { topic: "t", options: opts.slice(0, 2), participants: ["a", "b"], voteMode: "poll", now: T0 });
    p = P.recordVote(p, "a", [0], T0);
    p = P.recordVote(p, "b", [1], T0);
    expect(P.decideLock(p)).toBe(0);
  });

  it("supports poll add/remove toggles", () => {
    let p = fresh();
    p = P.recordVote(p, "+1A", [0], T0, "add");
    p = P.recordVote(p, "+1A", [1], T0, "add");
    expect(p.votes["+1A"]).toEqual([0, 1]);
    p = P.recordVote(p, "+1A", [0], T0, "remove");
    expect(p.votes["+1A"]).toEqual([1]);
    p = P.recordVote(p, "+1A", [1], T0, "remove");
    expect(p.votes["+1A"]).toBeUndefined();
  });

  it("nudges non-responders one at a time after the wait", () => {
    let p = P.recordVote(fresh(), "+1A", [0], T0);
    expect(P.nextNudge(p, T0 + 30 * 60_000, 60)).toBeNull();
    const first = P.nextNudge(p, T0 + 61 * 60_000, 60);
    expect(first).toBe("+1B");
    p = P.markNudged(p, first!, T0 + 61 * 60_000);
    expect(p.status).toBe("nudging");
    expect(P.nextNudge(p, T0 + 62 * 60_000, 60)).toBeNull(); // spaced out
    expect(P.nextNudge(p, T0 + 122 * 60_000, 60)).toBe("+1C");
    // votes still accepted while nudging
    p = P.recordVote(p, "+1B", [0], T0 + 70 * 60_000);
    expect(P.nonResponders(p)).toEqual(["+1C", "+1D"]);
  });

  it("reminds once within the lead window before start", () => {
    let p = P.lock(fresh(), 0, T0);
    const start = Date.parse(opts[0].startISO!);
    expect(P.dueForReminder(p, start - 4 * 3600_000)).toBe(false);
    expect(P.dueForReminder(p, start - 2 * 3600_000)).toBe(true);
    p = P.markReminded(p, start - 2 * 3600_000);
    expect(p.status).toBe("reminded");
    expect(P.dueForReminder(p, start - 3600_000)).toBe(false);
  });

  it("no reminder without a start time; cancel works from any state", () => {
    const p = P.lock(fresh(), 2, T0);
    expect(P.dueForReminder(p, T0)).toBe(false);
    expect(P.cancel(p, T0).status).toBe("cancelled");
    expect(() => P.proposeOptions(p, { topic: "x", options: opts, participants: [], voteMode: "numbered", now: T0 })).toThrow();
  });
});

import { buildIcs } from "@/lib/ics";
describe("ics", () => {
  it("builds a valid VEVENT in UTC with escaping", () => {
    const ics = buildIcs({ uid: "p1", title: "Dinner, Fri", start: new Date(Date.UTC(2026, 11, 19, 3, 0, 0)), location: "Sichuan House; Bellevue" });
    expect(ics).toContain("DTSTART:20261219T030000Z");
    expect(ics).toContain("DTEND:20261219T050000Z");
    expect(ics).toContain("SUMMARY:Dinner\\, Fri");
    expect(ics).toContain("LOCATION:Sichuan House\\; Bellevue");
    expect(ics.split("\r\n")[0]).toBe("BEGIN:VCALENDAR");
  });
});
