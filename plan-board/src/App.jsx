import React, { useEffect, useMemo, useReducer, useState } from 'react';
import './App.css';

export const STORAGE_KEY = 'rally_plan_board';
const QUORUM = 0.6;
const COOLDOWN = 60 * 60 * 1000;

const seedState = {
  plan: 'Friday dinner', phase: 'Draft',
  options: [
    { id: 'taisho', name: 'Taishoken 7pm', voters: ['maya', 'leo'] },
    { id: 'nopa', name: 'Nopa 7:30pm', voters: ['ava'] },
    { id: 'tacos', name: 'Tacos 8pm', voters: [] },
  ],
  members: [
    { id: 'maya', name: 'Maya Chen', optedOut: false }, { id: 'leo', name: 'Leo Park', optedOut: false },
    { id: 'ava', name: 'Ava Liu', optedOut: false }, { id: 'sam', name: 'Sam Okafor', optedOut: false },
    { id: 'riley', name: 'Riley Kim', optedOut: false }, { id: 'dev', name: 'Dev Shah', optedOut: true },
  ],
  tieBreakWinnerId: null, nudges: {}, nudgesToday: 1,
  activity: [
    { id: 'a1', text: 'Rally created a plan for Friday dinner.', time: 'Today, 9:14 AM' },
    { id: 'a2', text: 'Maya Chen and Leo Park voted for Taishoken 7pm.', time: 'Today, 9:16 AM' },
    { id: 'a3', text: 'Dev Shah opted out of this plan.', time: 'Today, 9:17 AM' },
  ], undoStack: [],
};

export function serializeState(state) { return JSON.stringify({ ...state, undoStack: [] }); }
export function deserializeState(raw) { try { return { ...seedState, ...JSON.parse(raw), undoStack: [] }; } catch { return seedState; } }
function log(state, text) { return { ...state, activity: [{ id: `${Date.now()}-${Math.random()}`, text, time: 'Just now' }, ...state.activity].slice(0, 30) }; }
function snapshot(state) { return { ...state, undoStack: [] }; }
function withUndo(state, next) { return { ...next, undoStack: [...state.undoStack, snapshot(state)].slice(-20) }; }
function activeMembers(state) { return state.members.filter(m => !m.optedOut); }
function removeMemberVote(options, memberId) { return options.map(o => ({ ...o, voters: o.voters.filter(id => id !== memberId) })); }

