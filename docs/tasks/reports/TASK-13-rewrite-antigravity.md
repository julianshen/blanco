# TASK-13 Rewrite Report (Antigravity)

## Summary

Redesigned local undo/redo in `packages/local/src/` per "Review ruling 3: redesign" in `docs/tasks/TASK-13-local-undo.md`: replaced the selective write-key scanner and multi-transaction group splitting with a linear, atomic stack, while keeping TASK-18 `TabOwnership` intact and `store.ts` untouched.

## Changes

- **`packages/local/src/undo.ts`**:
  - Removed all write-key / prefix-conflict / descendant-scanning / per-member splitting machinery.
  - `findUndoTarget(journal, actorId)`: returns the newest live (not undone) ordinary record of the board within `MAX_UNDO_WINDOW = 200` if its actor matches `actorId`, otherwise `null`.
  - `findRedoTarget(journal, actorId)`: returns the top of the redo stack for `actorId`; any ordinary commit empties the stack.
  - `planHistoryOp(op, journal, actorId)`: produces a single `HistoryPlan` for either a single transaction or a whole `undoGroup` (newest-first for undo, `undoRecord.undo` for redo), preserving `exemptTombstoneIds` (`RV13-04`).
  - `skipAllOps(ops, reason, fallbackId)`: maps operations to `{ id, field, reason }` when `runTransaction` rejects (R-19).
- **`packages/local/src/adapter.ts`**:
  - Simplified `submit()` to execute each `history.undo` / `history.redo` as one `runTransaction` call (with `maxOps: Math.max(LIMITS.opsPerTransaction * 2, opsToRun.length)`) and one atomic backend write that journals the history record, stores `JournalRecord.settlement` (`RV13-07`), and sets or clears `undoneBy` on every member (`RV13-03` / `RV13-04`). No derived transaction IDs; no `partial` outcome locally (`applied` or `noop` only).
  - Kept `TabOwnership` (`TASK-18`) intact.
- **`packages/local/src/undo.test.ts`**:
  - Dropped the selective write-key / `partial` tests (`arch p15` partial move, split-placement, edge/props/text write-key probes) unreachable under a linear stack.
  - Added the core seeded model check (`500` random sequences × `25` steps = `12,500` random `do` / `undo` / `redo` / `reopen` operations against reference `canonicalJson` snapshots: `480` sequences on memory backend and `20` on IndexedDB, explicitly verifying `reopen` between `undo` and `redo`; completed in `607ms`).
  - Retained and adapted the still-relevant probes: `200`-record ordinary window, actor ownership, rollback target/listener restoration, repeated `undo -> redo -> undo` cycles (`RV13-12`), repeated creation `undo -> redo` cycles (`RV13-04`), `150`-op `undoGroup` and `200`-op single inverse (`R-24`), R-19 WIP limit `noop`, and IndexedDB reopen settlement/affected retry (`RV13-07`, `RV13-11`).

## Scoped Done-Check

- `npx vitest run packages/local/src`: 4 files passed, 61 tests passed (`local.test.ts`: 25, `ownership.test.ts`: 3, `idb-backend.test.ts`: 21, `undo.test.ts`: 12)
- `npm run typecheck -w @blanco/local`: passed
- `npx eslint packages/local/src --max-warnings 0`: passed
- `npx prettier --check packages/local/src`: passed
