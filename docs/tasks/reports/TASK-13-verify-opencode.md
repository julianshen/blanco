# TASK-13 Verification Report — local personal undo/redo

## Verdict

**Pass.** No blocking defects found in the reviewed TASK-13 behavior. Scoped checks pass, and focused probes matched the key R-19/arch p15 invariants called out for verification.

## Scope

- **Brief**: `docs/tasks/TASK-13-local-undo.md`
- **Rules/spec**: `docs/specs/revisions.md` R-19, R-24; `docs/specs/sync-and-server.md` "Personal undo" / "Text undo and redo"
- **Implementer report**: `docs/tasks/reports/TASK-13-antigravity.md`
- **Code reviewed**: `packages/local/src/undo.ts`, `packages/local/src/adapter.ts`, `packages/local/src/backend.ts`, `packages/local/src/memory-backend.ts`, `packages/local/src/idb-backend.ts`, `packages/local/src/local.test.ts`, `packages/local/src/undo.test.ts`, `packages/session/src/contracts.ts` (HistoryPort/Session.history), `packages/local/src/store.ts` declarations context via backend use
- **Constraints observed**: no implementation changes; no git add/commit/stash/checkout; no root format/check; probes in `/tmp/task13-verify-*` outside repo; no repo symlinks created

## Done-check output (scoped)

| Command                                          | Result                                                                |
| ------------------------------------------------ | --------------------------------------------------------------------- |
| `npx vitest run packages/local`                  | PASS — `3 passed (3)` files, `54 passed (54)` tests. Duration ~616ms. |
| `npm run typecheck -w @blanco/local`             | PASS — `tsc --noEmit -p tsconfig.json`                                |
| `npx eslint packages/local/src --max-warnings 0` | PASS — no output                                                      |
| `npx prettier --check packages/local/src`        | PASS — `All matched files use Prettier code style!`                   |

## Invariant coverage

| Invariant                                                                                                                                                          | Evidence                                                                                                                                                                                                    | Assessment                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Undo target is newest eligible own ordinary txn, not undone, within 200-window; redo target is most recently undone while no ordinary own txn committed since undo | `undo.ts` `MAX_UNDO_WINDOW=200`, `findUndoTarget`, `findRedoTarget`; tests cover redo clear and reopen targets                                                                                              | Covered by code + tests/probes. Window boundary not exhaustively mutated.                                                                       |
| Undo group stands for whole group: undo newest-first, redo oldest-first                                                                                            | `planHistoryOp` groups by `undoGroup`, sorts members desc for undo, uses undo record inverse for redo; `undo.test.ts` 3-txn group case                                                                      | Covered.                                                                                                                                        |
| Last-writer/key eligibility: no later non-undone record wrote any inverse key; ineligible skipped with `changed since`                                             | `opWriteKeys`, `keysConflict`, `isBlockingLaterRecord`, `filterEligibleOps`; probe showed other actor newer prop not overwritten (`noop`)                                                                   | Covered for focused case.                                                                                                                       |
| R-19: domain-rule rejection on undo becomes `noop`, every eligible inverse skipped with rule/problem reason                                                        | adapter catches `runTransaction` rejection for history plans and returns `noop` with `skipAllOps(..., applied.problem.message, boardId)`; probe with WIP limit returned `noop` and reason containing `full` | Covered.                                                                                                                                        |
| Placement restored whole; `parentId`/`order` never split, pose included when carried                                                                               | `opWriteKeys` maps `node.place` to `placement` key and optional `pose` key; probe undo restored parentId/order/pose together                                                                                | Covered for focused case.                                                                                                                       |
| Undo/redo targets survive reopen                                                                                                                                   | `undo.test.ts` IndexedDB reopen case; adapter recomputes targets from journal and marks undone/clears undone atomically in backends                                                                         | Covered.                                                                                                                                        |
| New ordinary transaction after undo clears redo target                                                                                                             | `undo.test.ts` and probe; `findRedoTarget` returns null when newest own record is ordinary non-reverses                                                                                                     | Covered. Same-actor behavior covered; other-actor ordinary txn did not clear redo in probe, matching "ordinary transaction of this actor" rule. |
| History capability/port exposed; non-target history op `RULE_VIOLATION`; mixed history with other ops `VALIDATION`                                                 | adapter declares `capabilities: ["history","export"]`, exposes `session.history`; submit rejects mixed history `VALIDATION`, non-target `RULE_VIOLATION`; tests/probes pass                                 | Covered.                                                                                                                                        |

## Mutants / focused probes run

Temporary copies under `/tmp/task13-verify-30326` (outside repo, symlinked node_modules/packages only in temp dir). No repo files changed.

| Probe                                                            | Expected                                               | Actual                                                        |
| ---------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------- |
| Undo cannot overwrite newer other-actor prop (last-writer check) | `noop`, skipped `changed since`, newer value preserved | PASS — outcome `noop`, `node.props.x === 2`                   |
| Placement restored whole                                         | `parentId`, `order`, `pose` restored together          | PASS — after undo returned to original null parent/order/pose |
| Domain-rule rejection becomes noop with reason (R-19)            | `outcome noop`, skipped reason includes rule message   | PASS — `noop`, skipped reason contained `full`                |
| New ordinary transaction clears redo                             | redo target null after ordinary same-actor submit      | PASS                                                          |
| Other actor ordinary transaction does not clear redo             | redo target remains for original actor                 | PASS — probe logged redo target `alice:1:1` still present     |

I did not run source-mutant automation against implementation; verification relied on existing tests, code inspection, and targeted behavioral probes for the brief's focus areas.

## Defects

No blocking defects found.

### Observations (non-blocking)

1. **Window boundary not exhaustively proven.** `MAX_UNDO_WINDOW=200` is present and target selection logic looks correct by inspection, but I did not add a dedicated boundary probe proving the 201st-oldest ordinary txn is unreachable while newer eligible targets remain.
2. **Write-key granularity is implementation-specific.** `opWriteKeys` covers the brief's required keys (existence, pose, placement whole, lock, asset refs, props path prefix, text key, edge existence/body). I did not exhaustively prove every op type/prefix interaction beyond inspected code and existing tests.

## Not checked

- Full adversarial matrix of all op types, text fields/parts, edge body subkeys, and prop-prefix conflicts.
- Multi-tab/concurrent same-board behavior beyond existing local adapter assumptions; IndexedDB backend atomicity under real browser crashes/quota.
- Shared-server history semantics, epoch/reset interaction, or remote authority behavior (out of local adapter scope).
- Performance/memory impact of history recomputation over large journals.
- Full mutation suite; only targeted probes and scoped test suite were run.
