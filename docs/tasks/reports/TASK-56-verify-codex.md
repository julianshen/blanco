# TASK-56 independent verification

## Verdict

**Fail.** Fresh and stale-epoch joins, normal reconnect, restart, and the existing S3 suite
passed. Connected clients do not receive the new epoch's `ready` after restore. Undo can
overwrite a newer edge property or publish an inverse that a client cannot replay. The
checkpoint and history-link fault probes also found durability failures.

## Done-check output

Captured the current working tree in a scratch copy outside the repository. Before reviewing
the production diff, ran the existing server tests and used an independent Node client with
`fetch` and `ws` against a loopback server and durable PGlite directory. Checked the state
document against the draft Ajv schema and recomputed its canonical digest. The default sandbox
denied localhost `listen` with EPERM. The loopback runs below used approved execution in the copy.

```text
$ npx --no-install vitest run apps/server --no-color
Test Files  4 passed (4)
     Tests  58 passed (58)

$ npm run typecheck -w @blanco/server
> @blanco/server@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json

$ npx --no-install eslint apps/server --max-warnings 0
(exit 0, no diagnostics)

$ npx --no-install prettier --check apps/server
Checking formatting...
All matched files use Prettier code style!
```

The raw client used a three-commit threshold. Fresh hello returned `welcome, reset, ready`
and schema-valid seq-0 state. Reconnect from seq 1 while seq 3 was submitted received commits
`[2, 3]` with no duplicate. Stale-epoch hello returned the seq-3 checkpoint with tombstone
`A`. Restart returned the same checkpoint and commit 4 through `ready(1,4)`. Resending the
original deletion returned the exact prior ack, and adding the tombstoned ID returned
`DELETED`. Undo and redo of a placement advanced head once each. Both stale restore
baselines returned 409; the correct baseline returned epoch 2, head 0. A new old-epoch submit
returned the same `STALE_EPOCH` reject on retry. The subscribed socket then received epoch-2
`reset, commit, ack`.

## Invariant coverage

Paths in this table are relative to `apps/server/src`. Test names are from the unmodified
scratch baseline. Independent probes are marked separately.

