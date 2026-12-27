# TASK-193 · Resend the same shared transaction after reload

**Observed scope.** Base `dbd9ea12dade85d9f9861d63111fb2a38303e7a3`. Tested commit `0e7498b8e132543f400d213cc323b6171fc56586` on `task/193`. Evidence is in `/tmp/blanco-task193-evidence/`. The pre-gate `git fetch origin` on December 28 at 01:45 Taipei time still showed `origin/main` at `dbd9ea1` without #96 (`pre-gate-fetch.log`). Per the brief, I omitted only the new R7-C Synced assertion and did not rebase.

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

**Observed in a separate probe.** I used the store from `dbd9ea1` with the test authority on `0e7498b`, queued offline, reopened with the old store and withheld the ACK. The first send omitted “Create object”. The fixed store reopened the same row with the description, and the authority rejected the same ID with `ID_REUSE`. I simulated an earlier checkpoint plus a commit by supplying the original sequence-0 state and the authority’s commit. I also used the authority’s current checkpoint. With a baseline checkpoint and the individual commit, the adapter ignored the rejection and retained one pending entry. With the change already in the checkpoint and no individual commit, it isolated one draft and had zero pending after storage settled. Both kept one committed node. Replaying the original description-free payload with the old store in the first case obtained the original receipt and cleared the entry without another effect (`upgrade.log`, `upgrade-settled.log`).

**Inferred UI and recovery.** This upgrade window is possible. In the first case the header would show “Pending sync · 1 change”. Reconnecting with the same mismatched payload cannot clear it. A matching replay and ACK can. In the checkpoint-only case the header can show “Synced” with a draft available for review. The probe simulated catch-up using the adapter and test authority. A browser upgrade was not verified. Recovery policy remains an owner decision. No special handling was added.

## Regression evidence

**Observed before the fix.** On `dbd9ea1` with the new tests, the real shared sticky test reached the 5 s assertion with “Pending sync · 1 change” after reload (`sticky-red.log`). Five unit cases failed with missing descriptions in `unit-red.log`. They covered ordinary node creation, a pre-fix journal row, explicit empty text for the description, an asset attachment and the first send after an offline reload. Omission and Yjs text replay already passed. The expanded `unit-red-final.log` also caught the store accepting a changed description for a duplicate ID, for six failures. Initial focused lint flagged a void arrow expression in the old-row helper. I added braces (`lint-initial.log`).

**Observed after the fix.** The tests use the production IndexedDB pending store with `fake-indexeddb` and the shared test authority. Each lost-ACK case delivers the commit, removes the queued ACK, closes, reopens and compares the full resend. The authority accepts one effect and returns the original receipt. Only after ACK delivery does the reopened outbox drain to zero. The legacy case removes the new presence flag from the stored row before reopening. The offline case verifies no first-session send of the offline change. The focused run passed 116 tests, including the existing legacy display metadata and history replay tests (`unit-green.log`). Focused ESLint and demo/local typechecks passed (`lint-focus.log`, `types-focus.log`).

**Observed authority comparison.** `packages/shared-client/src/testing/authority.ts` checks actor and `fingerprint(txn)`. Its `values.ts` sorts JSON object keys recursively while preserving array order. `apps/server/src/submit.ts` checks actor and SHA-256 of the same sorted JSON over the entire transaction. Both distinguish omitted and empty descriptions. The test authority needed no change.

**Observed browser repeat.** On `0e7498b`, the sticky case passed **30/30** with `--repeat-each=30 --retries=0 --workers=1` (`sticky-repeat.log`). It withholds the first ACK from the page, verifies the pending header, reloads, and requires Synced, identical submissions, identical receipts and server head 1.

## Verification

**Observed pre-gate review.** I reviewed the store reads and writes together, including old rows, display-only metadata, queue collisions and absent fields. I checked that the unit and browser tests withhold only the initial receipt and require one effect. The server and its tests are unchanged. I generated the seed 39 fixture on the clean committed tree. Each gate log begins with the tested SHA. The browser suites ran one at a time with one worker, zero retries and port 4173 free at each start. I also checked 4174 before offline.

**Observed setup and check.** `npm ci` reported seven dependency vulnerabilities (`install.log`). With `NODE_OPTIONS=--max-old-space-size=6144 VITEST_MAX_WORKERS=2 npm run check`, formatting, lint and typechecking passed. The first unit run passed 1,952 of 1,953 tests. R-25 T-04 point 2 in `apps/server/src/crash.test.ts` failed removing the crash fixture with `ENOTEMPTY` (`check.log`). Only `.DS_Store` remained and `lsof +D` showed no open files when checked (`crash-cleanup.log`). A complete check rerun on the same commit with a fresh `TMPDIR` passed all 1,953 tests across 204 files (`check-rerun.log`). Both runs printed checkpoint verification and write failure diagnostics. No product or test changes followed the gate.

**Observed browser gate.** Default passed 663/663 (`default.log`), shared passed 41/41 including R8-J (`shared.log`), and offline passed 43/43 including all three existing shared Rack variants (`offline.log`). The gate script retained the first check failure in `failures.txt` and exited 1. The independent full check rerun exited 0.

**Observed coverage limits.** Physical phones, real IME and screen readers were not verified.
