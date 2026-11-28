# TASK-34 U-02 Workshop UI verification

## Verdict

**Fail.** The existing tests and scoped gates pass. The local-practice desktop fixture can vote and retract, move an idea once on release, and close a round. The delivered fixture has no phone voting sheet or way to open its facilitator panel. Independent probes found offline vote submissions, a wrong-idea IME write, a frozen countdown, and an open round that the voting UI cannot reach.

## Done-check output

I checked Workspace sources and ran the gates in a temporary checkout copy. Chromium used a distinct localhost port. All extra probes and mutations stayed in that copy.

| Command                                                                                                                            | Observed output                                   |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `npx vitest run plugins/workshop/src`                                                                                              | `Test Files 3 passed (3)`, `Tests 16 passed (16)` |
| `npm run typecheck -w @blanco/plugin-workshop`                                                                                     | `tsc --noEmit -p tsconfig.json`, exit 0           |
| `npx eslint plugins/workshop apps/demo/e2e/workshop-page.tsx apps/demo/e2e/workshop.test.ts --max-warnings 0`                      | Exit 0                                            |
| `npx prettier --check plugins/workshop apps/demo/e2e/workshop-page.tsx apps/demo/e2e/workshop.test.ts apps/demo/e2e/workshop.html` | `All matched files use Prettier code style!`      |
| `npm run e2e -w @blanco/demo -- e2e/org.test.ts e2e/workshop.test.ts`                                                              | Workshop baseline passed, 9 passed overall        |

## Invariant coverage

“Browser” means the supplied `U-02, hard rules 6 and 12: local practice round voting, remaining points, and theme drag` case. “Panel” means the supplied jsdom case `requires local practice round when sharedVoting is absent, updates remaining points on vote/retract, and ends round`.

| Invariant                                                                 | Test or evidence                                                                                                                                                                                                                                                                                   | Can it fail?                                                                                                                 |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Activation installs rules/shapes/command; presentation installs panels    | Browser runs the real editor and adapter for a workshop vote. Panel renders inspector components directly. Temporary host with an object list opened the registered round inspector.                                                                                                               | Yes for Browser's command and shape use. Missing sheet registration survived the supplied suite.                             |
| Paint via the shared Konva path                                           | No supplied Canvas test. React's view registry is inert, and the fixture explicitly mounts the HTML board.                                                                                                                                                                                         | Removing the sticky view survived.                                                                                           |
| Colour has a textual or shape cue                                         | Browser checks local-practice text, labeled totals, and “Round closed”. The visual drop target has only colour changes.                                                                                                                                                                            | Partial. The supplied assertion measures a data attribute rather than a non-colour cue.                                      |
| Drag previews and commits once on release                                 | Browser checks the preview marker, final theme and sequence. It omits a zero-submission assertion while the pointer is down.                                                                                                                                                                       | Missing preview and extra release transaction both killed. No supplied cancellation test.                                    |
| Non-drag theme alternative                                                | Panel changes the Theme select and inspects the real updated node.                                                                                                                                                                                                                                 | Wrong submitted theme killed. The test covers changing to an existing theme, while No theme hides the idea.                  |
| Writable fields and command-only votes                                    | Theme uses `field.set`; body uses a text binding. Candidate membership uses create/delete. Vote submits exactly one `domain.run` in Browser. The existing rules test rejects raw `votes` writes.                                                                                                   | Yes for the asserted command and theme path. No supplied body-field or candidate change assertion.                           |
| IME composition stays local and targets the correct idea                  | No supplied test. Temporary Chromium probe reproduced a wrong-idea write.                                                                                                                                                                                                                          | The probe fails on actual changed scene text.                                                                                |
| Facilitator selects candidates and budget, then closes the round          | Browser and Panel prove the surface End round action. The delivered page cannot select a round. In a temporary host supplying `Board.ObjectList`, I opened the registered round inspector, set budget to 2, removed Walking time from the candidates, and closed the round with three submissions. | No supplied test of candidate or budget controls. Removing candidate changes survived.                                       |
| Phone shows remaining points and allows vote/retract with explicit submit | No supplied touch test. Panel calls the sticky inspector directly with `surface="sheet"`. The delivered fixture never opens a real sheet. A temporary host opened it and tapping +1 immediately submitted.                                                                                         | The supplied suite allows missing phone registration and immediate submission.                                               |
| Local practice is explicit, shared voting requires a connection           | Panel proves the prompt with no `sharedVoting` and the resulting local vote. Temporary fixture retained the capability while returning offline status.                                                                                                                                             | Removing the practice prompt killed. The offline-status probe recorded a shared vote submission.                             |
| Remaining points and aggregate counts respond to legitimate vote/retract  | Browser checks counts and the vote op. Panel exhausts the budget and retracts one.                                                                                                                                                                                                                 | Wrong remaining-points arithmetic and a retraction that adds a vote both killed.                                             |
| Server-timed deadline, crossed votes, resend and closed round             | The supplied rule-layer acceptance case “with one point left, two votes from two sessions of one actor commit one; resend changes nothing; late after deadline rejected” runs in the 16 tests. The supplied UI fixture has no deadline.                                                            | The UI deadline mutant survived. Local Browser checks disabled voting after close. Real transport and resends were untested. |
| Per-round results and later rounds                                        | No supplied multiple-round UI test. Independent case with the first round closed and a second open found no route to vote in the second.                                                                                                                                                           | The independent probe fails on disabled voting.                                                                              |
| Public aggregate and private ledger                                       | Browser checks displayed total. Temporary shared-mode fixture shows the UI also consumes per-actor counts from scene props.                                                                                                                                                                        | Aggregate text coverage does not test ledger privacy. See RV34-WORKSHOP-10.                                                  |