| Invariant                                                                           | Existing test and independent check                                                                                                                                                                                                                       | Can it fail                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fresh/stale hello, same-origin reset URL, state schema and digest, ready            | `recovery.test.ts:134` “S3: fresh and stale clients get reset, state and ready; incremental gets the missing tail”; raw hello and Ajv                                                                                                                     | Yes. Removing reset lost the frame. See TASK56-09 for an invalid watermark the test omits.                                                                                                   |
| Incremental reconnect and both concurrent schedules                                 | `recovery.test.ts:134` as above; `submit.test.ts:786` “TASK51-04: a submit racing the %s read follows the catch-up boundary” for `board` and `commits`; raw nonzero-since race                                                                            | Yes. Removing the room lock broke both schedules.                                                                                                                                            |
| Count and byte threshold                                                            | `recovery.test.ts:218` “S3: checkpoint threshold, digest, restart from checkpoint plus tail, receipts and tombstones”; `recovery.test.ts:711` “S3: checkpoint thresholds are the documented 500 commits or 5 MiB”; independent low-byte integration probe | Yes for threshold and digest calculation. No existing test requires durable prefix equivalence. See TASK56-05.                                                                               |
| Restart projection and tail                                                         | `recovery.test.ts:218` as above; raw restart with frozen checkpoint and tail                                                                                                                                                                              | Partial proof. Ignoring the checkpoint during server reconstruction survived the existing test, which verifies the client's replay from HTTP state using public ops.                         |
| Receipt replay and tombstone rejection                                              | `recovery.test.ts:218` as above; `submit.test.ts:338` “hard rule 9: restart replays the original receipt for a known-shape submit”; raw exact ack equality after threshold and restart                                                                    | Yes for the tombstone guard. S3 retains the historical commit rows; physical pruning was not exercised.                                                                                      |
| Versions, both stale baselines, owner restore, reset and old-epoch receipt          | `recovery.test.ts:289` “S3: versions, preview, restore with epoch reset and permanent old-epoch rejection”; raw independent wrong epoch and wrong seq                                                                                                     | Yes for reset and stale submit. Existing test waits for reset only and omits new-epoch readiness, cross-board version keys and past Workshop rounds. See TASK56-01, TASK56-07 and TASK56-08. |
| Last writer, independent skipped field, author-only, placement group and one commit | `recovery.test.ts:389` “S3: undo is last-writer aware, grouped, one transaction, author-only and redoable”; `recovery.test.ts:478` “S3: a partially eligible undo reports the skipped field and applies the rest”                                         | Yes for node fields, placement restore and author check. See TASK56-03 for edge fields and TASK56-06 for history storage atomicity.                                                          |
| WIP skip and reason                                                                 | `recovery.test.ts:542` “S3: a WIP-limit undo is skipped with the rule reason and one transaction”                                                                                                                                                         | Yes for one blocked move. Existing test omits eligible inverse moves that only work together. See TASK56-04.                                                                                 |
| Undo delete with tombstones                                                         | `recovery.test.ts:520` “S3: undoing a deletion restores the node and clears its tombstone”                                                                                                                                                                | Tests server storage only. The independent replay of the emitted commit fails. See TASK56-02.                                                                                                |
| Private rule state and route roles                                                  | `recovery.test.ts:589` “S3: a checkpoint state never contains private rule state”; `recovery.test.ts:646` “S3: state and versions enforce viewer, editor and owner roles”; independent viewer, commenter and non-member matrix                            | Yes. Extra private field and removed owner preview guard were killed.                                                                                                                        |
| Capability pin and absence of test callbacks                                        | `regressions.test.ts:316` “TASK49-08: a board advertises only the capabilities S3 implements”; `submit.test.ts:532` “welcome advertises only the S3 capabilities”; `submit.test.ts:861` “TASK51-06: production server handlers expose no test callbacks”  | Capability mutant killed. Callback scan targets known spellings; checked S3 production wiring manually.                                                                                      |

## Mutants

Applied and restored one mutation at a time in the scratch copy. Ran
`node node_modules/vitest/vitest.mjs run apps/server/src/<suite>.test.ts -t '<test substring>' --no-color`
against the matching test above. Each quoted result is from this run.

| Mutation                                                                                                  | Result                                                                                                          |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `ws.ts` disables hello reset                                                                              | Killed. “expected [ 'welcome', 'ready' ] to deeply equal [ 'welcome', 'reset', 'ready' ]”                       |
| `submit.ts` bypasses the room lock                                                                        | Killed by both schedules. Board-read race received commit 1 before ready 0; commits-read race omitted commit 1. |
| `submit.ts` skips threshold checkpoint writes                                                             | Killed. “expected +0 to be 2”                                                                                   |
| `recovery.ts` writes a zero digest                                                                        | Killed. Zero digest differed from the canonical digest.                                                         |
| `submit.ts` ignores the checkpoint when constructing the room                                             | **Survived.** “Tests 1 passed” in the threshold/restart test. It replays unpruned historical rows from zero.    |
| `http.ts` removes only the restore epoch comparison, or separately removes the entire HTTP baseline guard | **Both survived.** The test probes the wrong seq and storage still checks both columns.                         |
| `http.ts` omits restore reset publication                                                                 | Killed. “Test timed out in 5000ms” waiting for reset.                                                           |
| `submit.ts` skips stale-epoch refusal                                                                     | Killed. “expected { t: 'commit', epoch: 2, seq: 1, …(4) } to match object { t: 'reject', …(1) }”                |
| `submit.ts` disables the tombstone guard in rule application                                              | Killed. A tombstoned add produced a commit at seq 4 in the restart test.                                        |
| `undo.ts` ignores later overlapping writes                                                                | Killed. The partially eligible undo returned an ack with the wrong outcome.                                     |
| `undo.ts` drops pose from the accepted placement inverse                                                  | Killed. “expected 10 to be +0”                                                                                  |
| `undo.ts` throws on a refused inverse instead of accumulating a skip                                      | Killed. Expected a noop ack with the WIP reason.                                                                |
| `undo.ts` removes the author comparison                                                                   | Killed. Yuki's request returned an ack instead of `PERMISSION_DENIED`.                                          |
| `http.ts` includes a private field on the public checkpoint                                               | Killed. “checkpoint: data must NOT have additional properties”                                                  |
| `http.ts` removes the owner-only preview guard                                                            | Killed. “expected 200 to be 403”                                                                                |
| `capabilities.ts` drops `history`                                                                         | Killed. “expected [ 'offlineQueue' ] to deeply equal [ 'offlineQueue', 'history' ]”                             |

