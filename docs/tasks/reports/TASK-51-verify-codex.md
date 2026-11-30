# TASK-51 verification

## Verdict

**Fail.** The normal one-process submit path, server-side revalidation and SQL rollback worked.
Four protocol failures remain. A rollback reject carries the wrong transaction ID, a permanent
rejection can later turn into a commit, a durable uniqueness conflict does not replay its winner,
and a reconnect racing a submit can miss a committed sequence. Production handlers also retain
test-only callbacks.

## Done-check output

I reproduced the existing suite before reading the implementation diff. The temporary snapshot
was `/tmp/blanco-t51.yRYnaJ`. The first run could not resolve the server-local Ajv installation
after copying the root modules. An offline install from the copied lockfile added four packages.
I then ran the same suite with loopback access and inspected the diff after it passed.

| Command in the copy                                              | Output                                             |
| ---------------------------------------------------------------- | -------------------------------------------------- |
| `npx vitest run apps/server/src --maxWorkers=3`                  | `Test Files 3 passed (3)`, `Tests 38 passed (38)`. |
| `npm run typecheck -w @blanco/server`                            | `tsc --noEmit -p tsconfig.json`, exit 0.           |
| `npx eslint apps/server --max-warnings 0`                        | Exit 0, no diagnostics.                            |
| `npx prettier --check apps/server`                               | `All matched files use Prettier code style!`       |
| `npx vitest run apps/server/src/verify-codex.test.ts --no-color` | Reviewer-only probes, `5 failed                    | 4 passed (9)`. The five failures correspond to TASK51-01 through TASK51-04, with two schedules for TASK51-04. |

The raw probes and mutation logs are in the copy. They used direct JSON WebSocket messages, real
loopback sockets and PGlite. Only this report was written in the checkout.

## Invariant coverage

Line references in this table are relative to `apps/server/src/`. Reviewer probes were kept in the
copy's `verify-codex.test.ts`.

