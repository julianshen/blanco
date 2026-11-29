# TASK-42 Second Independent Verification Report (Adversarial)

**Verdict:** Pass. All scoped checks, existing contract tests, 7 hostile-schedule probes, and 6 targeted mutation tests passed against the frozen `f46f356` commit in an isolated worktree (`/tmp/blanco-verify42`, removed after verification). No defect was found.

## Done-check output

Executed in `/tmp/blanco-verify42` (`f46f356`, `npm ci`):

- `npx vitest run packages/shared-client`: **2 test files passed, 38 tests passed** (`websocket.test.ts` 4/4, `shared-adapter.test.ts` 34/34 including the 500-schedule model check).
- `npm run typecheck -w @blanco/shared-client`: **`tsc --noEmit -p tsconfig.json` exited 0**.
- `npx eslint packages/shared-client --max-warnings 0`: **exited 0, zero warnings**.
- `npx prettier --check packages/shared-client`: **All matched files use Prettier code style!**
- Adversarial probe suite (`adversarial-verify.test.ts` in `/tmp/blanco-verify42`): **7 passed (7)**.

## Invariant coverage

| Invariant / Hostile Schedule                                                                                                              | Test                                                                                                                                              | Can it fail?                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Ack for an unknown `txnId` is ignored safely                                                                                              | `adversarial-verify.test.ts`: `ignores ack for an unknown txn without crashing or changing state`                                                 | Yes (killed by `M6_ack_unknown_guard`)                       |
| Commit from an older epoch arriving after `reset` is ignored (R-18 item 2)                                                                | `adversarial-verify.test.ts`: `ignores commit from an older epoch arriving after reset`                                                           | Yes (killed by `M3_old_epoch_commit`)                        |
| `reset` during `reset`: ignores older `seq`, aborts superseded fetch on newer `seq` or epoch                                              | `adversarial-verify.test.ts`: `handles reset during reset: ignores older seq, aborts superseded fetch on newer seq or epoch`                      | Yes (killed by `M4_reset_during_reset_older_seq`)            |
| Duplicate commit with different ops at the same `seq` (applied and buffered) keeps first and ignores duplicate (R-18 item 2)              | `adversarial-verify.test.ts`: `ignores duplicate commit with different ops at same seq (applied and buffered)`                                    | Yes (killed by `M1_dup_commit_overwrite`)                    |
| `close()` during a checkpoint fetch aborts fetch, settles pending with `UNAVAILABLE`, ignores late resolve                                | `adversarial-verify.test.ts`: `close during checkpoint fetch aborts fetch, settles pending with UNAVAILABLE, and ignores late resolve`            | Yes (killed by `M5_close_skip_detach`)                       |
| `dependsOn` on a `txn` that was already accepted sends and settles cleanly                                                                | `adversarial-verify.test.ts`: `dependsOn on a txn that was already accepted sends and settles cleanly`                                            | Yes (verified in `shared-adapter.ts` lines 303-306, 632-640) |
| `ID_REUSE`: same `txnId` with different `ops` or `dependsOn` returns `ID_REUSE`; identical payload returns original receipt (R-18 item 1) | `adversarial-verify.test.ts`: `ID_REUSE: same txnId with different ops or dependsOn returns ID_REUSE; identical payload returns original receipt` | Yes (killed by `M2_id_reuse_allow`)                          |

## Mutants

Executed in `/tmp/blanco-verify42` against `packages/shared-client/src/shared-adapter.ts` (restored after each mutant):

| Mutant                            | Change                                                                                            | Result     |
| --------------------------------- | ------------------------------------------------------------------------------------------------- | ---------- |
| `M1_dup_commit_overwrite`         | Allow `tail.commits.set` to overwrite an existing buffered `seq`                                  | **KILLED** |
| `M2_id_reuse_allow`               | Return `ok(previous.receipt)` even when `previous.payload !== payload`                            | **KILLED** |
| `M3_old_epoch_commit`             | Remove `if (frame.epoch < this.observedEpoch) return;` in `receive`                               | **KILLED** |
| `M4_reset_during_reset_older_seq` | Remove `if (last?.frame.epoch === frame.epoch && last.frame.seq >= frame.seq) return;` in `reset` | **KILLED** |
| `M5_close_skip_detach`            | Remove `this.detach();` in `finish`                                                               | **KILLED** |
| `M6_ack_unknown_guard`            | Throw if `ack` arrives for an unknown `txnId`                                                     | **KILLED** |

## Defects

- **None.** All 7 hostile schedules and 6 mutants behaved per `docs/specs/revisions.md` (`R-13`, `R-18`) and `docs/specs/sync-and-server.md` (`Session states`, `Submission`, `TR-46`). Note: a live gap (`seq > this.seq + 1` while `link.live === true`) intentionally triggers `this.retry()` (`drain`, line 897) to resynchronize from `this.seq` rather than waiting indefinitely for the missing commit.

## Rule violations

- **None.** Main checkout `/Users/julianshen/prj/blanco` was not modified except for writing this report; temporary worktree `/tmp/blanco-verify42` was removed via `git worktree remove`.

## Not checked

- Phase 2 features (`presence`, `resources`, `history`, Yjs text, durable pending storage) are explicitly out of phase 1 scope.
