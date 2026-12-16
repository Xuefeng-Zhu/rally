# Prompt Wizard preflight

Completed before source generation. The original request is the acceptance authority; the enhancement only adds clarity and cannot remove source requirements.

Model: claude-sonnet-4-6

## Original request (verbatim)

Build "Rally Plan Board": a companion dashboard for Rally, an iMessage group-chat butler that collects votes, nudges people who haven't replied, locks the plan, and knows when to stay quiet. Single-page React app (App.jsx + App.css), with no backend and no login. Label it "SIMULATED" in the header. Use a dark navy theme (#0f1623 background, #1a2235 cards) with an indigo accent (#6366f1). Every tap target must be at least 24px.

State: use a useReducer store persisted to localStorage key "rally_plan_board", with an undo stack of the last 20 actions. Seed data: plan "Friday dinner"; options "Taishoken 7pm" (votes: Maya Chen, Leo Park), "Nopa 7:30pm" (Ava Liu), "Tacos 8pm" (none); members Maya Chen, Leo Park, Ava Liu, Sam Okafor, Riley Kim, and Dev Shah (opted out); plus 3 seeded activity-log events.

Phases: Draft → Voting → Locked, with Unlock going back to Voting and keeping all votes.
- Draft: add, edit, and remove options. Edit and Remove are SIBLING buttons, never nested inside the option's vote button. Removing an option that has votes opens a confirm modal "Remove option?" with the text "Votes for this option will be returned to Not replied." Those voters go back to Not replied. The empty state reads "No options yet. Add two or more places to start a vote." The "Start voting →" button needs at least 2 options.
- Voting: each option card is a real <button> labelled "Vote for <option>" and shows its count, an animated percentage bar, and voter initials. Selecting any member (including one who already voted) and then tapping an option casts or changes that member's vote. A change logs "<name> changed their vote to <option>."
- Quorum panel: "X of N people voted". N counts members who are not opted out. Quorum is 60%. When there are 0 votes, show 0% and never divide by zero.
- Nudge: per-member Nudge button with a per-member 60-minute cooldown, shown as a live MM:SS countdown ("Wait 59:58"). The cap is 6 nudges a day ("Nudges today 1 / 6"). A simulated send failure ("Send failed. We couldn't reach <name>. Retry") keeps state.
- Opt out / Rejoin per member. Opting out removes that member's vote.
- TIE: when quorum is reached and the top options are tied, show "It's a tie. Choose the option to keep leading:" with a button for each tied option. Store the choice in state as tieBreakWinnerId, which persists across reload. The leader is computed as tieBreakWinnerId if it is still among the tied leaders, otherwise the single top option. "Lock plan →" is enabled exactly when quorum is met AND a single leader exists (a tie with tieBreakWinnerId set counts). Any vote change that alters the tie clears tieBreakWinnerId. After a reload during an unresolved tie, the picker must still render.
- Locked: chip "✓ Locked", "<option> is the plan", and an "Add to calendar ↗" button that downloads a valid .ics file (next Friday at the option's time, America/Los_Angeles).
- Activity log for every action. Buttons for "Undo last action" and "Reset demo".
Write a pure reducer and include offline tests for: casting a vote, changing a vote, the tie-break enabling lock, the tie surviving reload (via serialize/deserialize), and opt-out reducing N.

## Additive Wizard enhancement

Key Requirements:
Preserve every explicit requirement and acceptance check in the source prompt. Build the complete application from scratch as App.jsx and App.css. No backend, no login, no routing library required.
Visual Thesis:
A live mission-control panel. The layout is a tall single column on mobile and a two-column ops layout on desktop (plan left, members-and-log right). Typography is hierarchical: a large phase label acts as a status beacon at the top of the plan column. Option buttons feel like selectable instrument rows — full-width, left-aligned label, right-aligned vote count, animated percentage bar beneath. No decorative cards wrapping every paragraph. Sections are separated by subtle dividers and spacing, not nested box shadows.
Goal:
Build Rally Plan Board exactly as specified, applying the mission-control visual language above.
Execute these tasks exactly:
1. Define CSS custom properties: --bg #0f1623, --card #1a2235, --accent #6366f1, --accent-hover #4f46e5, --text #e2e8f0, --muted #64748b, --danger #ef4444. Apply --bg to body, --card to all panel surfaces.
2. Enforce min 24px tap targets on every interactive element via CSS: button, [role="button"] { min-height: 24px; min-width: 24px; }.
3. Implement useReducer with localStorage persistence to key "rally_plan_board" and a 20-action undo stack. Seed data as specified on first load.
4. Build Phase component with Draft, Voting, and Locked states and all sub-features: option CRUD with confirm modal, vote casting and changing, quorum panel (no divide-by-zero), per-member nudge with 60-minute MM:SS live countdown and 6-per-day cap, simulated send failure with retry, opt-out and rejoin, tie-break picker with tieBreakWinnerId persisted, Lock/Unlock controls, .ics download for next Friday at option time in America/Los_Angeles.
5. Render activity log with Undo and Reset Demo buttons below the plan column.
6. Add a SIMULATED chip in the header next to the app title.
7. Co-locate five pure-function reducer tests (cast vote, change vote, tie-break enables lock, tie survives serialize/deserialize, opt-out reduces N) using console.assert or a minimal inline test runner that logs PASS/FAIL to the console on mount in development.

## Planned changes

1. **medium** Preserve every explicit functional requirement verbatim (reducer, phases, quorum, nudge cooldown, tie-break, .ics download, undo, seed data, tests) — these are non-negotiable acceptance criteria.
2. **medium** Establish a clear visual thesis: a dense mission-control layout with typographic hierarchy, not cards-for-everything — the phase banner, quorum meter, and option buttons should feel like a live ops panel, not a bento grid.
3. **medium** Specify component decomposition and CSS patterns (CSS custom properties from the brief, min tap target 24px enforced via min-height/min-width utilities, animated bar via CSS transition on width).
4. **medium** Confirm test scaffold requirement: inline or co-located pure-function tests covering the five named scenarios.