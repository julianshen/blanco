# TASK-13 Ruling 4 Fixes & TASK-18 Verification Report

## Verdict

**pass** — `RV13-16`, `RV13-17`, and `RV13-18` are resolved, the independent model check kills all tested `undo.ts` mutants on its own, all 64 unit/integration tests in `packages/local` pass, and all 3 Playwright e2e tests in `@blanco/demo` (including Web Locks reload/two-tab ownership) pass.

## Done-check output

- `npx vitest run packages/local`: Exit 0 — `Test Files  4 passed (4)`, `Tests  64 passed (64)` (`2.37s`; `local.test.ts`: 25, `ownership.test.ts`: 3, `idb-backend.test.ts`: 21, `undo.test.ts`: 15).
- `npm run typecheck -w @blanco/local`: Exit 0 (`tsc --noEmit -p tsconfig.json`).
- `npx eslint packages/local --max-warnings 0`: Exit 0.
- `npx prettier --check packages/local`: Exit 0 (`All matched files use Prettier code style!`).
- `npm run e2e -w @blanco/demo` (run with Vite port binding permission): Exit 0 — `3 passed (4.9s)`.

## Invariant coverage

| Invariant (Ruling 4 / `TASK-13-18-verify-codex.md` / TASK-18)                                                      | Test / evidence                                                                                                             | Can it fail?                                                     |
| ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| RV13-16: completed redo by another actor does not hide a legal redo; any ordinary commit clears redo               | `RV13-16: completed Bob redo does not hide Alice redo after reopen` (`packages/local/src/undo.test.ts:509-536`)             | Yes (killed by `U8`)                                             |
| RV13-17: undo group is one entry only while contiguous and by one actor; intervening record splits group           | `RV13-17: an intervening %s record splits a reused group` (`packages/local/src/undo.test.ts:538-573`)                       | Yes (killed by `U9`)                                             |
| RV13-18: independent oracle model check (500 × 40 steps, never derives expected state/targets from implementation) | `RV13-18: independent core model check of 500 actor/group/reopen sequences` (`packages/local/src/undo.test.ts:575-769`)     | Yes (kills `U1`, `U2`, `U3`, `U5`, `U6`, `U7`, `U8`, `U9` alone) |
| TASK-18: reload stays writable via Web Locks; second tab stays read-only until first closes                        | `npm run e2e -w @blanco/demo` (`apps/demo/e2e/stage.test.ts`, 3 passed) + `packages/local/src/ownership.test.ts` (3 passed) | Yes                                                              |

## Mutants

Mutated temporary copies of `packages/local/src/undo.ts` in `/tmp/undo-verify` and ran **only** `-t "RV13-18"` (the independent model check):

| Mutant | Change in `undo.ts`                                                                          | Result     |
| ------ | -------------------------------------------------------------------------------------------- | ---------- |
| U1     | `planHistoryOp` undo plan returns `ops: []`                                                  | **Killed** |
| U2     | `planHistoryOp` redo plan returns `ops: []`                                                  | **Killed** |
| U3     | Reduce `MAX_UNDO_WINDOW` from `200` to `1`                                                   | **Killed** |
| U5     | Disable `target.undoGroup !== undefined` expansion                                           | **Killed** |
| U6     | `planHistoryOp` redo returns `clearUndoneTxnIds: []`                                         | **Killed** |
| U7     | `findUndoTarget` drops `record.actorId === actorId` check                                    | **Killed** |
| U8     | `findRedoTarget` stops (`return null`) on `record.actorId !== actorId` (RV13-16)             | **Killed** |
| U9     | `planHistoryOp` group loop uses `continue` instead of `break` across actors/groups (RV13-17) | **Killed** |

## Defects

None.

## Rule violations

None observed:

- `packages/local/src/store.ts` unchanged; `undo.ts` and `undo.test.ts` changes match Ruling 4.
- `RV13-18` constructs expected scenes directly from `references.alice.snapshots[cursor]` and `references.bob.snapshots[cursor]` without reading `session.snapshot()`, `undoTarget`, or `redoTarget` to compute expected values or gate transitions.
- Temporary mutation copy was kept in `/tmp/undo-verify` outside the repo and removed after running.

## Not checked

- Root-level repo checks (`npm run format`, `npm run check`) per `VERIFY.md`.