| Invariant                                                       | Existing coverage and independent check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Can it fail?                                                                                                                                                                       |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Same ID, same payload, sequential, concurrent and after restart | `submit.test.ts:100` “hard rule 9: the same submit twice commits once and replays the ack”; `:118` “hard rule 9: a concurrent retry waits for the lock and replays the winner”; `:310` “keeps unknown plugin data through replay and restart” checks an ACK after restart. The reviewer held real SQL open until the second submit entered, then checked identical ACKs for both sockets, a sequential retry and a restart retry. All three room sockets saw exactly one commit. The board had one commit and one receipt under the unique receipt key. Another board independently accepted the same ID. | Yes. Replacing receipt replay with `ID_REUSE` failed the sequential test. The existing concurrent test lacks the database barrier and the restart test checks only the frame type. |
| Different content or actor                                      | `submit.test.ts:387` “hard rule 9: different content or another actor under the same id is ID_REUSE”. The reviewer sent a different body from the original actor and the exact original body from a different authorized actor. Both got `ID_REUSE`.                                                                                                                                                                                                                                                                                                                                                      | Body check is direct. The actor-only mutant survived the existing test and failed the independent probe. See TASK51-05.                                                            |
| Permanent and retryable receipts, unique-key fallback           | `submit.test.ts:527` “hard rule 9: a non-retryable reject is replayed and a different digest is ID_REUSE” covers a rule-pipeline rejection. No shipped test makes a permanent precondition failure become otherwise valid, or induces a SQL uniqueness conflict after the receipt lookup.                                                                                                                                                                                                                                                                                                                 | Both independent cases failed. See TASK51-02 and TASK51-03.                                                                                                                        |
| Durability and rollback                                         | `submit.test.ts:231` “does not acknowledge or broadcast until the database commit is released”; `:267` “a failed write rejects retryably and leaves the board unchanged”. The reviewer held the real PGlite callback after writes, checked silence on the submitter, retry socket and observer, and released it. A separate rollback after writes left head at 0 and no commits, receipts, audit or outbox rows. The identical retry committed once and created one audit and outbox row.                                                                                                                 | Both early-publish mutations were caught. The rollback result has the wrong transaction ID, which the shipped test omits. See TASK51-01.                                           |
| Live role, Kanban final rules and unowned shape                 | `submit.test.ts:156` “rejects non-members and viewers before any effect” sends a viewer submit. `:195` “rejects a raw field.set that breaks a kanban domain rule” confirms hard WIP. Independently, viewer and commenter got `PERMISSION_DENIED`, an editor demoted to commenter while waiting was rechecked, and a shape-only `table.entity` add returned `RULE_VIOLATION` with `Missing node rules for table.entity`.                                                                                                                                                                                   | Mutations defeated by the Kanban, node-owner and live-membership probes. The non-member portion of the shipped test title has no submit assertion.                                 |
| Protocol limits, ahead base and wrong epoch                     | `submit.test.ts:178` “rejects baseSeq ahead of head and a wrong epoch”; `:476` “arch p18: 101 operations are refused before any effect”; `regressions.test.ts:286` “TASK49-06: the WebSocket frame limit follows LIMITS.frameBytes”. The reviewer used 101 otherwise valid adds and a valid submit padded to 512 KiB plus one byte, getting `VALIDATION` and `TOO_LARGE` respectively, with no commits.                                                                                                                                                                                                   | Removing the epoch check and admitting one extra byte both failed existing tests.                                                                                                  |
| Ordering, reconnect and tombstones                              | `submit.test.ts:418` “ordering: two editors see the same contiguous sequence”; `:452` “C-05: a tombstoned object cannot be resurrected”. Already-connected editors saw `[1, 2]`. After a restart, the reviewer tried both a recreate and a field write to the deleted ID. Both got `DELETED`. The reconnect schedules failed separately.                                                                                                                                                                                                                                                                  | Removing the tombstone predicate failed the existing test. The existing ordering test covers sockets already joined.                                                               |
| Unknown plugin data                                             | `submit.test.ts:310` “keeps unknown plugin data through replay and restart”. The author fixture uses a known type. Independently, I seeded a historical record of unknown type with nested props, Unicode and text, then submitted core edits and reconstructed the board from catch-up after restart. Canonical scene bytes matched the original opaque record. A direct edit to the unknown node was refused.                                                                                                                                                                                           | Independent equality check passes. The existing case cannot detect dropping an unknown-type record. See TASK51-07.                                                                 |
| Text and S2 capabilities                                        | `submit.test.ts:565` “S2: text.edit is rejected until the S4 text engine and richTextMerge are advertised”; `:504` “welcome advertises only the S2 capabilities”; `regressions.test.ts:316` “TASK49-08: a board advertises only the capabilities S2 implements”. Welcome and HTTP advertise exactly `offlineQueue`. The reviewer committed and replayed `text.replaceIf` with Unicode.                                                                                                                                                                                                                    | Adding `richTextMerge` failed the welcome test. The real shared-client integration remains S5.                                                                                     |
| Startup trust boundary and production hooks                     | `rules.ts:1` imports core and the eight in-scope plugin rules packages and builds the set once in `server.ts:72`. Scoped ESLint passed. The default server omits the optional test callbacks, but their invocation remains in the submit and reject paths.                                                                                                                                                                                                                                                                                                                                                | Static inspection. See TASK51-06.                                                                                                                                                  |

## Mutants

I changed one branch at a time in the copy and restored its original bytes before the next
mutation. The commands were `npx vitest run apps/server/src/<test-file> --no-color -t '<test name or
unique substring>'`. The script in the copy records the precise selectors and output.

| Mutation                                              | Result and failing evidence                                                                                                                                                                                                           |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Send an ACK before awaiting the submit service        | **Killed.** Existing durability test: `expected [ 'ack', 'commit' ] to deeply equal [ 'commit', 'ack' ]`. The independent PGlite hold failed before release with `expected [ { t: 'ack', txnId: 'same', …(3) } ] to deeply equal []`. |
| Broadcast a commit before awaiting the submit service | **Killed.** The PGlite hold failed before release with `expected [ { t: 'commit', seq: 1, …(5) }, …(1) ] to deeply equal []`.                                                                                                         |
| Reuse membership read before the room lock            | **Killed.** The demoted-editor probe received an ACK under `revoked` where it required a permission rejection.                                                                                                                        |
| Replace the stored receipt response with `ID_REUSE`   | **Killed.** Sequential retry: `expected [ 'reject' ] to deeply equal [ 'ack' ]`.                                                                                                                                                      |
| Remove actor comparison and keep digest comparison    | **Survived** the existing combined actor/content test: `1 passed`. **Killed** by sending the original bytes as the other actor: `expected { t: 'ack', … } to match object { t: 'reject', … }`.                                        |
| Disable Kanban hard WIP at server startup             | **Killed.** Raw field test: `expected [ 'commit', 'ack' ] to deeply equal [ 'reject' ]`.                                                                                                                                              |
| Ignore the submitted epoch                            | **Killed.** Ahead/wrong epoch test: `expected [ 'commit', 'ack' ] to deeply equal [ 'reject' ]`.                                                                                                                                      |
| Allow one extra frame byte                            | **Killed.** TASK49-06: `expected 'pong' to be 'error'`.                                                                                                                                                                               |
| Disable the tombstone predicate                       | **Killed.** C-05: `expected [ 'commit', 'ack' ] to deeply equal [ 'reject' ]`.                                                                                                                                                        |
| Advertise `richTextMerge`                             | **Killed.** The pinned welcome capability assertion failed.                                                                                                                                                                           |
| Make TASK-55's node owner lookup optional             | **Killed.** Independent raw submit: `expected { t: 'ack', txnId: 'orphan', … } to match object { t: 'reject', txnId: 'orphan', … }`.                                                                                                  |