## Defects

### TASK56-01 · High · Connected restore never sends the ready barrier

- Reproduction: stay connected through a valid restore. Fetch the new reset URL, then submit
  a valid epoch-2 operation through the raw socket. Observed epoch-2 frames
  `[reset, commit, ack]`. No `ready(2,0)` preceded live traffic.
- Cause: `ws.ts:84` sends only reset through the restore listener. The shared client's reset
  handler sets the link non-live, and `prefixReady` requires the new epoch's ready watermark
  (`packages/shared-client/src/shared-adapter.ts:1087`, `:1220`). The adapter cannot complete
  in-place recovery and must wait for the handshake timer and reconnect.
- Fix: send `reset` then `ready` for the new checkpoint while still under the restore room
  lock. Assert order before a concurrently queued first commit and check that both watermarks
  match the fetched state.

### TASK56-02 · High · Undo deletion emits a commit that clients cannot replay

- Reproduction: threshold 2. Add `a` at seq 1, remove `a` at seq 2, join a second socket and
  fetch checkpoint 2 with `tombstones:["a"]`. Undo seq 2. The ack is `applied` and commit 3
  contains a `node.add` of `a`. Running the shared client's public replay call over that state
  and frame gives `DELETED`, “Id a is tombstoned.” Reconnect from checkpoint 2 supplies the
  same incompatible tail.
- Cause: `submit.ts:507` stores `restored` server-side; neither the live commit nor the
  catch-up frame carries a public indication that the tombstone must be cleared. The shared
  client retains it in `installCommit` (`packages/shared-client/src/shared-adapter.ts:1231`).
  CP-05 made `restored` internal and did not settle a repair on the wire.
- Fix: agree a replayable authoritative restoration contract and verify both live and
  reconnect replay, keeping ordinary raw `node.add` of a deleted ID refused. Until then,
  withhold same-ID deletion inverses that cannot be consumed by conforming clients.

### TASK56-03 · High · Undo of an edge body overwrites a newer edge property

- Reproduction: Ian creates a `core.connector` with `route:"straight"` and updates its end with
  `edge.put`. Yuki then sets edge path `["route"]` to `"elbow"`. Ian undoes the endpoint
  edit. Ack shows `applied`, and the stored projection's route becomes `"straight"`. A separate
  newer text-label probe passed, consistent with `edge.put` preserving existing texts.
- Cause: `undo.ts:67` records `edge.put` as synthetic path `["edge"]`, meaning it never
  overlaps the real property path at `:73`. The inverse rewrites the edge props as a whole.
- Fix: model a whole edge property replacement as overlapping every edge property. Exercise
  both a later property write after `edge.put` and a later `edge.put` after a property write.

### TASK56-04 · Medium · A valid atomic two-card inverse is refused by per-op WIP validation

- Reproduction: two Kanban columns at hard WIP 1, each with one card. In one transaction,
  swap both cards using two `node.place` operations. The server accepts the valid final
  scene. Undo without interleaving writes. Result is `noop` with two “WIP limit exceeded:
  2 > 1” skips. Reversing both moves together satisfies the same hard limit.
- Cause: `planInverse` dry-runs `ops: [op]` separately in `undo.ts:179`, so it demands a valid
  intermediate scene for each member of a valid aggregate inverse.