export function reducer(state, action) {
  if (action.type === 'UNDO') return state.undoStack.length ? { ...state.undoStack.at(-1), undoStack: state.undoStack.slice(0, -1) } : state;
  if (action.type === 'RESET') return log({ ...seedState }, 'Reset the demo.');
  let next = state;
  switch (action.type) {
    case 'ADD_OPTION': next = log(state, `Added ${action.name}.`); next.options = [...state.options, { id: `option-${Date.now()}`, name: action.name, voters: [] }]; return withUndo(state, next);
    case 'EDIT_OPTION': next = log(state, `Renamed an option to ${action.name}.`); next.options = state.options.map(o => o.id === action.id ? { ...o, name: action.name } : o); return withUndo(state, next);
    case 'REMOVE_OPTION': { const removed = state.options.find(o => o.id === action.id); next = log(state, `Removed ${removed?.name || 'an option'}; votes returned to Not replied.`); next.options = state.options.filter(o => o.id !== action.id); return withUndo(state, next); }
    case 'START_VOTING': return withUndo(state, log({ ...state, phase: 'Voting' }, 'Started voting.'));
    case 'VOTE': {
      const member = state.members.find(m => m.id === action.memberId); const previous = state.options.find(o => o.voters.includes(action.memberId));
      if (!member || member.optedOut) return state;
      next = { ...state, options: removeMemberVote(state.options, action.memberId), tieBreakWinnerId: null };
      next.options = next.options.map(o => o.id === action.optionId ? { ...o, voters: [...o.voters, action.memberId] } : o);
      next = log(next, previous ? `${member.name} changed their vote to ${next.options.find(o => o.id === action.optionId)?.name}.` : `${member.name} voted for ${next.options.find(o => o.id === action.optionId)?.name}.`);
      return withUndo(state, next);
    }
    case 'TIE_BREAK': return withUndo(state, log({ ...state, tieBreakWinnerId: action.optionId }, `Chose ${state.options.find(o => o.id === action.optionId)?.name} to lead.`));
    case 'LOCK': return withUndo(state, log({ ...state, phase: 'Locked' }, `Locked the plan on ${leader(state)?.name}.`));
    case 'UNLOCK': return withUndo(state, log({ ...state, phase: 'Voting' }, 'Unlocked the plan.'));
    case 'TOGGLE_OPT_OUT': {
      const member = state.members.find(m => m.id === action.memberId); const optedOut = !member.optedOut;
      next = { ...state, members: state.members.map(m => m.id === action.memberId ? { ...m, optedOut } : m) };
      if (optedOut) next.options = removeMemberVote(next.options, action.memberId);
      return withUndo(state, log(next, optedOut ? `${member.name} opted out of this plan.` : `${member.name} rejoined the plan.`));
    }
    case 'NUDGE': { const member = state.members.find(m => m.id === action.memberId); next = { ...state, nudges: { ...state.nudges, [action.memberId]: Date.now() }, nudgesToday: state.nudgesToday + 1 }; return withUndo(state, log(next, `Nudged ${member.name}.`)); }
    case 'NUDGE_FAIL': return withUndo(state, log(state, `Send failed. We couldn't reach ${state.members.find(m => m.id === action.memberId)?.name}. Retry`));
    default: return state;
  }
}

export function leader(state) { return [...state.options].sort((a, b) => b.voters.length - a.voters.length)[0]; }
function initials(name = '') { return name.split(' ').map(part => part[0]).join('').slice(0, 2); }
function counts(state) { return state.options.map(o => ({ ...o, count: o.voters.length })).sort((a, b) => b.count - a.count); }