The mutation evidence covers the positive durability path (hard rule 8), happy-path deduplication
(hard rule 9) and trusted revalidation (hard rule 10). The failure and recovery cases below keep
the server conformance rows from being complete.

## Defects

### TASK51-01 — High — The client cannot correlate a retryable commit reject

After SQL wrote the commit, receipt, audit, outbox and head inside the real transaction, the
probe threw before PGlite could commit. The socket received a retryable `UNAVAILABLE`, but
`reject.txnId` was the server's generated request UUID for both IDs. The submitted ID was
`rollback-id`. The database and projection remained usable. An explicit resend under
`rollback-id` produced the first commit at sequence 1.

`retryable(requestId)` uses the request ID as the outer transaction ID. The shared adapter looks
up `pending.get(frame.txnId)` and returns immediately when no matching entry exists, so this
frame does not drive its retry path. Pass the original transaction ID separately and assert both
IDs in the rollback test. Keep the assertion that the same ID can retry after rollback. See
[submit.ts:118](../../../apps/server/src/submit.ts#L118),
[submit.ts:351](../../../apps/server/src/submit.ts#L351) and
[shared-adapter.ts:972](../../../packages/shared-client/src/shared-adapter.ts#L972).

### TASK51-02 — High — A permanent precondition reject can later commit

At head 0, submit `too-soon` with `baseSeq=1`. The response is `CONFLICT` with
`retryable:false`, and there is no receipt. Advance head to 1 using another transaction, then
repeat the exact original frame. It returns an ACK at sequence 2. That changes an already
terminal outcome under the same ID and digest. The ahead-base, wrong-epoch and dependency
branches return before the helper that records permanent rejections.

For a request that is authorized for the room, persist terminal transaction rejections through
the receipt helper and replay their stored frames. Where the coordinator intends a precondition
to be transient, make it explicitly retryable. Keep authorization ahead of receipt lookup. Add
the head-advance retry test and assert that a changed body under the rejected ID gets
`ID_REUSE`. See [submit.ts:186](../../../apps/server/src/submit.ts#L186) and
[submit.ts:266](../../../apps/server/src/submit.ts#L266).

### TASK51-03 — Medium — A durable uniqueness race misses the winner's receipt

The reviewer injected a durable winner after the submit service's receipt lookup by calling
the real PGlite `commit(input)` through a storage decorator, then presenting the same input to
the real commit path a second time. The first call persisted exactly one commit and one accepted
receipt. The second raised `23505 commits_pkey`, and the raw submit received retryable
`UNAVAILABLE` instead of the original ACK. This forces R-18's fallback branch without requiring
a second server process.

The first possible collision is the `commits` insert. The catch recognizes only collisions on
`receipts`. On a relevant uniqueness conflict, re-read the scoped receipt after rollback and
apply the same actor/digest comparison. A sequence conflict without a receipt can remain
retryable. Test the real SQL conflict for identical and mismatching tuples and ensure the losing
path publishes no commit. See [storage.ts:247](../../../apps/server/src/storage.ts#L247),
[storage.ts:484](../../../apps/server/src/storage.ts#L484) and
[storage.ts:568](../../../apps/server/src/storage.ts#L568).

### TASK51-04 — High — Reconnect catch-up can miss a live commit

With an existing editor connected, pause a joining socket just after its catch-up read has
captured an empty list. Commit sequence 1 on the existing editor, then release the joining
socket and commit sequence 2. The joining socket saw `[2]`, leaving a gap. With the pause instead
after the board read, the joining socket received `welcome(head=0), commit(seq=1), ready(seq=0)`.
Both schedules hold a storage return value, leaving the production WS handler unchanged.

Establish catch-up reads and the subscription cutover against the same board sequence boundary.
Serialize the handoff and commit publication on that boundary, or buffer the live tail while
reading the prefix and deduplicate it before delivering in order. Verify both schedules. This
applies to raw incremental reconnect, independently of the S5 shared-adapter test. See
[ws.ts:155](../../../apps/server/src/ws.ts#L155),
[ws.ts:208](../../../apps/server/src/ws.ts#L208) and
[sync-and-server.md:28](../../specs/sync-and-server.md#L28).

### TASK51-05 — Medium — The actor-isolation test can pass without actor isolation

The existing test changes the actor and increments `baseSeq`, so its second actor also has a
different digest. Dropping the actor comparison leaves the existing test green. Send the
original transaction body unchanged through the other actor's separately authorized socket.
The current implementation passed the corrected probe, and the actor-check mutant returned an
ACK. See [submit.test.ts:387](../../../apps/server/src/submit.test.ts#L387).

### TASK51-06 — Medium — Production handlers contain test-only callbacks

S2 adds `SubmitHooks` and awaits `beforeCommit` and `afterCommit` inside the production critical
section. The existing S1 gateway hook still runs inside the S2 reject handler, where it receives
a callback that can send the frame to other rooms. The default entry point omits these options.
The callbacks still violate this review's production-handler constraint.

Remove the new submit hooks and hold or abort transactions through a test-side `StoragePort`
decorator or a PGlite boundary spy. Move the inherited cross-room negative control to a temporary
mutation or a test-side transport stub. See [server.ts:28](../../../apps/server/src/server.ts#L28),
[submit.ts:323](../../../apps/server/src/submit.ts#L323) and
[ws.ts:212](../../../apps/server/src/ws.ts#L212).

### TASK51-07 — Low — The unknown-plugin regression uses a known shape

The checked-in test adds `core.rect` and compares its extra text key after restart. That covers
opaque data on a recognized shape. Use a real historical commit of an uninstalled type with
opaque props and text, then perform an unrelated wire commit and compare the reconstructed
canonical scene after restarting. The independent test passed that scenario. See
[submit.test.ts:310](../../../apps/server/src/submit.test.ts#L310).

## Rule violations

- TASK51-06 covers the production test-only hooks. The rules imports stay within core and the
  eight approved pure plugin entries. The lockfile records existing approved workspace
  dependencies. No schema or boundary-policy change is part of the S2 diff.
- The brief specifies receipt reads before and inside the room lock. The code performs the live
  permission checks at both points and reads the receipt once under the lock. That serializes
  even completed retries, but it does not explain either receipt correctness failure above.
- The two author contract problems concerning the real adapter are addressed by the S5 sequencing
  ruling. The unsupported text engine, asset, presence, history and restore capabilities are
  omitted from the advertised list.

## Not checked

The real shared-client reconnect E2E is deferred to S5 by the ruling. I exercised SQL uniqueness
and rollback in one process, without testing multi-process PGlite or intentionally killing the
process during a disk write. No physical device, TLS/WSS, later server phase or full root check
was run.

## Re-verify (OpenCode)

Verifier: opencode, independent of both the finding and the fix. The work ran in a copy at
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t51-verify`. For each finding I ran its
regression on the current code, reverted only that fix in the copy, reran the regression and
observed it fail, then restored the file (`cmp` confirmed). Only this report was written in the
checkout. Port 8787 was free for the README startup check.

**Overall verdict: Pass.** All seven findings are closed on the current `apps/server`. The
regressions are not vacuous: each one fails when its own fix is reverted. Production handlers
contain no test-only callbacks, and the README startup serves health and demo sessions.

### Per-finding verdicts

| Finding   | Verdict  | Current-code probe and revert result                                                                                                                                                                                                                                                                                                                                                    |
| --------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TASK51-01 | **Pass** | `TASK51-01` passes: the aborted transaction rejects with `txnId` equal to the submitted `rollback-id`, the problem keeps a different request id, the database rows are empty, and the identical retry reaches seq 1. Reverting `retryable()` to use `input.requestId` as the outer id fails the `txnId` assertion.                                                                      |
| TASK51-02 | **Pass** | `TASK51-02` passes: wrong epoch, ahead base, missing dependency and rejected dependency each store a non-retryable receipt and replay the exact frame after head and dependencies advance; a changed body under the id is `ID_REUSE`. Reverting the three branches to direct `rejection()` calls fails on the retry frame.                                                              |
| TASK51-03 | **Pass** | All four `TASK51-03` cases pass: a durable commits conflict with the same tuple replays the winner's ACK, other content/actor gives `ID_REUSE`, and a sequence conflict without a receipt stays retryable with no receipt. Reverting `isCommitConflict` to receipt-only conflicts fails three cases (the different-id case still retries).                                              |
| TASK51-04 | **Pass** | Both `TASK51-04` schedules pass with `welcome(0), ready(0), commit(1), commit(2)` and no gap or duplicate. Removing the `withRoomLock` wrapper around the hello catch-up fails both schedules.                                                                                                                                                                                          |
| TASK51-05 | **Pass** | The strengthened “different content or another actor” test sends the identical original body through Yuki's socket and gets `ID_REUSE`. Dropping the `prior.actorId` comparison makes that probe return an ACK and fails the test.                                                                                                                                                      |
| TASK51-06 | **Pass** | An independent scan of `server.ts`, `submit.ts` and `ws.ts` finds none of `SubmitHooks`, `WebSocketTestHooks`, `submitHooks`, `wsHooks`, `onRejectedSubmit`, `beforeCommit`, `afterCommit` or `deliverToOtherRooms`; the source test passes. The test harness uses storage decorators and PGlite spies. Reintroducing a `SubmitHooks`/`beforeCommit` declaration fails the source test. |
| TASK51-07 | **Pass** | `TASK51-07` seeds a real committed `missing.plugin.node` with opaque props and text, makes unrelated core commits, restarts, and compares the canonical scene reconstructed from catch-up. Direct edits and a resurrection remain refused. Making catch-up skip that unknown commit fails the sequence assertion.                                                                       |

### Commands

| Command                                                                                            | Result                             |
| -------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `npx vitest run apps/server/src --maxWorkers=3 --no-color`                                         | 3 files, 48 tests passed (13.7 s). |
| `npx vitest run apps/server/src/submit.test.ts -t 'TASK51-0' --no-color`                           | 10 passed, 15 skipped.             |
| `npx vitest run apps/server/src/submit.test.ts -t 'different content or another actor' --no-color` | 1 passed, 24 skipped.              |
| `npm run typecheck -w @blanco/server`                                                              | Exit 0.                            |
| `npx eslint apps/server --max-warnings 0`                                                          | Exit 0, no diagnostics.            |
| `npx prettier --check apps/server`                                                                 | All matched files formatted.       |

### README startup

`DATABASE_URL=memory:// DEMO_IDENTITY_ENABLED=1 PORT=8787 npm start -w @blanco/server` listened on
`http://127.0.0.1:8787`; `GET /api/v1/health` returned `{"status":"ok"}` and
`POST /api/v1/demo/sessions` with `{"identity":"ian"}` returned an Ian bearer token. The process was
stopped and port 8787 was free afterwards.

### Observations, outside the seven

- `apps/server/README.md:75` still says “`submit` is rejected with `UNAVAILABLE` until S2 and is
  never acknowledged.” S2 now accepts, acknowledges and broadcasts submits; the sentence is stale
  documentation, not a regression in the fixed paths.
- The S5 shared-client reconnect E2E and multi-process uniqueness remain outside this re-check, as
  ruled.

### Revert results

| Finding   | Reverted fix                                                      | Regression result                                                              |
| --------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| TASK51-01 | `retryable()` outer id from `input.txn.id` to `input.requestId`.  | 1 failed, 24 skipped, at `rejection.txnId`.                                    |
| TASK51-02 | Epoch/base/dependency branches bypass the receipt-storing helper. | 1 failed, 24 skipped, at the replay frame comparison.                          |
| TASK51-03 | `isCommitConflict()` reduced to receipt conflicts only.           | 3 failed, 1 passed, 21 skipped; only the different-id retryable case survived. |
| TASK51-04 | Hello catch-up executed outside `withRoomLock`.                   | 2 failed, 23 skipped; both schedules.                                          |
| TASK51-05 | Prior-receipt check compares digest but not actor.                | 1 failed, 24 skipped, on the other-actor ACK.                                  |
| TASK51-06 | `SubmitHooks`/`beforeCommit` reintroduced in `submit.ts`.         | 1 failed, 24 skipped, on the source scan.                                      |
| TASK51-07 | Catch-up skips a commit that adds `missing.plugin.node`.          | 1 failed, 24 skipped, at the `[1, 2, 3, 4]` sequence comparison.               |

All reverted files were restored; the full 48-test server suite passed again after restoration.