- Fix: attempt the entire writer-eligible inverse first against the rules, then isolate
  failing groups on aggregate refusal. Add the allowed swap beside the genuinely blocked
  single-card WIP regression.

### TASK56-05 · High · Checkpoint cutover never verifies replay against the live projection

- Reproduction: decorate real PGlite storage in the scratch test. On a successful commit
  write, persist empty stored ops while retaining the rest of the commit input. With threshold
  1, `node.add(a)` is acknowledged, seq 1 in the database contains `ops:[]`, and the new
  checkpoint is published and selectable at seq 1 with node `a`. The digest computed from the
  checkpoint itself is valid. Replaying the durable baseline plus tail omits `a`.
- Cause: `writeCheckpoint` in `submit.ts:155` stores a snapshot of the room directly.
  `validCheckpoint` at `:152` compares the scene with its own recorded digest only.
- Fix: before advancing the reset baseline, replay a verified durable base and contiguous
  stored tail through head. Compare the digest to the live scene and check tombstones and
  watermarks. Keep the preceding safe baseline and report a failed verification on mismatch.
  Add a restart test whose nonempty seq-0 restore checkpoint cannot be reconstructed from old
  same-epoch commits.

### TASK56-06 · High · A history-link failure leaves a committed but unpublished undo

- Reproduction: use real PGlite with a test-side override of `recordHistoryLink` that rejects.
  Add a node at seq 1, then send its undo. The wire receives `error` with no commit or ack;
  database head is 2 and the undo has an accepted receipt. No history link exists for redo.
- Cause: `submit.ts:534` writes the link after the commit transaction has durably recorded
  the projection change, receipt and outbox. Throwing before publication leaves old live peers
  without that commit and retry can replay an ack for the incomplete history record.
- Fix: insert the history link in the same storage transaction as its commit, outbox and
  receipt. Fault the link insertion and verify everything rolls back and retry commits once.

### TASK56-07 · High · Version creation replays another board's response

- Reproduction: as one actor, create separate boards A and B. POST each board's versions
  route with the same idempotency key and body `{"name":"Named"}`. Both return 201, but
  the B response returns A's version and checkpoint metadata. A different body on the
  second board returned `ID_REUSE`.
- Cause: `http.ts:487` uses the static `VERSION_CREATE_ROUTE` as the receipt scope. The restore
  route already includes board and version IDs.
- Fix: scope version creation receipts to the concrete board route. Verify same-board replay
  and independent creation on B, including when the actor has since lost access to A.

### TASK56-08 · Medium · Restoring a version reopens an old Workshop round

- Reproduction: pin an open, no-deadline round with one candidate and budget 2. Close that
  round in epoch 1, restore the pinned version, and submit `blanco.workshop.vote` for the old
  round ID in epoch 2. Received `ack` with `outcome:"applied"`.
- Requirement: the Storage section of `docs/specs/sync-and-server.md` says restore closes old
  voting rounds and requires a new round for new votes. The coordinator ruling defers undo
  of private writes. This probe exercises restore.
- Cause and fix: `http.ts:634` copies the target scene wholesale. Build the restored document
  with pre-existing Workshop rounds closed, and recompute its digest. Preserve the pinned
  version and verify an explicitly new round still takes votes.

### TASK56-09 · Medium · Same-epoch hello with an ahead watermark receives false readiness

- Reproduction: with epoch 2, head 1, open a new socket using
  `hello(epoch:2,since:900)`. Received `welcome(head:1), ready(seq:1)`, with zero commits
  and no reset. An incremental prefix from 900 cannot reach 1.
- Cause: `ws.ts:160` resets only on epoch mismatch. The reference authority also resets when
  `since > head`.
- Fix: require the cursor to be inside the retained range before choosing incremental
  delivery. Add a same-epoch ahead-cursor regression and keep the valid matching-head case.

## Rule violations

- R-18 readiness and replay fail in TASK56-01, TASK56-02 and TASK56-09. R-19 last-writer and
  final-rule validation fail in TASK56-03 and TASK56-04. Storage guarantees fail in TASK56-05
  and TASK56-06. TASK56-07 breaks board-scoped HTTP idempotency.
