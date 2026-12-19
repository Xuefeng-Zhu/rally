"use client";

import { useReducer } from "react";
import { buildIcs } from "@/lib/ics";
import { tally, type RSVP } from "@/lib/plan";
import { headcount, rsvpLabel } from "@/lib/rsvp";
import { demoReducer, players, startDemo } from "@/lib/simulation";
import styles from "./PlanSimulator.module.css";

function downloadDemo(start: Date) {
  const event = buildIcs({
    uid: `demo-dinner-${start.getTime()}`,
    title: "Friday dinner (Rally demo)",
    start,
    description: "Sample event from the Rally browser demo.",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([event], { type: "text/calendar;charset=utf-8" }));
  link.download = "rally-demo-dinner.ics";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

const replies: RSVP[] = ["in", { guests: 1 }, { guests: 2 }, "out"];

export function PlanSimulator({ bridge }: { bridge: boolean }) {
  const [plan, dispatch] = useReducer(demoReducer, undefined, startDemo);
  const counts = tally(plan);
  const votes = Object.keys(plan.votes).length;
  const start = plan.eventStartISO ? new Date(plan.eventStartISO) : null;
  const { attending, confirmed, guests, declined, pending } = headcount(plan);
  const date = start?.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const time = plan.lockedOption !== undefined && plan.options[plan.lockedOption].label;
  const waiting = players.find(person => !plan.votes[person.id]);
  const instruction = !start
    ? votes ? `Vote as ${waiting === players[0] ? "yourself" : "Sam"} to lock the time.` : "Pick a time in each chat."
    : pending ? "RSVP in each chat. IN +1 means two seats." : "Both replied. Change any RSVP to update the total.";

  return (
    <div className={styles.demo}>
      <p>Play both sides in your browser. No phone needed. No messages sent.</p>
      <button className={styles.reset} onClick={() => dispatch({ type: "restart" })}>
        <span aria-hidden="true">↺</span> Start over
      </button>
      <div className={styles.board}>
        <div className={styles.summary} role="status" aria-atomic="true">
          <div>
            <div className={styles.step}>{!start ? "01 / Vote" : pending ? "02 / RSVP" : "03 / Headcount"}</div>
            <strong>{!start ? instruction : <>{date} · {time}</>}</strong>
            <p>{!start ? "Ties go to the earlier time." : instruction}</p>
          </div>
          <div className={styles.totals}>
            {!start ? <>
              <strong>{votes} of 2 voted</strong>
              <p>{plan.options.map((o, i) => `${o.label} (${counts[i]})`).join("  ·  ")}</p>
            </> : <>
              <strong>{attending ? `Party of ${attending}` : pending ? "0 attending" : "Everyone declined"}</strong>
              <p>{confirmed} confirmed + {guests} guest{guests === 1 ? "" : "s"} · {declined} declined · {pending} pending</p>
            </>}
          </div>
        </div>
        <div className={styles.chats}>
          {players.map((player, index) => {
            const channel = index === 0 ? "iMessage" : bridge ? "WhatsApp" : "Group chat";
            const choice = plan.votes[player.id]?.[0];
            const answer = plan.rsvps?.[player.id];
            const extra = typeof answer === "object" ? answer.guests : 0;
            const reply = (value: RSVP) => dispatch({ type: "reply", player, answer: value, now: Date.now() });
            const seats = answer === "out" ? 0 : 1 + extra;
            return (
              <div key={player.id} className={styles.chat} role="group" aria-label={player.name + " on " + channel}>
                <div className={styles.header}>
                  <span className={styles.avatar} aria-hidden="true">{player.name[0]}</span>
                  <b>{player.name}</b>
                  <span className={styles.channel}>{channel}</span>
                </div>
                <div className={styles.bubbles}>
                  <p className={styles.prompt}>{start ? <>Dinner at {time}. Coming?</> : "Friday dinner at 6 or 7?"}</p>
                  {answer ? <p className={styles.sent}>{rsvpLabel(answer, "en")} · {seats} seat{seats === 1 ? "" : "s"}</p>
                    : !start && choice !== undefined ? <p className={styles.sent}>{plan.options[choice].label}</p> : null}
                </div>
                {!start ? (
                  <div className={styles.actions}>
                    {plan.options.map((option, i) => (
                      <button key={i} aria-pressed={choice === i} onClick={() => dispatch({ type: "vote", player, choice: i, now: Date.now() })}>
                        {option.label}
                      </button>
                    ))}
                  </div>
                ) : <>
                  <div className={styles.actions}>
                    {replies.map(value => {
                      const label = rsvpLabel(value, "en");
                      return <button key={label} aria-pressed={!!answer && label === rsvpLabel(answer, "en")} onClick={() => reply(value)}>{label}</button>;
                    })}
                  </div>
                  <div className={styles.guests}>
                    <span>Extra guests</span>
                    <button aria-label="Remove guest" disabled={!extra} onClick={() => reply(extra === 1 ? "in" : { guests: extra - 1 })}>−</button>
                    <b>{extra}</b>
                    <button aria-label="Add guest" disabled={extra >= 99} onClick={() => reply({ guests: extra + 1 })}>+</button>
                  </div>
                </>}
              </div>
            );
          })}
        </div>
        <div className={styles.foot}>
          {start ? <>
            <span>{counts[0] === counts[1] ? "Split vote. Earlier time wins." : "Both voted for " + time + "."} Times are local.</span>
            <button onClick={() => downloadDemo(start)}>Download demo calendar (.ics) <span aria-hidden="true">↓</span></button>
          </> : <span>You can change your vote until both people have voted.</span>}
        </div>
      </div>
    </div>
  );
}
