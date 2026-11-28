# TASK-13 Report (Antigravity)

## Summary

Implemented personal undo and redo in `@blanco/local` (`packages/local/src/`), exposing `history` capability alongside `export` and `session.history` (`HistoryPort`).

## Changes

- **`packages/local/src/undo.ts`**:
  - Implemented `opWriteKeys` and `recordWriteKeys` covering node existence, `pose`, whole placement (`parentId` + `order`, plus `pose` when `node.place` carries one), lock, asset references, `props` path prefix matching (`keysConflict`), text keys, and edge existence/body.
  - Implemented `findUndoTarget` (newest ordinary transaction of the actor not undone, bounded by `MAX_UNDO_WINDOW = 200`) and `findRedoTarget` (most recently undone transaction of the actor while no ordinary transaction of that actor committed since).
  - Implemented `planHistoryOp` for `history.undo` (expanding `undoGroup` members newest first, excluding same-group members from blocking each other) and `history.redo` (reapplying the undo record's inverse oldest first), checking eligibility against later non-undone writes and recording `Settlement.skipped` (`{ id, field, reason: "changed since" }`).
- **`packages/local/src/backend.ts`**, **`packages/local/src/memory-backend.ts`**, **`packages/local/src/idb-backend.ts`**:
  - Added optional `markUndone` and `clearUndone` fields to `TransactionWrite` and applied them atomically in the same write as `write.journal` in both `createMemoryBackend` and `createIndexedDbBackend`.
- **`packages/local/src/adapter.ts`**:
  - Declared `capabilities: ["history", "export"]` and exposed `session.history` (`undoTarget`, `redoTarget`, `subscribe`).
  - Wired `submit()` to reject mixed history submits with `VALIDATION` and non-target `history.undo`/`history.redo` with `RULE_VIOLATION`, run eligible inverses through `runTransaction`, convert `runTransaction` rejections into `outcome: "noop"` with every eligible op skipped under the problem's message (R-19), persist `undoGroup`, `reverses`, and `undoneBy`, and notify `history` subscribers when targets change (including on rollback).
- **`packages/local/src/local.test.ts`**:
  - Updated the existing `capabilities` assertion (`["history", "export"]`) and non-target `history.undo` expectation (`RULE_VIOLATION`) in `arch p8: non-target history and unsupported assets fail without declaring assets capability`.
- **`packages/local/src/undo.test.ts`**:
  - Added 8 tests covering `canonicalJson` round-trip on undo/redo, `arch p15` partial/noop skipped fields, `R-19` hard WIP limit `noop` with rule reason, whole placement restoration, 3-transaction `undoGroup` undo/redo, redo-target clearing on ordinary commit, IndexedDB reopen persistence, and `RULE_VIOLATION`/`VALIDATION` rejections.

## Scoped Done-Check

- `npx vitest run packages/local/src`: 3 files passed, 54 tests passed (`local.test.ts`: 25, `undo.test.ts`: 8, `idb-backend.test.ts`: 21)
- `npm run typecheck -w @blanco/local`: passed
- `npx eslint packages/local/src --max-warnings 0`: passed
- `npx prettier --check packages/local/src`: passed

## Fixes

Addressed `RV13-01` through `RV13-07` from `docs/tasks/reports/TASK-13-verify-codex.md` per "Review ruling (after verification)" in `docs/tasks/TASK-13-local-undo.md`:

- **RV13-01 (`packages/local/src/undo.ts`):** Represented `edge-body` writes distinctly so `edge.put`/`edge.remove` conflict symmetrically with any later write targeting that edge (`exists`, `edge-body`, `props`, `text`).
  - Regression test: `RV13-01: edge.put body and edge field.set conflict symmetrically` in `packages/local/src/undo.test.ts`.
- **RV13-02 (`packages/local/src/undo.ts`):** Added `node-remove` and `node-child-ref` write keys and `collectProtectedDescendants` so undoing a `node.add` is blocked if any later active record wrote any key of the node or its descendants, added/moved a child into it, or bound an edge to it or a descendant.
  - Regression test: `RV13-02: undoing node.add is blocked when another actor later edits, adds a child, or binds an edge` in `packages/local/src/undo.test.ts`.
- **RV13-03 (`packages/local/src/undo.ts`):** Updated `isBlockingLaterRecord` to treat only later active ordinary records (`reverses === undefined && undoneBy === undefined`) as blocking, preserving multi-step undo/redo stacks (`undo T2`, `undo T1`, `redo T1`, `redo T2`) while still clearing redo on a new ordinary transaction.
  - Regression test: `RV13-03: two-step undo/redo stack (T1, T2, undo T2, undo T1, redo T1, redo T2) restores x = 2` in `packages/local/src/undo.test.ts`.
- **RV13-04 (`packages/local/src/undo.ts`, `packages/local/src/adapter.ts`):** Computed `exemptTombstoneIds` from the undone record's removed IDs and passed `isTombstoned: (id) => removed.has(id) && !exemptTombstoneIds.has(id)` into `runTransaction`, while removing restored IDs from `removed` upon redo.
  - Regression test: `RV13-04: redo of a node creation succeeds without being blocked by its own undo tombstone` in `packages/local/src/undo.test.ts`.
- **RV13-05 (`packages/local/src/undo.ts`):** Replaced colon-joined text key strings with structured `{ kind: "text", target, id, textKey }` tuples using `textKey(op.at)` from `@blanco/model`.
  - Regression test: `RV13-05: legal colon-bearing partId/nodeId text addresses do not collide` in `packages/local/src/undo.test.ts`.
- **RV13-06 (`packages/local/src/undo.ts`, `packages/local/src/adapter.ts`):** Changed `planHistoryOp` to emit one `HistoryStep` per group member (newest first for undo, oldest first for redo) and updated `adapter.ts` `submit()` to execute each member as its own chained transaction sharing a new `undoGroup`, with `maxOps: LIMITS.opsPerTransaction * 2` for history inverses.
  - Regression test: `RV13-06: oversized undoGroup (3 txns x 50 props = 150 ops) undoes and redoes cleanly` in `packages/local/src/undo.test.ts`.
- **RV13-07 (`packages/local/src/adapter.ts`):** Persisted `{ outcome, skipped }` in `JournalRecord.settlement` and returned it when reconstructing cached `Receipt` settlements from the journal on reopen.
  - Regression test: `RV13-07: retrying same-ID noop undo after IndexedDB reopen returns identical settlement` in `packages/local/src/undo.test.ts`.

### Scoped done-check (after Fixes)

- `npx vitest run packages/local/src`: 3 files passed, 61 tests passed (`local.test.ts`: 25, `undo.test.ts`: 15, `idb-backend.test.ts`: 21)
- `npm run typecheck -w @blanco/local`: passed
- `npx eslint packages/local/src --max-warnings 0`: passed
- `npx prettier --check packages/local/src`: passed

## Fixes 2

Addressed `RV13-08` through `RV13-11` from the Re-verification section of `docs/tasks/reports/TASK-13-verify-codex.md` per "Review ruling 2 (after re-verification)" in `docs/tasks/TASK-13-local-undo.md`:

- **RV13-08 (`packages/local/src/undo.ts` `isBlockingLaterRecord`):** Updated eligibility checking so active undo records and non-same-stack redo records count as later writes in eligibility checks, preventing a redo from overwriting another actor's newer undo while still preserving same-stack multi-step undo/redo (`RV13-03`) and excluding same-group undo records during grouped redo.
  - Regression test: `RV13-08: redo cannot overwrite another actor's newer undo` in `packages/local/src/undo.test.ts`.
- **RV13-09 (`packages/local/src/undo.ts` `filterEligibleOps`):** Seeded `collectProtectedDescendants` from `hierarchyRecords` starting at `afterSeq` (including the target transaction itself) so descendants created in the target transaction protect their parent from `node.remove`.
  - Regression test: `RV13-09: creation protection covers descendants created in the same target transaction` in `packages/local/src/undo.test.ts`.
- **RV13-10 (`packages/local/src/adapter.ts` `submit`):** Derived grouped member transaction IDs as `<submitted txnId>/<member index>`, checked every derived ID against `seen` before staging (`ID_REUSE` on collision), and registered every derived ID's digest and receipt in `seen` for hard rule 9 deduplication.
  - Regression test: `RV13-10: grouped undo/redo derives <txnId>/<index> ids and deduplicates both public and derived ids` in `packages/local/src/undo.test.ts`.
- **RV13-11 (`packages/local/src/adapter.ts` `makeSession`):** Encoded grouped history `undoGroup` as `hundo:<txnId>` / `hredo:<txnId>` and reconstructed the public grouped receipt (`affected` union across all group members, final `seq`, and `JournalRecord.settlement`) in `seen` on reopen.
  - Regression test: `RV13-11: retried grouped receipt after IndexedDB reopen preserves full affected ids` in `packages/local/src/undo.test.ts`.

### Scoped done-check (after Fixes 2)

- `npx vitest run packages/local/src`: 3 files passed, 65 tests passed (`local.test.ts`: 25, `undo.test.ts`: 19, `idb-backend.test.ts`: 21)
- `npm run typecheck -w @blanco/local`: passed
- `npx eslint packages/local/src --max-warnings 0`: passed
- `npx prettier --check packages/local/src`: passed
