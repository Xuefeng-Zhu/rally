import React, { useEffect, useMemo, useReducer, useState } from "react";
import "./App.css";
export const STORAGE_KEY = "rally_plan_board";
const QUORUM = 0.6;
const COOLDOWN = 60 * 60 * 1000;
const seedState = {
  plan: "Friday dinner",
  phase: "Draft",
  tieBreakWinnerId: null,
  nudges: {},
  nudgesToday: 1,
  undoStack: [],
  options: [
    { id: "taisho", name: "Taishoken 7pm", voters: ["maya", "leo"] },
    { id: "nopa", name: "Nopa 7:30pm", voters: ["ava"] },
    { id: "tacos", name: "Tacos 8pm", voters: [] },
  ],
  members: [
    { id: "maya", name: "Maya Chen", optedOut: false },
    { id: "leo", name: "Leo Park", optedOut: false },
    { id: "ava", name: "Ava Liu", optedOut: false },
    { id: "sam", name: "Sam Okafor", optedOut: false },
    { id: "riley", name: "Riley Kim", optedOut: false },
    { id: "dev", name: "Dev Shah", optedOut: true },
  ],
  activity: [
    {
      id: "a1",
      text: "Rally created a plan for Friday dinner.",
      time: "Today, 9:14 AM",
    },
    {
      id: "a2",
      text: "Maya Chen and Leo Park voted for Taishoken 7pm.",
      time: "Today, 9:16 AM",
    },
    {
      id: "a3",
      text: "Dev Shah opted out of this plan.",
      time: "Today, 9:17 AM",
    },
  ],
};
export function serializeState(state) {
  return JSON.stringify({ ...state, undoStack: [] });
}
export function deserializeState(raw) {
  try {
    return { ...seedState, ...JSON.parse(raw), undoStack: [] };
  } catch {
    return { ...seedState };
  }
}
const snapshot = (s) => ({
  ...s,
  options: s.options.map((o) => ({ ...o, voters: [...o.voters] })),
  members: s.members.map((m) => ({ ...m })),
  activity: [...s.activity],
  nudges: { ...s.nudges },
  undoStack: [],
});
const log = (s, text) => ({
  ...s,
  activity: [
    { id: `${Date.now()}-${Math.random()}`, text, time: "Just now" },
    ...s.activity,
  ].slice(0, 30),
});
const commit = (state, next) => ({
  ...next,
  undoStack: [...state.undoStack, snapshot(state)].slice(-20),
});
const removeVote = (options, memberId) =>
  options.map((o) => ({
    ...o,
    voters: o.voters.filter((v) => v !== memberId),
  }));