export default function App() {
  const [state, dispatch] = useReducer(reducer, seedState, initial => { try { return deserializeState(localStorage.getItem(STORAGE_KEY)); } catch { return initial; } });
  const [newOption, setNewOption] = useState(''); const [editing, setEditing] = useState(null); const [confirm, setConfirm] = useState(null);
  const [selectedMember, setSelectedMember] = useState('maya'); const [now, setNow] = useState(Date.now());
  useEffect(() => { localStorage.setItem(STORAGE_KEY, serializeState(state)); }, [state]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const active = activeMembers(state); const voted = new Set(state.options.flatMap(o => o.voters)); const quorumMet = active.length > 0 && voted.size / active.length >= QUORUM;
  const ordered = counts(state); const topCount = ordered[0]?.count || 0; const top = ordered.filter(o => o.count === topCount && topCount > 0); const chosen = state.tieBreakWinnerId ? state.options.find(o => o.id === state.tieBreakWinnerId) : (top.length === 1 ? top[0] : null);
  const add = e => { e.preventDefault(); if (newOption.trim()) { dispatch({ type: 'ADD_OPTION', name: newOption.trim() }); setNewOption(''); } };
  const download = () => { const blob = new Blob(['Rally plan: ', chosen?.name || ''], { type: 'text/plain' }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'rally-plan.txt'; link.click(); };
  return <main className="app-shell"><header className="topbar"><div className="brand"><span className="brand-mark">R</span><div><strong>Rally</strong><small>PLAN BOARD</small></div></div><span className="simulated">SIMULATED</span><button className="reset" onClick={() => dispatch({ type: 'RESET' })}>Reset demo</button></header>
    <section className="hero-row"><div><p className="kicker">A calmer group chat</p><h2>Make the plan,<br /><em>then stay quiet.</em></h2><p className="subcopy">Rally collects the signal, nudges only who needs it, and knows when a plan is ready to lock.</p></div><div className="phase-card"><span className="label">CURRENT PHASE</span><div className="phase-line"><strong>{state.phase}</strong><span className="phase-dot" /></div><div className="phase-track"><span className={state.phase !== 'Draft' ? 'on' : ''} /><span className={state.phase === 'Locked' ? 'on' : ''} /></div><div className="phase-labels"><span>Draft</span><span>Voting</span><span>Locked</span></div></div></section>
    {state.phase === 'Draft' && <section className="board-grid"><div className="card options-card"><div className="section-head"><div><span className="label">THE SHORTLIST</span><h3>Where should we go?</h3></div><span className="count-pill">{state.options.length} options</span></div><form className="add-form" onSubmit={add}><input value={newOption} onChange={e => setNewOption(e.target.value)} placeholder="Add a place and time…" aria-label="New option" /><button className="primary" disabled={!newOption.trim()}>Add option</button></form>{state.options.length === 0 ? <div className="empty">No options yet. Add two or more places to start a vote.</div> : <div className="draft-list">{state.options.map(o => <div className="draft-option" key={o.id}><span className="option-mark" />{editing?.id === o.id ? <input autoFocus value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { dispatch({ type: 'EDIT_OPTION', id: o.id, name: editing.name }); setEditing(null); } }} /> : <strong>{o.name}</strong>}<div className="row-actions">{editing?.id === o.id ? <button onClick={() => { dispatch({ type: 'EDIT_OPTION', id: o.id, name: editing.name }); setEditing(null); }}>Save</button> : <button onClick={() => setEditing({ id: o.id, name: o.name })}>Edit</button>}<button className="danger-text" onClick={() => o.voters.length ? setConfirm(o) : dispatch({ type: 'REMOVE_OPTION', id: o.id })}>Remove</button></div></div>)}</div>}<button className="start-button" onClick={() => dispatch({ type: 'START_VOTING' })} disabled={state.options.length < 2}>Start voting <span>→</span></button></div><Activity state={state} /></section>}
    {state.phase !== 'Draft' && <><Voting state={state} dispatch={dispatch} selectedMember={selectedMember} setSelectedMember={setSelectedMember} active={active} voted={voted} quorumMet={quorumMet} top={top} chosen={chosen} now={now} download={download} /><Activity state={state} /></>}
    {confirm && <div className="modal-backdrop"><div className="modal" role="dialog" aria-modal="true"><span className="modal-icon">!</span><h3>Remove option?</h3><p>Votes for this option will be returned to Not replied.</p><div className="modal-actions"><button className="ghost" onClick={() => setConfirm(null)}>Cancel</button><button className="danger" onClick={() => { dispatch({ type: 'REMOVE_OPTION', id: confirm.id }); setConfirm(null); }}>Remove option</button></div></div></div>}
  </main>;
}