- No new production test callbacks found. Restore uses the production reset bus. The existing
  room-size diagnostic has no control over execution. No new dependency or public package
  declaration is part of the S3 server diff. Coordinator rulings accept the internal SQL
  extensions, server-local version types and redo target shape. The state query fields are
  now declared. Private-write undo remains open separately.

## Not checked

- The real shared client against this server remains S5. The deletion replay probe invokes
  the same public model operation and tombstone check without crossing the package boundary.
- Kept all commits in the demo database. Physical pruning, process death during PGlite
  persistence, TLS/WSS and live role changes are outside this run.
- Scoped checks only, as required by `VERIFY.md`. No repository files were modified during
  the probes or mutations.

## Re-verify

### Verdict

**Fail.** The connected restore barrier is fixed. A reconnect can still receive the
unreplayable deletion inverse, and a deletion-undo checkpoint is readable before verification.
The edge last-writer fix protects newer properties but now blocks undo after an unrelated
edge text edit. The checkpoint replay gate also accepts a discontinuous prefix when its
final digest happens to match.

### Done-check output

Copied the current working tree to a fresh directory under `/tmp`. Ran the existing suite,
replayed the original HTTP and raw WebSocket client with epoch-specific assertions, and
reran the original probes against real PGlite. The live deletion-undo probe now consumes the
checkpoint, as ruled. The history-link probe faulted the actual SQL insert via the test-side
storage boundary, since production no longer calls the separate history-link writer.

```text
$ npx --no-install vitest run apps/server --no-color
Test Files  4 passed (4)
     Tests  68 passed (68)

$ npm run typecheck -w @blanco/server
> tsc --noEmit -p tsconfig.json

$ npx --no-install eslint apps/server --max-warnings 0
(exit 0, no diagnostics)

$ npx --no-install prettier --check apps/server
All matched files use Prettier code style!
```

The existing S1 and S2 test files passed. The independent raw run checked schema and digest,
fresh and stale joins, nonzero-since catch-up racing a submit, the threshold checkpoint,
restart with its tail, exact receipt replay, tombstone refusal, normal undo and redo, both
wrong restore baselines and permanent stale-epoch rejection. The independent role matrix
also passed. Viewer and commenter could read state and list versions and got 403 for owner
preview and writes. A non-member got 404 on every S3 route exercised. The small-byte
checkpoint threshold still triggered independently of the commit count.

### Findings and revert evidence

All ten single-fix reverts were applied and restored independently in the scratch copy.
For each row, ran
`npx --no-install vitest run apps/server/src/recovery.test.ts -t '<case substring>' --no-color`.
All ten targeted regressions failed with the revert. Paths below are relative to
`apps/server/src`.