export function activeMembers(state) {
  return state.members.filter((m) => !m.optedOut);
}
export function leader(state) {
  const sorted = [...state.options].sort(
    (a, b) => b.voters.length - a.voters.length,
  );
  const max = sorted[0]?.voters.length || 0;
  const tied = sorted.filter((o) => o.voters.length === max && max > 0);
  return tied.length === 1
    ? tied[0]
    : state.tieBreakWinnerId &&
        tied.some((o) => o.id === state.tieBreakWinnerId)
      ? tied.find((o) => o.id === state.tieBreakWinnerId)
      : null;
}
export function reducer(state, action) {
  if (action.type === "UNDO")
    return state.undoStack.length
      ? { ...state.undoStack.at(-1), undoStack: state.undoStack.slice(0, -1) }
      : state;
  if (action.type === "RESET")
    return log(snapshot(seedState), "Reset the demo.");
  let next;
  switch (action.type) {
    case "ADD_OPTION":
      next = {
        ...state,
        options: [
          ...state.options,
          { id: `option-${Date.now()}`, name: action.name, voters: [] },
        ],
      };
      return commit(state, log(next, `Added ${action.name}.`));
    case "EDIT_OPTION":
      next = {
        ...state,
        options: state.options.map((o) =>
          o.id === action.id ? { ...o, name: action.name } : o,
        ),
      };
      return commit(state, log(next, `Renamed an option to ${action.name}.`));
    case "REMOVE_OPTION": {
      const removed = state.options.find((o) => o.id === action.id);
      next = {
        ...state,
        options: state.options.filter((o) => o.id !== action.id),
      };
      return commit(
        state,
        log(
          next,
          `Removed ${removed?.name || "an option"}; votes returned to Not replied.`,
        ),
      );
    }
    case "START_VOTING":
      return commit(
        state,
        log({ ...state, phase: "Voting" }, "Started voting."),
      );
    case "VOTE": {
      const member = state.members.find((m) => m.id === action.memberId);
      const prior = state.options.find((o) =>
        o.voters.includes(action.memberId),
      );
      if (!member || member.optedOut) return state;
      next = {
        ...state,
        options: removeVote(state.options, action.memberId),
        tieBreakWinnerId: null,
      };
      next.options = next.options.map((o) =>
        o.id === action.optionId
          ? { ...o, voters: [...o.voters, action.memberId] }
          : o,
      );
      const option = next.options.find((o) => o.id === action.optionId);
      return commit(
        state,
        log(
          next,
          prior
            ? `${member.name} changed their vote to ${option.name}.`
            : `${member.name} voted for ${option.name}.`,
        ),
      );
    }
    case "TIE_BREAK":
      return commit(
        state,
        log(
          { ...state, tieBreakWinnerId: action.optionId },
          `Chose ${state.options.find((o) => o.id === action.optionId)?.name} to lead.`,
        ),
      );
    case "LOCK":
      return commit(
        state,
        log(
          { ...state, phase: "Locked" },
          `Locked the plan on ${leader(state)?.name}.`,
        ),
      );
    case "SHARE_UPDATE":
      return commit(
        state,
        log(state, "Prepared a group update for the locked plan."),
      );
    case "UNLOCK":
      return commit(
        state,
        log({ ...state, phase: "Voting" }, "Unlocked the plan."),
      );
    case "TOGGLE_OPT_OUT": {
      const member = state.members.find((m) => m.id === action.memberId);
      const optedOut = !member.optedOut;
      next = {
        ...state,
        members: state.members.map((m) =>
          m.id === action.memberId ? { ...m, optedOut } : m,
        ),
      };
      if (optedOut) next.options = removeVote(next.options, action.memberId);
      return commit(
        state,
        log(
          next,
          optedOut
            ? `${member.name} opted out of this plan.`
            : `${member.name} rejoined the plan.`,
        ),
      );
    }
    case "NUDGE": {
      const member = state.members.find((m) => m.id === action.memberId);
      next = {
        ...state,
        nudges: { ...state.nudges, [action.memberId]: Date.now() },
        nudgesToday: state.nudgesToday + 1,
      };
      return commit(state, log(next, `Nudged ${member.name}.`));
    }
    case "NUDGE_FAIL":
      return commit(
        state,
        log(
          state,
          `Send failed. We couldn't reach ${state.members.find((m) => m.id === action.memberId)?.name}. Retry`,
        ),
      );
    default:
      return state;
  }
}
function initials(name = "") {
  return name
    .split(" ")
    .map((x) => x[0])
    .join("")
    .slice(0, 2);
}
function Activity({ state }) {
  return (
    <section
      className="card activity-card"
      aria-label="Activity log"
      role="log"
      aria-live="polite"
    >
      <div className="section-head">
        <div>
          <span className="label">RECENT SIGNAL</span>
          <h3>Activity log</h3>
        </div>
        <span className="live-dot">● LIVE</span>
      </div>
      <div className="activity-list">
        {state.activity.map((item) => (
          <div className="activity-item" key={item.id}>
            <span className="activity-dot" />
            <div>
              <p>{item.text}</p>
              <small>{item.time}</small>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
function NudgeCard({ state, dispatch, now }) {
  return (
    <section className="card nudge-card">
      <div className="section-head">
        <div>
          <span className="label">THE FOLLOW-UP</span>
          <h3>Who needs a nudge?</h3>
        </div>
        <span className="nudge-count">
          Nudges today {state.nudgesToday} / 6
        </span>
      </div>
      {state.members.map((m) => {
        const replied = state.options.some((o) => o.voters.includes(m.id));
        const wait = Math.max(0, (state.nudges[m.id] || 0) + COOLDOWN - now);
        const disabled =
          m.optedOut || replied || wait > 0 || state.nudgesToday >= 6;
        return (
          <div className={`nudge-row ${m.optedOut ? "muted" : ""}`} key={m.id}>
            <span className="avatar">{initials(m.name)}</span>
            <div>
              <strong>{m.name}</strong>
              <small className={replied ? "replied" : ""}>
                {m.optedOut ? "Opted out" : replied ? "Replied" : "Not replied"}
              </small>
            </div>
            {wait > 0 ? (
              <button className="nudge-btn" disabled>
                Wait {String(Math.floor(wait / 60000)).padStart(2, "0")}:
                {String(Math.floor(wait / 1000) % 60).padStart(2, "0")}
              </button>
            ) : (
              <button
                className="nudge-btn"
                disabled={disabled}
                onClick={() => dispatch({ type: "NUDGE", memberId: m.id })}
              >
                Nudge
              </button>
            )}
            <button
              className="opt-btn"
              onClick={() =>
                dispatch({ type: "TOGGLE_OPT_OUT", memberId: m.id })
              }
            >
              {m.optedOut ? "Rejoin" : "Opt out"}
            </button>
          </div>
        );
      })}
    </section>
  );
}
function planUpdate(state, chosen, active, voted) {
  const waiting = active.length - voted.size;
  return `Rally update: ${state.plan} is locked on ${chosen?.name || "the winning option"}. ${voted.size} of ${active.length} people voted; ${waiting} ${waiting === 1 ? "person is" : "people are"} still quiet.`;
}
function Voting({
  state,
  dispatch,
  selectedMember,
  setSelectedMember,
  active,
  voted,
  quorumMet,
  top,
  chosen,
  now,
  download,
  shareUpdate,
  shareLabel,
}) {
  const pct = active.length
    ? Math.round((voted.size / active.length) * 100)
    : 0;
  return (
    <section className="voting-layout">
      <div className="voting-main">
        <div className="section-head card-head">
          <div>
            <span className="label">THE VOTE</span>
            <h3>Where should we go?</h3>
          </div>
          {state.phase === "Locked" ? (
            <span className="status-chip">✓ Locked</span>
          ) : (
            <span className="count-pill">
              {voted.size} of {active.length} voted
            </span>
          )}
        </div>
        {state.phase === "Locked" ? (
          <div className="locked-card">
            <span className="lock-icon">✓</span>
            <div>
              <span className="status-chip">✓ Locked</span>
              <h3>{chosen?.name || "Plan"} is the plan</h3>
            </div>
            <div className="locked-actions">
              <button className="primary" onClick={download}>
                Add to calendar ↗
              </button>
              <button className="share-button" onClick={shareUpdate}>
                {shareLabel}
              </button>
              <span className="share-status" aria-live="polite">
                {shareLabel === "Copied update"
                  ? "Ready to paste into the group chat."
                  : "Share a calm, factual recap."}
              </span>
            </div>
          </div>
        ) : (
          <>
            <div className="member-picker">
              <span className="label">VOTING AS</span>
              <div className="member-buttons">
                {active.map((m) => (
                  <button
                    key={m.id}
                    className={`member ${selectedMember === m.id ? "active" : ""}`}
                    onClick={() => setSelectedMember(m.id)}
                  >
                    {initials(m.name)} {m.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="vote-list">
              {state.options.map((o) => {
                const percent = voted.size
                  ? Math.round((o.voters.length / voted.size) * 100)
                  : 0;
                return (
                  <button
                    className="vote-option"
                    key={o.id}
                    aria-label={`Vote for ${o.name}`}
                    onClick={() =>
                      dispatch({
                        type: "VOTE",
                        memberId: selectedMember,
                        optionId: o.id,
                      })
                    }
                  >
                    <div className="vote-top">
                      <strong>{o.name}</strong>
                      <b>
                        {o.voters.length}
                        <small> votes</small>
                      </b>
                    </div>
                    <div className="bar">
                      <i style={{ width: `${percent}%` }} />
                    </div>
                    <div className="voters">
                      {o.voters.map((id) => (
                        <span key={id}>
                          {initials(
                            state.members.find((m) => m.id === id)?.name,
                          )}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
            {quorumMet && top.length > 1 && (
              <div className="tie-panel">
                <span className="label">TIE</span>
                <h3>It's a tie. Choose the option to keep leading:</h3>
                {top.map((o) => (
                  <button
                    key={o.id}
                    onClick={() =>
                      dispatch({ type: "TIE_BREAK", optionId: o.id })
                    }
                  >
                    {o.name}
                  </button>
                ))}
              </div>
            )}
            <button
              className="lock-button"
              disabled={!quorumMet || !chosen}
              onClick={() => dispatch({ type: "LOCK" })}
            >
              Lock plan <span>→</span>
            </button>
          </>
        )}
      </div>
      <div className="side-stack">
        <div className="card quorum-card">
          <div className="quorum-ring" style={{ "--p": `${pct}%` }}>
            <strong>
              {pct}
              <small>%</small>
            </strong>
          </div>
          <div>
            <span className="label">QUORUM</span>
            <h3>
              {voted.size} of {active.length} people voted
            </h3>
            <p>Quorum is reached at 60%.</p>
          </div>
        </div>
        <NudgeCard state={state} dispatch={dispatch} now={now} />
        {state.phase === "Locked" && (
          <button
            className="unlock"
            onClick={() => dispatch({ type: "UNLOCK" })}
          >
            Unlock and keep voting
          </button>
        )}
      </div>
    </section>
  );
}
function nextFriday() {
  const d = new Date();
  const add = (5 - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + add);
  return d;
}
function calendarTime(optionName = "") {
  const match = optionName.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
  let hours = match ? Number(match[1]) % 12 : 19;
  if (match?.[3].toLowerCase() === "pm") hours += 12;
  return { hours, minutes: match ? Number(match[2] || 0) : 0 };
}
function calendarStamp(date) {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}T${String(date.getHours()).padStart(2, "0")}${String(date.getMinutes()).padStart(2, "0")}00`;
}
function utcStamp(date) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}
export default function App() {
  const [state, dispatch] = useReducer(reducer, seedState, (initial) => {
    try {
      return deserializeState(localStorage.getItem(STORAGE_KEY));
    } catch {
      return initial;
    }
  });
  const [newOption, setNewOption] = useState("");
  const [shareLabel, setShareLabel] = useState("Copy group update");
  const [editing, setEditing] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [selectedMember, setSelectedMember] = useState("maya");
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, serializeState(state));
  }, [state]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const active = activeMembers(state);
  const voted = useMemo(
    () =>
      new Set(
        state.options
          .flatMap((o) => o.voters)
          .filter((id) => active.some((m) => m.id === id)),
      ),
    [state, active],
  );
  const quorumMet = active.length > 0 && voted.size / active.length >= QUORUM;
  const ordered = [...state.options].sort(
    (a, b) => b.voters.length - a.voters.length,
  );
  const topCount = ordered[0]?.voters.length || 0;
  const top = ordered.filter(
    (o) => o.voters.length === topCount && topCount > 0,
  );
  const chosen = leader(state);
  const add = (e) => {
    e.preventDefault();
    if (newOption.trim()) {
      dispatch({ type: "ADD_OPTION", name: newOption.trim() });
      setNewOption("");
    }
  };
  const shareUpdate = async () => {
    const text = planUpdate(state, chosen, active, voted);
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    dispatch({ type: "SHARE_UPDATE" });
    setShareLabel("Copied update");
    setTimeout(() => setShareLabel("Copy group update"), 2600);
  };
  const download = () => {
    const d = nextFriday();
    const { hours, minutes } = calendarTime(chosen?.name);
    d.setHours(hours, minutes, 0, 0);
    const end = new Date(d.getTime() + 2 * 60 * 60000);
    const summary = `${state.plan}: ${chosen?.name || "Plan"}`.replace(
      /[\r\n]/g,
      " ",
    );
    const uid = `${Date.now()}@rally-plan-board`;
    const ics =
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Rally//Plan Board//EN",
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${utcStamp(new Date())}`,
        `DTSTART;TZID=America/Los_Angeles:${calendarStamp(d)}`,
        `DTEND;TZID=America/Los_Angeles:${calendarStamp(end)}`,
        `SUMMARY:${summary}`,
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n") + "\r\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([ics], { type: "text/calendar;charset=utf-8" }),
    );
    a.download = "rally-plan.ics";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">R</span>
          <div>
            <strong>Rally</strong>
            <small>PLAN BOARD</small>
          </div>
        </div>
        <span className="simulated">SIMULATED</span>
        <button
          className="ghost reset"
          onClick={() => dispatch({ type: "RESET" })}
        >
          Reset demo
        </button>
        <button
          className="ghost undo"
          disabled={!state.undoStack.length}
          onClick={() => dispatch({ type: "UNDO" })}
        >
          ↶ Undo last action
        </button>
      </header>
      <main>
        <section className="hero-row">
          <div>
            <p className="kicker">A calmer group chat</p>
            <h2>
              Make the plan,
              <br />
              <em>then stay quiet.</em>
            </h2>
            <p className="subcopy">
              Rally collects the signal, nudges only who needs it, and knows
              when a plan is ready to lock.
            </p>
          </div>
          <div className="phase-card">
            <span className="label">CURRENT PHASE</span>
            <div className="phase-line">
              <strong>{state.phase}</strong>
              <span className="phase-dot" />
            </div>
            <div className="phase-track">
              <span className={state.phase !== "Draft" ? "on" : ""} />
              <span className={state.phase === "Locked" ? "on" : ""} />
            </div>
            <div className="phase-labels">
              <span>Draft</span>
              <span>Voting</span>
              <span>Locked</span>
            </div>
          </div>
        </section>
        {state.phase === "Draft" ? (
          <section className="board-grid">
            <div className="card options-card">
              <div className="section-head">
                <div>
                  <span className="label">THE SHORTLIST</span>
                  <h3>Where should we go?</h3>
                </div>
                <span className="count-pill">
                  {state.options.length} options
                </span>
              </div>
              <form className="add-form" onSubmit={add}>
                <input
                  value={newOption}
                  onChange={(e) => setNewOption(e.target.value)}
                  placeholder="Add a place and time…"
                  aria-label="New option"
                />
                <button className="primary" disabled={!newOption.trim()}>
                  Add option
                </button>
              </form>
              {state.options.length ? (
                <div className="draft-list">
                  {state.options.map((o) => (
                    <div className="draft-option" key={o.id}>
                      <span className="option-mark" />
                      {editing?.id === o.id ? (
                        <input
                          autoFocus
                          value={editing.name}
                          onChange={(e) =>
                            setEditing({ ...editing, name: e.target.value })
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              dispatch({
                                type: "EDIT_OPTION",
                                id: o.id,
                                name: editing.name,
                              });
                              setEditing(null);
                            }
                          }}
                        />
                      ) : (
                        <strong>{o.name}</strong>
                      )}
                      <div className="row-actions">
                        {editing?.id === o.id ? (
                          <button
                            onClick={() => {
                              dispatch({
                                type: "EDIT_OPTION",
                                id: o.id,
                                name: editing.name,
                              });
                              setEditing(null);
                            }}
                          >
                            Save
                          </button>
                        ) : (
                          <button
                            onClick={() =>
                              setEditing({ id: o.id, name: o.name })
                            }
                          >
                            Edit
                          </button>
                        )}
                        <button
                          className="danger-text"
                          onClick={() =>
                            o.voters.length
                              ? setConfirm(o)
                              : dispatch({ type: "REMOVE_OPTION", id: o.id })
                          }
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty">
                  No options yet. Add two or more places to start a vote.
                </div>
              )}
              <button
                className="start-button"
                onClick={() => dispatch({ type: "START_VOTING" })}
                disabled={state.options.length < 2}
              >
                Start voting <span>→</span>
              </button>
            </div>
            <Activity state={state} />
          </section>
        ) : (
          <>
            <Voting
              state={state}
              dispatch={dispatch}
              selectedMember={selectedMember}
              setSelectedMember={setSelectedMember}
              active={active}
              voted={voted}
              quorumMet={quorumMet}
              top={top}
              chosen={chosen}
              now={now}
              download={download}
              shareUpdate={shareUpdate}
              shareLabel={shareLabel}
            />
            <Activity state={state} />
          </>
        )}{" "}
        {confirm && (
          <div className="modal-backdrop">
            <div className="modal" role="dialog" aria-modal="true">
              <span className="modal-icon">!</span>
              <h3>Remove option?</h3>
              <p>Votes for this option will be returned to Not replied.</p>
              <div className="modal-actions">
                <button className="ghost" onClick={() => setConfirm(null)}>
                  Cancel
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    dispatch({ type: "REMOVE_OPTION", id: confirm.id });
                    setConfirm(null);
                  }}
                >
                  Remove option
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </main>
  );
}
