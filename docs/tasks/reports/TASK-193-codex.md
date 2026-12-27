# TASK-193 · Resend the same shared transaction after reload

**Observed scope.** I started `task/193` from `dbd9ea1` and tested the fix on `0e7498b`. After #96 merged I rebased onto `1755721`, added the R7-C assertion and ran the full gate on `bc69e60`. The final code change added only a unit test. Evidence is in `/tmp/blanco-task193-evidence/`, with all post-rebase logs under `final/`.

## What was resent

**Observed.** I fixed `packages/local/src/pending-store.ts`. The old store saved the display description alongside the operations and returned it only on the pending record. The ordinary replay path reads `record.txn.description`. The store now reconstructs that field directly and checks it on a duplicate queue request. The private journal flag `hasWireDescription` distinguishes an explicit empty string from an absent description. Existing nonempty rows need no migration. IndexedDB remains at v2.

**Inferred choice.** The store knows how it encoded a row. Promoting display metadata in the adapter for every store would change the payload for callers with local-only captions. The adapter still waits for an ACK and a covering sequence. Neither confirmation rules nor the server, wire protocol, public types or contracts changed.

**Observed field comparison.** I traced `SubmitTxn` from `submit` through queue, load and `restorePending`. The new tests compare complete transactions with strict equality.

| Field         | Result                                                                                                                                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `boardId`     | The store checks the scope at queue time and filters by board and actor on load. The outbox board ID round-tripped.                                                                                               |
| `epoch`       | The outbox epoch selects the matching journal row and is restored unchanged.                                                                                                                                      |
| `baseSeq`     | Preserved from the outbox, including 0 on replay and 1 on the offline first send.                                                                                                                                 |
| `id`          | The stored `txnId` becomes the original transaction ID on resend.                                                                                                                                                 |
| `ops`         | Replay uses `submitted`, separate from the normalized journal operations. Node creation, Yjs `text.edit` and `asset.attach` round-tripped. The existing history test also checks the original `expectedRevision`. |
| `dependsOn`   | Submission omits an empty array before the first frame. Load omits it again. A nonempty dependency survived offline reopen in order.                                                                              |
| `description` | Nonempty and explicit empty values disappeared before the fix. Now both survive, omission stays absent, and a new display-only caption stays local.                                                               |

**Inferred compatibility limit.** The old writer encoded both omission and explicit `""` as the same empty string. For unmarked empty rows the store keeps the prior omission behavior. An old caller that explicitly sent `""` could still see a mismatch. Its original choice cannot be recovered from that row alone.

## Upgrade between first send and ACK

**Observed regression in the upgrade probe.** The fix makes this narrow case worse. The old store clears the same pending transaction after a lost ACK. The fixed store gets `ID_REUSE`. I queued “Create object” offline with the `dbd9ea1` store, reopened with that store and withheld the ACK. Its first send omitted the description. The authority committed the node once. The fixed store then restored the description from the journal and resubmitted a different payload under the same ID.

**Observed catch-up outcomes.** I used the adapter and test authority on `0e7498b` with two checkpoint sequences (`upgrade.log`, `upgrade-settled.log`).

- With the original sequence-0 checkpoint followed by the individual commit, the adapter ignored the rejection and retained one pending entry. Reopening with the old store sent the matching description-free payload, obtained the original ACK and cleared the outbox without another effect.
- With the current checkpoint already covering the change, the adapter saw no individual commit. It isolated the rejection and left a draft of work already committed. The outbox reached zero. The committed node remained in both cases.

**Inferred UI and recovery.** In the first case the header would show “Pending sync · 1 change”. While stuck, the client keeps reconnecting on the 15 s receipt timer and shared Undo stays unavailable. Each unchanged retry gets the same rejection. A matching replay and ACK can clear the entry. A board restore would advance the epoch and move it to a draft (`shared-adapter.ts`, `refreshStatus`, `watchReceipts` and `observe`). In the checkpoint-only case the header can show “Synced” with a draft available for review. A browser upgrade was not verified. Recovery policy remains an owner decision. No special handling was added.

## Regression evidence

**Observed before the fix.** On `dbd9ea1` with the new tests, the real shared sticky test reached the 5 s assertion with “Pending sync · 1 change” after reload (`sticky-red.log`). Five unit cases failed with missing descriptions in `unit-red.log`. They covered ordinary node creation, a pre-fix journal row, explicit empty text for the description, an asset attachment and the first send after an offline reload. Omission and Yjs text replay already passed. The expanded `unit-red-final.log` also caught the store accepting a changed description for a duplicate ID, for six failures. Initial focused lint flagged a void arrow expression in the old-row helper. I added braces (`lint-initial.log`).

**Observed after the fix.** The tests use the production IndexedDB pending store with `fake-indexeddb` and the shared test authority. Each lost-ACK case delivers the commit, removes the queued ACK, closes, reopens and compares the full resend. The authority accepts one effect and returns the original receipt. Only after ACK delivery does the reopened outbox drain to zero. The legacy case removes the new presence flag from the stored row before reopening. The offline case verifies no first-session send of the offline change. The focused run passed 116 tests, including the existing legacy display metadata and history replay tests (`unit-green.log`). Focused ESLint and demo/local typechecks passed (`lint-focus.log`, `types-focus.log`).

**Observed authority comparison.** `packages/shared-client/src/testing/authority.ts` checks actor and `fingerprint(txn)`. Its `values.ts` sorts JSON object keys recursively while preserving array order. `apps/server/src/submit.ts` checks actor and SHA-256 of the same sorted JSON over the entire transaction. Both distinguish omitted and empty descriptions. The test authority needed no change.