| Finding   | Verdict                               | Baseline probe and regression                                                                                                                                                                                                                                                                                                                                                                                               | Revert and observed failure                                                                                                                                                  |
| --------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TASK56-01 | **Fixed**                             | Raw connected restore received `reset(2,0), ready(2,0), commit(2,1), ack`. Fetched state validated. `recovery.test.ts:785` “TASK56-01: connected clients get reset then ready before the restored prefix”.                                                                                                                                                                                                                  | Removed the reset-bus ready send in `ws.ts`. “Test timed out in 5000ms” waiting for ready.                                                                                   |
| TASK56-02 | **Not fixed**                         | The connected socket now receives reset and ready, no raw add, and an authoritative checkpoint with the restored node and cleared tombstone. `recovery.test.ts:855` “TASK56-02: undoing a deletion publishes a replayable reset, not an unreplayable add” passes. An offline socket still receives the raw add on incremental reconnect. See below.                                                                         | Disabled deletion-undo reset selection in `submit.ts`. “Test timed out in 5000ms” waiting for reset.                                                                         |
| TASK56-03 | **Regressed**                         | Both property/body overlap directions are protected. `recovery.test.ts:896` “TASK56-03: undo respects later edge property writes in both directions” passes. The previously independent text case now returns a false conflict. See TASK56-11.                                                                                                                                                                              | Removed whole-edge overlap in `undo.ts`. Expected an ack with `outcome:"noop"` and received an applied ack.                                                                  |
| TASK56-04 | **Fixed**                             | Two WIP-1 columns exchanged cards and the inverse applied as one transaction. The blocked one-card case still reports its WIP reason. `recovery.test.ts:990` “TASK56-04: an atomic two-card WIP swap can be undone as one transaction”.                                                                                                                                                                                     | Bypassed aggregate inverse acceptance in `undo.ts`. Expected `outcome:"applied"` and received `noop`.                                                                        |
| TASK56-05 | **Not fixed in full**                 | The original storage decorator that drops the only durable add no longer advances the checkpoint. The nonempty restored seq-0 restart also passes. `recovery.test.ts:1035` “TASK56-05: a checkpoint whose durable replay differs from the live scene is refused”, and `:1304` “TASK56-05: restart uses a nonempty restored checkpoint at seq 0”. An omitted overwritten write still passes the cutover gate. See TASK56-12. | Bypassed the checkpoint comparison in `submit.ts`: “expected 1 to be +0”. Separately ignored the recovery checkpoint: `touch-a` returned reject instead of ack. Both killed. |
| TASK56-06 | **Fixed**                             | Faulted the link insert after other commit writes. Got retryable reject, unchanged head, no receipt or link. Exact retry committed once at seq 2. `recovery.test.ts:1067` “TASK56-06: an atomic history commit rolls back when its link cannot be written”.                                                                                                                                                                 | Moved the history link back to a separate call after commit. “Test timed out in 5000ms” waiting for the retryable reject.                                                    |
| TASK56-07 | **Fixed**                             | Same actor, key and body on A and B produced separate version and checkpoint IDs for the respective boards. `recovery.test.ts:1120` “TASK56-07: version idempotency is scoped to the board”.                                                                                                                                                                                                                                | Restored the static route key in `http.ts`. The second board received the first board's ID.                                                                                  |
| TASK56-08 | **Fixed**                             | Restoring the pinned Workshop round rejected a new vote on that round; the shipped regression also accepts a newly created round. `recovery.test.ts:1149` “TASK56-08: restore closes an old Workshop round and new votes need a new round”.                                                                                                                                                                                 | Copied the pinned scene verbatim in `http.ts`. `old-vote` returned ack instead of `RULE_VIOLATION`.                                                                          |
| TASK56-09 | **Fixed at the server wire boundary** | Raw `hello(2,900)` against head 1 returned welcome, reset, commit 1 and ready 1. Matching-head incremental behavior still passes. `recovery.test.ts:762` “TASK56-09: a same-epoch hello beyond head gets reset, not ready alone”.                                                                                                                                                                                           | Removed the ahead-cursor condition in `ws.ts`. “expected [ 'welcome', 'ready' ] to include 'reset'”.                                                                         |

### Remaining and new defects

#### TASK56-02 · High · Same-epoch reconnect still exposes the deletion inverse

In epoch 2, add `new` at seq 1 and remove it at seq 2. Synchronize an observer through
seq 2, including the tombstone, then disconnect it. Undo the removal at seq 3. A live
observer can fetch the new reset checkpoint. Reconnect the offline observer with
`hello(epoch:2,since:2)`. The raw trace was:

```text
welcome
commit(3, undo-new)
ready(3)
applyOps -> DELETED: Id new is tombstoned
```

`ws.ts:162` only checks epoch and an ahead cursor; `:191` sends the same-epoch tail
without accounting for a reset-only commit. Pick a verified reset checkpoint whenever
the requested tail crosses a tombstone-clearing history commit. Replay only the suffix
after that checkpoint. Pin reconnect with a cursor immediately before and at the reset
watermark, including after restart. Keep raw resurrection refused.

#### TASK56-10 · High · A deletion-undo checkpoint is visible before verification

