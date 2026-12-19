import { decideLock, isCollecting, lock, newPlan, proposeOptions, recordVote, type Plan, type RSVP } from "./plan";
import { respond } from "./rsvp";

export const players = [
  { id: "you@example.test", room: "blue", name: "You" },
  { id: "wa-user:demo", room: "green", name: "Sam" },
] as const;

export function startDemo(): Plan {
  const plan = proposeOptions(newPlan("demo", players[0].room, 0), {
    topic: "Friday dinner",
    participants: players.map(player => player.id),
    options: ["6 PM", "7 PM"].map(label => ({ label, startISO: null, place: null })),
    voteMode: "numbered",
    now: 0,
  });
  return {
    ...plan,
    bridge: {
      code: "demo", expires: Infinity,
      rooms: players.map(({ room, id }) => ({ id: room, voters: [id] })),
    },
  };
}

type Player = typeof players[number];
export type DemoAction =
  | { type: "restart" }
  | { type: "vote"; player: Player; choice: number; now: number }
  | { type: "reply"; player: Player; answer: RSVP; now: number };

export function demoReducer(plan: Plan, action: DemoAction): Plan {
  if (action.type === "restart") return startDemo();
  const { player, now } = action;
  if (action.type === "reply") {
    const result = respond(plan, player.room, player.id, action.answer, now);
    return typeof result === "string" ? plan : result;
  }
  if (!isCollecting(plan)) return plan;
  const voted = recordVote(plan, player.id, [action.choice], now);
  const winner = decideLock(voted);
  if (winner === null) return voted;

  // Resolve the next Friday in the visitor's time zone only after both votes.
  const friday = new Date(now);
  friday.setDate(friday.getDate() + ((5 - friday.getDay() + 7) % 7 || 7));
  const options = voted.options.map((option, index) => {
    friday.setHours(18 + index, 0, 0, 0);
    return { ...option, startISO: friday.toISOString() };
  });
  return lock({ ...voted, options }, winner, now);
}
