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
