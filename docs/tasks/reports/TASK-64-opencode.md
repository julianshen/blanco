# TASK-64: make the checkpoint/restart test independent of machine speed

## Result

Pass. The test is now bounded by recovery work rather than database startup. With eight CPU hogs
running, its measured body is 163 to 175 ms, and ten consecutive full `apps/server` suite runs
(75 tests each) passed. The timeout was not raised and no assertion was removed or softened.

## Files changed

- `apps/server/src/test-support.ts` adds `withRetainedStorage(base)`: a normal delegate whose
  `close()` is a no-op, so a server can shut down without closing a storage shared with the next
  server.
- `apps/server/src/recovery.test.ts` replaces the fresh temp directory and two PGlite startups
  with one in-memory PGlite created in `beforeAll` and closed in `afterAll`. The test still starts
  two servers, keeps `checkpointCommits: 2`, and keeps the exact commit sequence and every
  assertion.

No production source changed.

## Why the test was slow

Measured in this checkout:

```text
PGlite init, fresh temp directory:  ~755 ms
PGlite init, same directory again:   ~60 ms
PGlite init, memory://:             ~420-650 ms
```

The old test called `tempDatabase()` and started two servers against that directory, so it paid the
expensive first schema/startup cost inside the test body. Alone it was about 1.2-1.5 s; under the
load in a full check it crossed the default 5 s test timeout.

## Change in behaviour (none)

The restart is still a server restart: the first `RunningServer` is closed and a second
`startTestServer` is created with a new submit service and an empty in-memory room map, so it must
rebuild from the checkpoint and the stored tail. The only difference is that the PGlite instance
survives the server shutdown. The test still writes through the real PGlite storage, still checks:

- the checkpoint is written at seq 2 and its digest equals the canonical scene digest;
- replaying the checkpoint scene plus commits after seq 2 equals the scene after the removal and
  differs from the scene before it;
- the retried setup transaction replays the original ack; and
- resurrecting the deleted node is rejected with `DELETED`.

Disk close/reopen durability is still covered by the disk-restart test
“TASK56-05: restart uses a nonempty restored checkpoint at seq 0”, which uses a real temp
directory and a fresh `PgliteStorage`.

## Evidence

The specific test body was measured with Vitest's JSON reporter while eight `yes > /dev/null`
processes were running:

```text
run 1 test duration: 163ms
run 2 test duration: 171ms
run 3 test duration: 175ms
```

Ten consecutive full server suites under the same eight hogs:

```text
run 1: pass (31s)  Tests 75 passed (75)
run 2: pass (31s)  Tests 75 passed (75)
run 3: pass (37s)  Tests 75 passed (75)
run 4: pass (31s)  Tests 75 passed (75)
run 5: pass (30s)  Tests 75 passed (75)
run 6: pass (34s)  Tests 75 passed (75)
run 7: pass (35s)  Tests 75 passed (75)
run 8: pass (26s)  Tests 75 passed (75)
run 9: pass (38s)  Tests 75 passed (75)
run 10: pass (31s) Tests 75 passed (75)
failures=0
```

The machine also had unrelated external load during these runs (full suite alone was ~16 s; under
the hogs it took 26-38 s). The scoped static checks pass:

```text
$ npm run typecheck -w @blanco/server                  (exit 0)
$ npx eslint apps/server/src/recovery.test.ts apps/server/src/test-support.ts --max-warnings 0
(exit 0)
$ npx prettier --check apps/server/src/recovery.test.ts apps/server/src/test-support.ts
All matched files use Prettier code style!
```

## Mutations: the shortened test still fails

Applied and restored one at a time in a scratch copy outside the repository.

| Mutation                                                                   | Result                                                                                                        |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `buildCheckpoint` writes 64 zero hex characters instead of the digest      | Fails: the checkpoint never advances past seq 0. `AssertionError: expected +0 to be 2` at the seq check.      |
| `ensureRoom` skips every commit after the checkpoint during reconstruction | Fails: the restored room lacks the tail tombstone, so resurrection returns `VALIDATION` instead of `DELETED`. |

Both failures are the intended assertions, not timeouts.

## Not verified

- A whole-repository `npm run check` under load was not used as evidence because TASK-61 was
  changing `apps/server`, `packages/model` and `packages/shared-client` concurrently; the subject
  here is the server suite, which passed ten consecutive runs.
- The test still exercises PGlite as storage; only its process-level close/reopen is delegated to
  the disk-restart test.
