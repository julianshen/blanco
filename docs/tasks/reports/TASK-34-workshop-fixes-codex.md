# TASK-34 U-02 Workshop UI fixes

## Fixes

- **RV34-WORKSHOP-01.** The fixture opens a phone sheet when an idea is tapped. The sheet stages a vote or retraction, displays its effect on remaining points, and submits one domain command only on Submit. Cancel discards the draft. Inline desktop vote buttons are hidden at phone widths.
- **RV34-WORKSHOP-02.** The vote command and both presentations share a status-aware check. A session with shared voting needs online status. The offline local-practice path requires a local session and an explicitly local-practice round.
- **RV34-WORKSHOP-03.** Sticky panel state is keyed by idea ID. Text bindings are released after edits and an unfinished composition cannot write to the next selected idea.
- **RV34-WORKSHOP-04.** The round heading is a focusable control that opens the registered facilitator panel. The shipped-page test exercises budget, eligibility and closure and checks each transaction.
- **RV34-WORKSHOP-05.** The board and idea panel use the same active-round resolver. A closed first round no longer blocks voting in the next open round.
- **RV34-WORKSHOP-06.** A timed round ticks from the local epoch clock by default. The existing `nowMs` prop lets a shared host supply its server-time estimate. The server remains authoritative for accepting a vote.

## Files

- `plugins/workshop/src/index.ts` uses the shared availability guard at the command boundary.
- `plugins/workshop/src/workshop-data.ts` resolves active rounds and votes' availability.
- `plugins/workshop/src/inspector.tsx` scopes idea state, releases bindings and stages phone vote changes.
- `plugins/workshop/src/workshop-surface.tsx` exposes round inspection, a ticking deadline, and status-aware voting.
- `plugins/workshop/src/styles.ts` adapts the theme grid and vote layout for phones.
- `plugins/workshop/src/workshop-ui.test.tsx` explicitly exercises the desktop immediate-vote path.
- `apps/demo/e2e/workshop-page.tsx` supplies phone chrome and deterministic regression fixtures.
- `apps/demo/e2e/workshop.test.ts` adds six fail-first cases.

## Commands

- The initial targeted Chromium run had six failures, one for each requested finding. The same regressions and original desktop case passed after the implementation.
- `npx vitest run plugins/workshop/src` passed 16 tests across three files.
- `npm run typecheck -w @blanco/plugin-workshop` and `npm run typecheck -w @blanco/demo` passed.
- `npx eslint apps/demo plugins/workshop --max-warnings 0` passed.
- `npx prettier --check plugins/workshop apps/demo/e2e/workshop*` passed.
- `npm run e2e -w @blanco/demo -- e2e/workshop.test.ts` passed all seven tests in a temporary copy with a separate localhost port.

## Guesses

- [draft] The first open round in stable scene order is active. When all rounds are closed, the surface displays the first round for review.
- The phone sheet stages one change for the selected idea at a time. Changing the selected idea discards its draft.

## Not verified

Physical phone input, a real shared adapter and synchronized server time. RV34-WORKSHOP-07 through 10 remain outside this fix assignment.
