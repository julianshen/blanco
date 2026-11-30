# TASK-51 verification fixes

## Changes and regression evidence

| Finding   | Fix and regression                                                                                                                                                                                                                                                                                                                                                                       |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TASK51-01 | The outer reject uses the submitted transaction ID, and the problem keeps the server request ID. The test aborts the real PGlite transaction after its SQL writes, checks head and all affected rows, and retries the identical frame. The pre-fix reject carried the request UUID.                                                                                                      |
| TASK51-02 | Wrong epoch, ahead base and missing or rejected dependencies use the permanent receipt path after authorization. The test advances head and accepts a previously missing dependency, then checks exact stored rejects and `ID_REUSE` for changed bodies. Before the fix the ahead-base retry committed.                                                                                  |
| TASK51-03 | A commit-table or receipt-table uniqueness conflict rereads the transaction receipt after rollback. The wire test injects a durable winner before the second real SQL write and exercises identical, different-digest, different-actor and no-matching-receipt cases. The matching case originally returned `UNAVAILABLE`; a sequence conflict without a receipt remains retryable.      |
| TASK51-04 | Catch-up reads, ordered prefix delivery, room join and live commit publication share the board lock. The two raw socket regressions hold the board read or the commit read while a writer arrives. Before the fix the joining peer saw `welcome(0), commit(1), ready(0), commit(2)` or missed commit 1. Both now see `welcome(0), ready(0), commit(1), commit(2)` under these schedules. |
| TASK51-05 | The second authorized actor submits the identical original transaction body. A temporary mutation removing only the actor comparison produced an ACK where the strengthened test required `ID_REUSE`.                                                                                                                                                                                    |
| TASK51-06 | Removed submit and gateway test callbacks. The original no-hook assertion failed against the old source. The durability tests use a storage decorator and a test-side PGlite spy. The deferred-leak negative control injects a real delayed WebSocket send through a transport spy and still proves the isolation recorder catches the frame.                                            |
| TASK51-07 | The historical fixture is an actual committed uninstalled type with opaque props and text. A core submit succeeds alongside it, and the test reconstructs the canonical scene from catch-up after restart. Removing unknown nodes from replay in a temporary copy failed the regression.                                                                                                 |

The durability test holds the database transaction after it executes the writes and checks
that neither socket sees a commit or ACK until release. The concurrent-retry test waits for the
second raw submit to reach the server while the first holds the room lock, then compares exact
ACKs and the stored receipt. The restart test also compares the full original ACK.

## Files

- `apps/server/src/submit.ts` correlates failures, persists terminal precondition rejections and
  delivers live commits under the room lock.
- `apps/server/src/storage.ts` handles both receipt and commit uniqueness conflicts.
- `apps/server/src/ws.ts` establishes the catch-up boundary under the shared lock, then switches
  to live delivery.
- `apps/server/src/server.ts` removes test-only options from startup.
- `apps/server/src/test-support.ts` removes the old production-hook wiring from the test harness.
- `apps/server/src/submit.test.ts` adds the wire and SQL regressions and removes completed frame
  recorders.
- `apps/server/src/server.test.ts` keeps the deferred cross-room negative control with test-side
  transport interception.

No dependency, public contract or wire schema changed.

## Commands

- Before implementation, the scoped TASK51 filter reported `9 failed | 2 passed | 14 skipped
(25)`. The two test-only gaps, actor identity and historical unknown data, separately failed
  under their matching mutations.
- `npx vitest run apps/server/src --maxWorkers=3 --no-color` reported `Test Files 3 passed (3)`
  and `Tests 48 passed (48)`.
- `npm run typecheck -w @blanco/server`, `npx eslint apps/server --max-warnings 0` and
  `npx prettier --check apps/server` passed. The prototype spies use explicit `Reflect.get`
  type arguments. The first root check had reported three unnecessary assertions in those
  lookups. The revised source uses no suppressions.

The requested `npm run check` exited 0 with loopback access. Formatting, root ESLint and every
workspace typecheck passed. The final test output was:

```text
Test Files  93 passed (93)
     Tests  1085 passed (1085)
  Duration  15.90s
```

## Server conformance mutations

The final tests were run under one mutation at a time in `/tmp/blanco-t51-fixes.xlwuJ7` using
`npx vitest run apps/server/src/submit.test.ts --no-color -t '<test name substring>'`.

| Hard rule                           | Mutation and observed failure                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 8, durable confirmation             | Move broadcast before the storage call. The transaction-hold test reported `expected [ 'commit' ] to deeply equal []`.               |
| 9, one effect and one receipt       | Replace matching receipt replay with `ID_REUSE`. The sequential raw test reported `expected [ 'reject' ] to deeply equal [ 'ack' ]`. |
| 10, authoritative domain validation | Disable hard WIP in the server rules. The raw `field.set` test reported `expected [ 'commit', 'ack' ] to deeply equal [ 'reject' ]`. |

## Remaining scope

The real shared-client reconnect E2E remains deferred to S5. SQL uniqueness was tested with a
durable winner injected between the receipt read and the losing write in a single PGlite
instance. Multi-process deployment was outside this task.