At threshold 2, add then remove a node. In a test-side storage decorator, pause the
verification `loadCommits` read after seq 3's deletion undo commits, and have that read
return the undo record with empty ops. While the comparison is held, GET state at seq 3.
Release the read and get the same URL again. Observed:

```text
GET state seq 3 while verifying: 200
GET state seq 3 after mismatch: 404
submit reply: ack(epoch=1, seq=3, outcome=applied)
stored receipt accepted: true
```

The transaction writes the checkpoint document and reset outbox entry in
`storage.ts:1007` and `:1030`. Only after commit does `submit.ts:647` verify the replay;
on mismatch it deletes the checkpoint, sends no reset, and still returns an applied ACK.
The reset outbox row retains the missing URL. A client can read a checkpoint that fails
verification, or receive a success ACK with no installable reset. Verify before publishing the
checkpoint and outcome. Keep the commit, verified checkpoint, reset outbox and success receipt
in one failure boundary. Cover both the in-flight state read and the failure response.

#### TASK56-11 · Medium · Edge text incorrectly counts as an edge-body write

Ian changes one endpoint with `edge.put`. Yuki edits only the edge's label via
`text.replaceIf`. Ian undoes the endpoint change. The ack was `noop` with “A newer
transaction changed this field”. The endpoint stayed at x=9 instead of returning to x=2;
Yuki's new label remained. The original report's text control checked label preservation.
The new control also checks that the requested body inverse applies.

`undo.ts:45` makes the whole-edge flag overlap all text descriptors. `edge.put` preserves
existing texts in `packages/model/src/apply.ts:216`. Track whole-body replacement as
overlapping props and other edge-body fields while keeping named text independent. Test
both directions and retain the property overwrite protections.

#### TASK56-12 · Medium · The digest gate accepts an incomplete tail

With threshold 3, add a node at seq 1, set fill to `accent` at seq 2, and overwrite it with
`danger` at seq 3. A test-side storage read omitted only seq 2. The checkpoint advanced
to seq 3, even though the returned durable sequence was `[1, 3]`. Recency hid the omitted
operation from the snapshot digest.

`submit.ts:175` verifies final digest and tombstones but never requires successive sequences
or reaching the intended head. Validate the base identity and require the entire,
ordered, contiguous range through the proposed head before admitting the checkpoint.
Extend the equal-digest fault probe to a missing no-op or overwritten operation.

### Production hooks and scope

No test-only callback found in the production handlers. The server constructor still injects
its normal storage, clock and rules. The reset bus is active production wiring. The existing
room-size diagnostic is observational. The legacy `recordHistoryLink` storage method is still
present and is used by the test decorator to exercise the pre-fix path; production submit
does not invoke it. Tests and reverts were run in the scratch copy. Real shared-client
integration, physical pruning and abrupt PGlite process death were outside this run.

## Re-verify 2 (OpenCode)

### Verdict

**Pass.** All four remaining defects from the first re-verify are fixed for the reproduced
scenarios. Each fix was independently reproduced in a fresh scratch copy of the working tree, and
each fix was reverted there to confirm its regression fails. The original S3 suite, the scoped
static checks and the README startup still pass.

| Finding   | Verdict | Basis                                                                                                                                                     |
| --------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TASK56-02 | Fixed   | Live and same-epoch reconnecting clients receive the verified reset and ready; the restored ID is present with its tombstone cleared.                     |
| TASK56-10 | Fixed   | The deletion-undo checkpoint is not addressable before verification; the durable ack is unchanged; pinning a version is refused while verification fails. |
| TASK56-11 | Fixed   | An endpoint edit and an independent edge-label edit can each be undone across the other, in both orders, while property overwrites still block.           |
| TASK56-12 | Fixed   | A stored sequence gap refuses checkpoint advancement even when the final scene digest matches, and emits the fixed verification message once.             |

The deletion-undo ruling was checked directly: the restored object keeps the same ID, and the
authority publishes the restoration through a **same-epoch** `reset` + `ready` for live and
reconnecting clients. A client already at the restoration watermark stays incremental.

### Method