## Mutants

Each mutant ran independently in the temporary copy and was reverted there before the next run.

| Change                                                     | Outcome                                                                                  |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Add spent points to remaining budget                       | **Killed.** Panel expected the budget to count down.                                     |
| Retract by adding a vote                                   | **Killed.** Panel expected the budget to recover.                                        |
| Suppress the Start local practice round prompt             | **Killed.** Panel could not activate local practice.                                     |
| Theme select always submits null                           | **Killed.** Panel expected the specified theme ID.                                       |
| Stop setting the drop preview                              | **Killed.** Browser never saw its target marker.                                         |
| Restore the previous theme in a second release transaction | **Killed.** Browser failed its sequence assertion.                                       |
| End round writes `closed: false`                           | **Killed.** Browser never reached the disabled closed state.                             |
| Always display “No deadline”                               | **Survived.** Supplied round has no deadline and the UI suite makes no timing assertion. |
| Replace the sticky sheet with an empty component           | **Survived.** Neither supplied UI test opens the registered sheet.                       |
| Remove the sticky view registration                        | **Survived.** No supplied test observes Canvas painting.                                 |
| Make candidate checkboxes ignore changes                   | **Survived.** The Panel test never changes eligibility.                                  |

## Defects

### RV34-WORKSHOP-01 — High — Phone voting is absent from the fixture and submits immediately when mounted

**Reproduction.** Open the delivered `/e2e/workshop.html` in Chromium at 390 × 844 with touch emulation, and tap Offline checklist. No dialog opens because the page mounts only the desktop inspector. In a temporary copy, add `Board.Phone followSelection` and use a one-column layout. The sheet works and shows three remaining points. Tap +1. The submission log already contains a vote command and the balance is two. The sheet lacks a separate submission action.

**Suggested fix.** Mount the phone host and give phone voting an explicit local draft and Submit action for vote and retract. Disable or route surface vote buttons through that flow on phones. Test cancellation and zero submissions before Submit, and check the exact operations and remaining balance after Submit.

### RV34-WORKSHOP-02 — High — Offline shared sessions submit votes

**Reproduction.** Wrap the fixture's session with `capabilities` including `sharedVoting`, `status().kind === "offline"`, and a submission log. Seed the round with `localPractice: false`. Click Vote for Offline checklist. The UI immediately submits `blanco.workshop.vote` for round-1. This probe checked the submitted operation at the UI boundary. It used a local adapter beneath the wrapper.

**Suggested fix.** Require an online status at the shared vote command boundary and use the same status-aware predicate in both surfaces. Keep the explicitly local practice route available on local adapters. Test a capability-preserving transition from online to offline and back.

### RV34-WORKSHOP-03 — High — Switching ideas can commit an IME draft to another idea

**Reproduction.** On the supplied page select Offline checklist, start composition in Idea, and fill `雨天の案`. Select Walking time and dispatch composition end on the still-mounted textarea. Walking time's scene text becomes `雨天の案`. The textarea and composition state survive the selection change while the commit closure switches IDs.

**Suggested fix.** Key the editor by idea ID and text field. Tie the draft and binding lifetime to that key. Add browser coverage for changing ideas and for keeping the same focused input across a same-idea update while composing.

### RV34-WORKSHOP-04 — Medium — Facilitator configuration is unreachable in the delivered desktop flow

**Reproduction.** Open the delivered page and click the round heading “Which idea to test?”. The sidebar does not expose Points per member or Candidates. The HTML board only selects idea cards and provides End round on the header. In the temporary host, adding `Board.ObjectList` and selecting the round made budget, eligibility and closure work.

**Suggested fix.** Add a keyboard-reachable round control that opens the registered facilitator inspector. Cover one budget change, one candidate addition/removal and closing from the panel in a shipped-page browser test.