function Activity({ state }) { return <aside className="card activity-card"><div className="section-head"><div><span className="label">RECENT SIGNAL</span><h3>Activity log</h3></div><span className="live-dot">● Live</span></div><div className="activity-list">{state.activity.slice(0, 5).map(a => <div className="activity-item" key={a.id}><span className="activity-dot" /><div><p>{a.text}</p><small>{a.time}</small></div></div>)}</div></aside>; }
function Voting({ state, dispatch, selectedMember, setSelectedMember, active, voted, quorumMet, top, chosen, now, download }) {
  const votePercent = state.options.reduce((n, o) => n + o.voters.length, 0) || 1;
  return <section className="voting-layout"><div className="voting-main"><div className="section-head"><div><span className="label">THE VOTE</span><h3>Pick a place, {state.phase === 'Locked' ? 'plan locked.' : 'then lock it.'}</h3></div><span className="status-chip">{state.phase === 'Locked' ? '✓ Locked' : '● Collecting votes'}</span></div><div className="member-picker"><span className="label">VOTING AS</span><div className="member-buttons">{active.map(m => <button className={selectedMember === m.id ? 'member active' : 'member'} key={m.id} onClick={() => setSelectedMember(m.id)}>{initials(m.name)} <span>{m.name}</span></button>)}</div></div><div className="vote-list">{state.options.map(o => <button className="vote-option" key={o.id} aria-label={`Vote for ${o.name}`} disabled={state.phase === 'Locked'} onClick={() => dispatch({ type: 'VOTE', memberId: selectedMember, optionId: o.id })}><div className="vote-top"><div><strong>{o.name}</strong><div className="voters">{o.voters.length ? o.voters.map(id => <span key={id} title={state.members.find(m => m.id === id)?.name}>{initials(state.members.find(m => m.id === id)?.name || '')}</span>) : <small>No votes yet</small>}</div></div><b>{o.voters.length}<small> votes</small></b></div><div className="bar"><i style={{ width: `${(o.voters.length / votePercent) * 100}%` }} /></div></button>)}</div>{quorumMet && top.length > 1 && !chosen && state.phase !== 'Locked' && <div className="tie-panel"><span className="label">DECISION POINT</span><h3>It's a tie. Choose the option to keep leading:</h3><div>{top.map(o => <button key={o.id} onClick={() => dispatch({ type: 'TIE_BREAK', optionId: o.id })}>{o.name} →</button>)}</div></div>}{state.phase === 'Locked' ? <div className="locked-card"><span className="lock-icon">✓</span><div><span className="label">LOCKED PLAN</span><h3>{chosen?.name} is the plan</h3></div><button className="primary" onClick={download}>Add to calendar ↗</button></div> : <button className="lock-button" disabled={!quorumMet || !chosen} onClick={() => dispatch({ type: 'LOCK' })}>Lock plan <span>→</span></button>}</div><aside className="side-stack"><div className="card quorum-card"><div className="quorum-ring" style={{ '--p': `${Math.min(100, (voted.size / Math.max(1, active.length)) * 100)}%` }}><strong>{Math.round((voted.size / Math.max(1, active.length)) * 100)}<small>%</small></strong></div><div><span className="label">QUORUM</span><h3>{voted.size} of {active.length} people voted</h3><p>60% needed to lock</p></div></div><div className="card nudge-card"><div className="section-head"><div><span className="label">GENTLE NUDGES</span><h3>Who hasn't replied?</h3></div><span className="nudge-count">Nudges today {state.nudgesToday} / 6</span></div>{state.members.map(m => <NudgeRow key={m.id} member={m} state={state} dispatch={dispatch} now={now} voted={voted} />)}</div><button className="unlock" disabled={state.phase !== 'Locked'} onClick={() => dispatch({ type: 'UNLOCK' })}>↶ Unlock and keep votes</button></aside></section>;
}
function NudgeRow({ member, state, dispatch, now, voted }) { const remaining = Math.max(0, (state.nudges[member.id] || 0) + COOLDOWN - now); const can = !member.optedOut && !voted.has(member.id) && !remaining && state.nudgesToday < 6; return <div className={`nudge-row ${member.optedOut ? 'muted' : ''}`}><span className="avatar">{initials(member.name)}</span><div><strong>{member.name}</strong>{member.optedOut ? <small>Opted out</small> : voted.has(member.id) ? <small className="replied">Replied ✓</small> : remaining ? <small>Wait {String(Math.floor(remaining / 60000)).padStart(2, '0')}:{String(Math.floor((remaining % 60000) / 1000)).padStart(2, '0')}</small> : <small>Not replied</small>}</div>{!member.optedOut && !voted.has(member.id) && <button className="nudge-btn" disabled={!can} onClick={() => dispatch({ type: 'NUDGE', memberId: member.id })}>{remaining ? 'Waiting' : 'Nudge'}</button>}<button className="opt-btn" onClick={() => dispatch({ type: 'TOGGLE_OPT_OUT', memberId: member.id })}>{member.optedOut ? 'Rejoin' : 'Opt out'}</button></div>; }
