import { describe, expect, it } from "vitest";
import { demoReducer, players, startDemo } from "../lib/simulation";
import { headcount } from "../lib/rsvp";
import { tally, type Plan, type RSVP } from "../lib/plan";

const now = new Date(2026, 11, 18, 20).getTime(); // Friday evening, local time
function vote(plan: Plan, who: 0 | 1, choice: number) {
  return demoReducer(plan, { type: "vote", player: players[who], choice, now });
}
function reply(plan: Plan, who: 0 | 1, answer: RSVP) {
  return demoReducer(plan, { type: "reply", player: players[who], answer, now });
}

describe("browser dinner simulation", () => {
  it("replaces votes, breaks ties, and keeps voting separate from attendance", () => {
    const open = startDemo();
    expect(reply(open, 1, "in")).toBe(open);
    const revised = vote(vote(open, 1, 0), 1, 1);
    expect(tally(revised)).toEqual([0, 1]);
    const locked = vote(revised, 0, 0);
    expect(locked.lockedOption).toBe(0);
    expect(locked.eventStartISO).toBe(new Date(2026, 11, 25, 18).toISOString());
    expect(headcount(locked).pending).toBe(2);
    expect(vote(locked, 0, 1)).toBe(locked);
  });

  it("reproduces the two-chat guest count and clears the entire demo on restart", () => {
    const locked = vote(vote(startDemo(), 0, 1), 1, 1);
    expect(locked.eventStartISO).toBe(new Date(2026, 11, 25, 19).toISOString());
    const five = reply(reply(locked, 0, { guests: 2 }), 1, { guests: 1 });
    expect(headcount(five)).toEqual({ attending: 5, confirmed: 2, guests: 3, declined: 0, pending: 0 });
    const six = reply(five, 1, { guests: 2 });
    expect(headcount(six).attending).toBe(6);
    expect(reply(six, 1, { guests: 2 })).toBe(six);
    const three = reply(six, 0, "out");
    expect(headcount(three).attending).toBe(3);
    expect(headcount(reply(three, 1, "in")).attending).toBe(1);
    expect(headcount(reply(three, 1, "out")).declined).toBe(2);
    expect(demoReducer(three, { type: "restart" })).toEqual(startDemo());
  });
});