### RV34-WORKSHOP-05 — Medium — Voting stays tied to the first round after it closes

**Reproduction.** Seed a closed round ordered before an open second round and make Offline checklist a candidate in both. The board and idea inspector still show the first round. The idea inspector's +1 is disabled and neither presentation can route the vote to the open round. Both read `roundsOf(scene)[0]`.

**Suggested fix.** Make the active round explicit and use the same ID for header, results, balance and vote submission. Keep closed-round totals reachable with a separate round choice. Test a closed round followed by a new open round.

### RV34-WORKSHOP-06 — Medium — Countdown uses a fixed clock and never ticks

**Reproduction.** In the temporary page seed a deadline at 2026-11-29T00:00:12Z, twelve seconds after the emulated page clock starts. The header prints `29931840:12`. Advancing the browser clock fifteen seconds leaves the exact same text. `WorkshopBoardSurface` defaults to `nowMs = 1000` and the delivered host passes no live clock.

**Suggested fix.** Subscribe to the host's time source and update the displayed countdown as time advances. A shared round needs a server-time estimate for presentation, with the server remaining authoritative on submission. Cover a timed local/fixture round with an emulated clock and the deadline crossing.

### RV34-WORKSHOP-07 — Medium — Choosing No theme hides a valid idea

**Reproduction.** Choose Offline checklist → Theme → No theme. The scene keeps the idea with `themeId: null`, and the idea disappears from the board. The surface iterates existing themes and renders only their members. With no themes there is no surface for valid unthemed ideas.

**Suggested fix.** Render an unthemed group or list of unassigned ideas that keeps them selectable and eligible for voting. Test a board with no themes and moving an idea to No theme and back.

### RV34-WORKSHOP-08 — Medium — Lost capture leaves the drop preview active and the highlight is colour-only

**Reproduction.** Start dragging Offline checklist onto On the street. After the drop marker appears, release pointer capture from the active idea, move outside the board and release. The marker and coloured target persist with zero submits. The target only changes fill and border colour while dragging. No visible text, line, shape or icon marks it.

**Suggested fix.** Clear the matching gesture on capture loss and clean up on unmount. Add a visible non-colour target cue and expose the destination to assistive technology. Test loss of capture and Escape separately from a successful release.

### RV34-WORKSHOP-09 — Medium — Registered Workshop views never reach Konva

`present` calls `registerView` for all four view types. The shared React registry ignores those registrations and the shared Konva stage paints through its core-only path. The supplied browser test mounts an HTML workshop surface. Removing sticky view registration leaves it green.

**Suggested fix.** Resolve the shared renderer contract and connect the Workshop views to its supported painting path. Test the rendered idea title and vote badge through that path. The HTML surface is usable as an additional view. As a `[draft]` choice it leaves the explicit painting requirement unresolved.

### RV34-WORKSHOP-10 — Shared-mode contract blocker — Public scene votes expose individual choices

**Reproduction.** In the temporary fixture enable `sharedVoting` with online status and keep the real committed Workshop rule pipeline. Vote once. The scene candidate for Offline checklist contains `props.votes: { "demo": 1 }`. The UI reads this map to compute remaining personal points and retraction availability. This was a scene projection test using a local adapter, with no shared server or presence transport involved.

**Suggested fix.** Agree on an aggregate-only public representation and an actor-scoped balance/retraction read model. Keep the ledger private as U-02 specifies. The current dependency on actor-keyed public scene props crosses the UI and committed rule/adapter contract, so a Workshop-only UI fix cannot satisfy it.

## Rule violations

- Hard rule 7 fails on selection change. The Workshop title binding also acquires anchors without releasing its binding by inspection. RV34-WORKSHOP-03 covers the direct data corruption.
- The HTML drop highlight relies on colour, and the existing fixture does not exercise the phone alternative. The registered Konva view requirement remains open.
- The inspected Workshop changes are in its package, its UI source outside `src/rules/`, new fixture files and its report/evidence. No Workshop rule or shared declaration diff is attributable to this assignment. React follows the Kanban peer/dev setup, with the existing Workspace theme dependency for tokens. The surface uses ID keys and component-local state. Pure rules contain no UI, DOM, Node, Yjs or Konva imports.
- The component's literal `minmax(200px, 1fr)` grid minimum bypasses the token-driven size convention. The fixed number of columns also contributes to overflow when squeezed into the fixture's desktop grid at phone widths.
- The supplied single jsdom case has a generic title and groups several requirements. It cannot enforce the separate untested paths above. Test-first chronology is unavailable from the working tree.

## Not checked

Physical phone touch and IME, assistive technology, non-Chromium engines, live multi-client races, anonymous public commit/activity and presence sanitization, restore behavior, and the winning-idea handoff to Kanban. The repository changes for Workshop verification consist of this report only.
