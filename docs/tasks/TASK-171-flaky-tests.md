# TASK-171: Two flaky tests (R5-K)

Polish round 5, follow-up to phase 2. Two tests each turned a CI run red once with no code change, and a rerun passed. Every red run blocks merging. Make both tests reliable without weakening what they check. There is no change in product behaviour unless the investigation for item 2 finds a real bug.

- **Base:** `main` at `f6ace61`. **Branch:** `task/171`. **Report:** `docs/tasks/reports/TASK-171-<agent>.md`.

## What to do

1. **Placement timing** (`packages/react/src/floating-placement.test.ts`, "TASK-139 fix4 (2 & 3): placeClearChip > places a chip among 2,000 objects using bounded spatial queries in under 5 ms"). On PR #48 (CI run 50112014913) it measured 7.17 ms on a shared CI runner. The test already bounds the spatial queries (`querySpy` ≤ 12), which is the deterministic part of the guarantee. Replace the single wall-clock reading with something a busy runner cannot break, for example:
   - keep the query bound as the main check, and add a bound on the number of nodes the placement examines if that is what "bounded" means here;
   - if a timing check stays, warm up first and assert on the median of several runs, with a budget that still fails clearly when the bounded query path is removed.

   Mutation test: replacing the bounded queries with a scan of all 2,000 nodes must still fail the test. Rename the test if "under 5 ms" no longer describes it.

2. **X-14 corner menu** (`apps/demo/e2e/palette-menu-task149.test.ts:461`, "X-14: Menu key opens the selection menu and a corner menu fits the viewport"). On main after #48 (CI run 50183804910, attempt 1) the final `expect.poll` timed out after 5 s: the "Fit board" item was visible, but the menu box was not inside 1440 × 900 within 5 s. Find out why before changing the test:
   - The CI run's `test-results` artifact (if uploaded) and the error context may show the menu position. Use `gh run view 50183804910 --attempt 1` and `gh run download` on friday.
   - Check whether the menu can stay at an unclamped position, for example when the right-click lands while the previous menu is still closing, or when the menu measures itself before its items render. If so, that is a product bug: fix it and say so in the report.
   - If it is timing only, wait for the condition the app defines as "placed" rather than raising the timeout.

   Run the test at least 50 times in a row (`--repeat-each=50`) before and after your change, and report both counts.

## Evidence

Logs for the repeated runs, the mutation result for item 1, and the full gate. Item 2 needs a screenshot only if you change product code.

## Rules

- Do not add `--retries`, `test.fixme`, `test.skip`, or larger global timeouts. Inline lint and type overrides are switched off. The hard rules in `CLAUDE.md` apply.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t171a`, and delete only that. Wait until port 4173 is free before a browser run, and stop your own servers afterwards. Put the tested SHA at the top of each log. If the fixtures-10000 test needs the gitignored board-39 fixture, generate it rather than counting it as a failure.
- Commit on `task/171` only, and never push.

Reply `DONE task/171 <sha>` or `PARTIAL task/171 <sha>`.
