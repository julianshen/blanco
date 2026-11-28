# TASK-13 — ruling 4 fixes

## Files

- `packages/local/src/undo.ts` — fixes RV13-16 and RV13-17: per-actor redo lookup and contiguous group membership.
- `packages/local/src/undo.test.ts` — failing reproductions for both defects and the replacement independent model check for RV13-18.
- `docs/tasks/reports/TASK-13-fixes-codex.md` — this report.

No adapter, backend, ownership, store declaration, demo source, dependency or other implementation file was changed. The requested browser suite produced its normal generated artifacts. Mutations were performed only in an external temporary copy; no repository symlink was created.

## Exports

No new exports or public signatures.

- `findRedoTarget` now skips history records belonging to other actors while searching the current actor's redo stack. An ordinary record still terminates the search regardless of actor, so an ordinary commit clears every actor's redo stack. A completed Bob redo no longer hides Alice's remaining redo.
- `planHistoryOp` collects a group's members by walking backward from the target through its contiguous original journal run. A different actor, different/absent group ID, history record or already-undone record stops the run. It no longer finds every matching group ID across the journal. Single-write history planning and own-undo tombstone handling remain intact.

## Commands

### Reproduction first

Before changing implementation, added and ran:

`npx vitest run packages/local/src/undo.test.ts -t 'RV13-16|RV13-17'`

Result: **3 failed** — Alice's redoTarget was null after Bob's completed redo; both same-actor and other-actor interleaving under reused group `g` erased the intervening x=2 instead of preserving it.

Then replaced the model check before fixing implementation:

`npx vitest run packages/local/src/undo.test.ts -t 'RV13-18'`

Result: **failed**, seed 20261129, run 1. The independent expected scene retained Bob's earlier fields while global group matching wrongly erased them. The failure included the operation trace.

After the fixes, all 15 undo tests pass.

### Final scoped done-check

| Command                                      | Result                                                  |
| -------------------------------------------- | ------------------------------------------------------- |
| `npx vitest run packages/local`              | Exit 0; **4 files, 64 tests passed**                    |
| `npm run typecheck -w @blanco/local`         | Exit 0; `tsc --noEmit -p tsconfig.json`, no diagnostics |
| `npx eslint packages/local --max-warnings 0` | Exit 0; no diagnostics                                  |
| `npx prettier --check packages/local`        | Exit 0; all matched files use Prettier style            |
| `npm run e2e -w @blanco/demo`                | Exit 0; **3 passed (7.1s)**                             |

Browser tests include ordinary reload retaining the edit and reopening writable, the second tab staying read-only until the first closes, and the existing stage interaction/durability checks. Execution required permission for the local Vite listener; no approval rejection occurred.

### Independent oracle and mutation evidence

`RV13-18: independent core model check of 500 actor/group/reopen sequences` executes **500 sequences × 40 steps**, including 20 fake-IndexedDB sequences and 480 memory-backend sequences. Each has a fixed grouped/deep-stack/reopen prefix followed by seeded random actions. The prefix guarantees that groups contain multiple ordinary records and undo reaches beyond depth one.

The test constructs the initial expected scene itself. It maintains reference entries and snapshot lists/cursors per actor, plus board entry order and contiguous-group boundaries. Ordinary expected property writes are computed directly in those reference snapshots; no snapshot from the adapter supplies an expected value. Any ordinary reference commit discards both actors' redo branches. Undo/redo choices and target IDs come from the reference, and actual target availability is asserted before execution. Complete canonical scene and target comparisons run after every step. Failures report the seed, run and action trace, including failures thrown during submit/settlement.

Random actions include actor switches, reopening, ordinary writes, actual multi-member groups, repeated group IDs, undo and redo. Coverage counters assert these categories occurred. The randomized props are actor-scoped so each actor's reference cursor can independently restore its snapshots; the explicit RV13-16 regression separately exercises both actors writing the same `x` field.

All mutations below ran against **the model check alone**, in:

`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-fixes-mutation-1h_jn9ik`

Driver: `/tmp/task13-fixes-mutants.py`. Per-mutant output is stored there. Each mutation was restored afterward. **Eight killed, zero survivors**:

| Mutation                                                               | Result                      |
| ---------------------------------------------------------------------- | --------------------------- |
| U1: undo plan returns no operations                                    | Killed                      |
| U2: redo plan returns no operations                                    | Killed                      |
| U3: reduce undo window from 200 to one                                 | Killed; previously survived |
| U4: discard all ordinary `field.set` operations                        | Killed; previously survived |
| U5: disable group expansion                                            | Killed; previously survived |
| U6: omit clearing undone flags on redo                                 | Killed                      |
| U7: remove undo-target actor restriction                               | Killed                      |
| RV13-16 regression: stop redo lookup at another actor's history record | Killed                      |

## Guesses

No new production policy beyond ruling 4. “Contiguous” is applied to the original journal records: another ordinary group, another actor, or an intervening history operation closes the run. Reopening alone adds no journal record and therefore does not split a run. This interpretation is also encoded independently in the test reference.

## Contract problems

None blocking these three fixes. The existing draft 200-record retention policy was not changed; ruling 4 settles redo actors, group boundaries and the oracle, but does not resolve the retention question raised in the verification report.

## Not verified

- The model checker is bounded and is not a proof over all operations. Its randomized edits are scalar props on one seeded node. Creation/tombstones, placement, larger inverses and pipeline rejection remain covered by focused tests rather than the random generator.
- Shared-authority selective undo is outside the local redesign. No write-key eligibility logic was reintroduced.
- Ownership implementation was not changed or mutation-tested as part of these fixes. The previously noted constant-token ownership-test coverage gap remains outside RV13-16..18; the required real reload/two-tab browser checks pass.
- Physical devices, browser process crashes and power-loss durability were not exercised.
