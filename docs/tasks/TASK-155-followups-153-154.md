# TASK-155: Follow-ups from PRs #25 and #27

This task clears the follow-ups the reviewers left on PR #25 (TASK-153) and PR #27 (TASK-154). See the "Follow-ups" sections of those PRs. The owner accepted the coordinator's suggested fixes below.

- **Base:** `main` at `56fc176`. **Branch:** `task/155`. **Report:** `docs/tasks/reports/TASK-155-codex.md`.
- **Agent:** Codex.
- **Order:** do the items in order, one commit per item with its tests. If your quota is about to run out, stop at a commit boundary and reply `PARTIAL`.

Read first: `CLAUDE.md` (hard rules 3, 4 and 8, and the contracts-draft rule), and `docs/tasks/reports/TASK-153-codex.md` and `TASK-154-codex.md`.

## Scope fence

Only the items below. Keep every existing test's assertions and inputs, and add new cases rather than changing gestures. A declaration change and its `contracts-draft` schema change go in the same commit.

## Items

1. **Export problems are reported on export, not on preview (#25).** `ExportDialog` (`packages/react/src/export-dialog.tsx`, around lines 294–374) calls `onProblem` from its preview effect. It therefore fires every time the preview rebuilds after a failure. Report a problem to `onProblem` only when the user starts an export, download or copy. The dialog keeps showing the preview failure inline as it does today. Unit test: rebuilding a failed preview, for example after an option change, calls `onProblem` zero times, and pressing Export calls it once with the code.
2. **Draft tags on new public API (#25).**
   - Tag `useOnProblem` `[draft]` in its doc comment.
   - Take the `mode?: "temporary"` parameter off the public `Editor.setViewport`. Fit's single notification should go through an internal path, so a host cannot leave listeners stale.
   - Keep the unit test that Fit notifies viewport listeners once, and keep `contracts-draft` in step.
3. **Selection menu reset before paint (#25).** In `selection-bar.tsx`, reset `actionMenu` in a `useLayoutEffect` rather than a `useEffect`, so the old menu state never paints for a frame on a new selection. The existing reset test must still pass.
4. **IndexedDB commit guard (#27).** In `packages/local/src/idb-backend.ts`, call `tx.commit?.()`. `IDBTransaction.commit` is missing in older Safari, and there the plain call would throw and fail every preference write. Add a unit case with `commit` removed from the transaction: the write must still succeed through auto-commit.
5. **Commit other writes early (#27).** Apply the same early commit to the other IndexedDB write paths in the local backend: board transactions (`applyTransaction`), leases, and any other `readwrite` `runTx`. Do this once the last request is queued, so a navigation cannot drop them silently. Success must still be reported only on `complete` (hard rule 8). Unit test per path, in the style of the TASK-154 abort test. If a path queues requests after an `await`, commit only after its last request and explain the ordering in the report.
6. **A test hook instead of Konva internals (#27).** `motion-presence-task133a.test.ts` reads `window.Konva.stages[0].getLayers()[0]`. Add a `__blancoTest` hook in the demo that returns the painted camera offset, and use it. All assertions stay.
7. **Link icon against resize handles (#25).** Nothing checked whether the 24 px desktop or 44 px phone hit area of the outside link icon overlaps the top-right resize handle of a selected linked object.
   - Add a browser test with a selected linked rectangle and sticky, on desktop and phone, at 100% and 25% zoom. It checks that the icon's hit rectangle and the handle's hit rectangle do not overlap, and that a drag from the handle resizes.
   - If they overlap, move the icon outward until they don't, using a theme token `[draft]`. Say which case you found.
   - Take before and after screenshots at 1440 × 900 and 390 × 844.

## Tests and gates

- Items 1, 4, 5 and 7 need tests that fail without their change; say so per test. Items 2, 3 and 6 keep their current tests passing.
- Mutations for items 1, 5 and 7: revert each alone and name the failing test.
- Run `npm run check` and all three browser suites on friday with their configured workers and no retries (worktree `~/prj/t155a`, and delete only that). Record the tested SHA at the top of each log.

## Rules

- Colours and sizes come only from `@blanco/theme`. No module-level mutable state, and every listener returns a cleanup.
- Commit on `task/155` only. Never push.

Reply `DONE task/155 <sha>`, or `PARTIAL task/155 <sha>` with the items left.