**Observed browser repeat.** On `0e7498b`, the sticky case passed **30/30** with `--repeat-each=30 --retries=0 --workers=1` (`sticky-repeat.log`). It withholds the first ACK from the page, verifies the pending header, reloads, and requires Synced, identical submissions, identical receipts and server head 1.

## Initial verification on `0e7498b8e132543f400d213cc323b6171fc56586`

**Observed pre-gate review.** I reviewed the store reads and writes together, including old rows, display-only metadata, queue collisions and absent fields. I checked that the unit and browser tests withhold only the initial receipt and require one effect. The server and its tests are unchanged. I generated the seed 39 fixture on the clean committed tree. Each gate log begins with the tested SHA. The browser suites ran one at a time with one worker, zero retries and port 4173 free at each start. I also checked 4174 before offline.

**Observed setup and check.** `npm ci` reported seven dependency vulnerabilities (`install.log`). With `NODE_OPTIONS=--max-old-space-size=6144 VITEST_MAX_WORKERS=2 npm run check`, formatting, lint and typechecking passed. The first unit run passed 1,952 of 1,953 tests. R-25 T-04 point 2 in `apps/server/src/crash.test.ts` failed removing the crash fixture with `ENOTEMPTY` (`check.log`). Only `.DS_Store` remained and `lsof +D` showed no open files when checked (`crash-cleanup.log`). A complete check rerun on the same commit with a fresh `TMPDIR` passed all 1,953 tests across 204 files (`check-rerun.log`). Both runs printed checkpoint verification and write failure diagnostics. The 01:48–01:52 check rerun overlapped the default browser suite, which started at 01:47:55 Taipei time. Both passed.

**Observed browser gate.** Default passed 663/663 (`default.log`), shared passed 41/41 including R8-J (`shared.log`), and offline passed 43/43 including all three existing shared Rack variants (`offline.log`). The gate script retained the first check failure in `failures.txt` and exited 1. The full check rerun exited 0.

## R7-C after #96

**Observed rebase.** After #96 merged, I rebased both TASK-193 commits onto `1755721e57235e5b30e89f865ef9cc333d50dd8c`. Git range-diff matched the original fix `0e7498b` to `d3643ed` and the original report `6f9d7ab` to `0b8fe4d` without changes. Commit `bc69e60` added a shared assertion in `apps/demo/e2e/photo-reload.test.ts`. After reload, all three Rack cases require the matching commit, a Save state of “Synced” and one photo in the reopened inspector. The reviewed production code is unchanged (`final/rebase.log`, `final/trees.log`).

**Observed red and green.** I ran the same test file in a temporary archive of `bc69e60` with only `packages/local/src/pending-store.ts` replaced by its `dbd9ea1` version, then on the clean fixed commit. Both failures reached the new header assertion and still read “Pending sync · 1 change” at 5 s. No delay was injected.

| Rack variant | Old store (`final/rack-red.log`) | Reviewed fix (`final/rack-green.log`) |
| ------------ | -------------------------------- | ------------------------------------- |
| New          | Failed                           | Passed                                |
| Ready        | Failed                           | Passed                                |
| Refused PUT  | Passed                           | Passed                                |

**Inferred timing.** The refused PUT case retries the upload and waits for an ACK before requesting Update again. That ordering can let the original outbox entry clear before reload.

**Observed repeat.** The shared Rack `(new)` case passed **30/30** in 1.7 minutes with `--repeat-each=30 --retries=0 --workers=1` (`final/rack-repeat.log`).

## Review follow-up for an old text entry

**Observed mutation control.** In a temporary copy of `bc69e60`, changing the fallback to `row.hasWireDescription ?? true` passed all seven existing cases in `shared-pending-reload.test.ts`. The added case commits a shared `text.edit` without a description, loses its ACK and reopens the old journal shape without a presence flag. Only that case failed under the mutation. The resend added `description: ""`. With the reviewed store all eight cases passed. The resend omitted the field, received the same ACK and left one effect, zero pending and no drafts (`final/mutation-before.log`, `final/mutation-red.log`, `final/old-text-focus.log`).

## Final verification after the rebase

**Observed.** I reviewed the rebased diff and the common Rack assertion after the load and commit waits. Focused ESLint passed (`final/lint.log`). On the clean committed tree I generated the seed 39 fixture and ran check, default, shared and offline in order. Each browser suite used one worker and zero retries. Port 4173 was free before each suite, as was 4174 before offline. The browser runs finished before the extra unit test was committed. Only `apps/demo/src/shared-pending-reload.test.ts` changed in `d667753`, so I reran check alone. Both checks used the CI lint heap setting of 6144 MiB and two Vitest workers.

| Commit                                     | Suite           | Observed result                                          | Log                     |
| ------------------------------------------ | --------------- | -------------------------------------------------------- | ----------------------- |
| `bc69e601f70407c046b02b9608efee3bb416e21f` | `npm run check` | Formatting, lint, typechecking and 1,953 tests passed    | `final/check.log`       |
| `bc69e60`                                  | Default         | 663/663 passed                                           | `final/default.log`     |
| `bc69e60`                                  | Shared          | 41/41 passed, including sticky replay                    | `final/shared.log`      |
| `bc69e60`                                  | Offline         | 43/43 passed, including all three R7-C Synced assertions | `final/offline.log`     |
| `d667753a6862242e41568fe7a4a0556ba8ad448e` | `npm run check` | Formatting, lint, typechecking and 1,954 tests passed    | `final/check-final.log` |

**Observed coverage limits.** Physical phones, real IME and screen readers were not verified.