Copied the current working tree (including the uncommitted `apps/server` changes) to a fresh
directory under `/tmp`. Ran the committed regressions, then wrote independent probes for the same
four scenarios (raw WebSocket client plus `PGliteStorage` decorators) so the result does not rest
only on Codex's tests. Reverted one fix at a time in the scratch copy, ran the matching committed
and independent probe, then restored the file and confirmed `cmp` against the working tree.
`tools/client-state` was not read, run or modified; `apps/server` in the repository was not changed.

```text
$ npx --no-install vitest run apps/server --no-color          (scratch baseline)
Test Files  4 passed (4)
     Tests  72 passed (72)

$ npx --no-install vitest run apps/server/src/recovery.test.ts \
    -t "TASK56-02|TASK56-10|TASK56-11|TASK56-12" --no-color
Test Files  1 passed (1)
     Tests  5 passed | 19 skipped (24)

$ (scratch-only independent probes)
Test Files  1 passed (1)   Tests  1 passed (1)   (TASK56-02)
Test Files  1 passed (1)   Tests  4 passed (4)   (TASK56-10/11/12; TASK56-11 has two cases)

$ npx --no-install vitest run apps/server --no-color          (after restores + probes)
Test Files  6 passed (6)
     Tests  77 passed (77)

$ npm run typecheck -w @blanco/server                         (exit 0)
$ npx --no-install eslint apps/server --max-warnings 0        (exit 0)
$ npx --no-install prettier --check apps/server               (all matched)
```

README startup, run in the scratch copy on a free port:

```text
$ DATABASE_URL=memory:// DEMO_IDENTITY_ENABLED=1 PORT=8787 npm start -w @blanco/server
$ curl http://127.0.0.1:8787/api/v1/health
HTTP 200 {"status":"ok"}
```

The server was stopped afterwards; port 8787 is closed. The existing S3 cases
(`recovery.test.ts`), `submit.test.ts` and `regressions.test.ts` all pass.

### Probe and revert evidence

Each revert below was applied alone in the scratch copy and restored immediately. The committed
test and the independent probe both failed in every row; both pass on the unmodified tree.

| Fix reverted                                                                                     | Committed result                                                                                   | Independent result                                              |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `ws.ts`: drop the same-epoch restoration detection (`findLast(commit.seq > cursor && restored)`) | TASK56-02 failed at `reopened.frames.slice(1)` vs the live frames; the reconnect saw a raw commit. | Failed: reconnect no longer matched the live reset-only frames. |
| `submit.ts`: write the checkpoint before `durableMatches` instead of after                       | TASK56-10 failed: state during verification returned 200, expected 404.                            | Failed at the same `during.status` assertion.                   |
| `undo.ts`: make `edge.put` overlap edge text again (`paths: [… , ["texts"]]`)                    | Both TASK56-11 cases failed: `noop` where `applied` was expected.                                  | Both orders failed the same way.                                |
| `submit.ts`: drop `commit.seq !== seq + 1` from `durableMatches`                                 | TASK56-12 failed: the checkpoint advanced instead of staying at seq 0.                             | Failed at the same checkpoint assertion.                        |

### Independent TASK56-02 trace

Epoch 1, threshold 2: add `new` at seq 1, remove it at seq 2, observer synced through the
tombstone, undo the removal at seq 3.

```text
live observer frames: reset(epoch=1, seq=3), ready(epoch=1, seq=3)   (no commit)
state epoch=1 seq=3:  nodes ["new"], tombstones []
reconnect hello(epoch=1, since=2): welcome, reset(1,3), ready(1,3)   (same as live)
reconnect hello(epoch=1, since=3): welcome, ready(1,3)
follow-up commit at seq 4, reconnect since=2: welcome, reset, commit, ready (tail ops match live)
```

### Remaining

No new defect found in this pass. Real `@blanco/shared-client` integration, physical pruning,
TLS/WSS and abrupt PGlite process death remain outside this run, as before. The dedicated
tombstone-clearing wire operation is still a possible follow-up; the same-epoch reset path is
replayable by the current client contract.
