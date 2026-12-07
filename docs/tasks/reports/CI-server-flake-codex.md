# B-01 server startup under CPU contention

Reproduced and verified on `daf1d4a` on Friday (Linux, Node 26). The PR branch starts at `a040aa7`, which changes only `docs/tasks/POLISH-ROUND-1.md` from the tested base. Raw logs and reproduction scripts are in `/tmp/blanco-flake-evidence/`. The reproduction used the real health test in `~/prj/blanco-flake`. Vitest and five CPU-bound processes shared a single logical CPU. The HTTP server requested an ephemeral port. The checkout’s browser ports were 4593 and 4594.

## Reproduction and cause

```sh
VITEST_MAX_WORKERS=3 python3 /tmp/blanco-flake-evidence/load.py \
  node_modules/.bin/vitest run apps/server/src/server.test.ts -t 'health reports status only'
```

The unmodified test failed at `server.test.ts:127` with `HookTimeoutError: Hook timed out in 10000ms.` Teardown then failed at line 133 with `Cannot read properties of undefined (reading 'close')`. See `baseline.log`.

| Timed phase on the base                                       | Wall time |
| ------------------------------------------------------------- | --------: |
| PGlite construction to start of the readiness wait            |      2 ms |
| PGlite `waitReady`                                            | 12,061 ms |
| Application schema and storage initialization after readiness |    477 ms |
| Ajv schema loading and compilation                            |  1,093 ms |
| Rule creation and handler/gateway wiring                      |     18 ms |
| HTTP listen on the loopback interface                         |     18 ms |

The temporary phase probe let startup complete and got HTTP 200. The blank `memory://` database runs PostgreSQL’s `initdb` in WebAssembly to build its system catalogs. The health startup path does not load a board snapshot or start an application worker. A separate comparison in two cold Node processes under identical contention took 15,845 ms to open blank PostgreSQL and 4,040 ms to open a private database from its empty image. Both executed `SELECT 1`. See `baseline-timing.log`, `catalog.mjs` and `catalog.log`. These measurements reproduce the reported failure on Friday. The original CI job had no phase trace.

## Fix and audit

The Vitest server project prepares one empty PostgreSQL image per invocation in its own temporary directory. Each default test server opens an independent in-memory database from that image, applies the real application schema and listens on its own socket. Each isolated test file loads the image bytes and compiles its Ajv validators once. A two-database probe created a table in one and read a null relation in the other (`isolation.log`). The one-time catalog build still counts toward total run time, including for a filtered single server test. Explicitly injected stores and disk-backed restarts use their requested databases. Production still compiles its validators and opens the configured database normally. A geometry-only Vitest invocation ran its two tests in 276 ms.

The server skeleton, close-codes and submit suites now keep the startup promise until teardown can close the resulting server. Activity and comments use the same fixture for their file-level hooks. A deterministic regression begins teardown during startup, checks that the socket closes, and verifies that a rejected startup preserves the original error. The single recovery case that shares a database across a restart owns and closes it locally. Assets, text and presence already register cleanup after successful startup. The worker app has no test files or lifecycle hooks.

An intermediate image-only implementation still crossed the deadline twice during simultaneous full-suite and stress runs (10.55 s in one case). It reported the hook timeout cleanly. Sharing the validator compilation and image bytes removed that remaining per-server setup work.

## Verification

- The fix passed **30/30** independently launched health runs. Each invocation started a cold Vitest process and prepared its own image. Three lanes used CPUs 11, 12 and 13, with five competitors on each core. The reported health case, including its hooks, took 5.221–7.955 seconds (median 6.685, p95 7.890). See `accepted-runs.log`, `fixed-01.log` through `fixed-30.log` and `repeat.py`.
- `VITEST_MAX_WORKERS=3 taskset -c 0-7 npm run check` exited 0 while the stress lanes ran. Formatting, lint and typecheck passed. Vitest passed **1526 tests in 159 files**, including the pending/rejected startup regression. See `final-check.log`.
- All 13 code, configuration and test files on the PR branch match the SHA-256 hashes recorded during the gate.

## Review rework on d5741aa

All 18 direct in-memory constructions now use `emptyTestStorage()`: one each in asset-preview, assets, invites and order-key-catch-up, five in recovery, four in regressions and five in submit. Each exercises the real schema and SQL in its own copy. The server closes the store through its storage port on shutdown, including decorated ports. Failed fixture startup closes the supplied or allocated store before propagating the error. Two submit tests close their old server before allocating its replacement. The rejection regression checks that cleanup runs exactly once.

A scoped ESLint selector rejects the direct constructor with the literal `"memory://"` in server tests. On the reviewed commit, enabling this guard flagged all 18 sites (`review/lint-red.log`). The disk-backed restart tests continue to use their database directories.

### Three full checks under shared CPU contention

Friday ran `VITEST_MAX_WORKERS=3 npm run check` three times in sequence. Three continuously runnable CPU stress processes, the gate, Vitest workers and spawned servers all inherited CPUs 0, 2, 4 and 6 (four distinct physical cores). Each gate exited 0 with formatting, lint, typecheck and all **1,526 tests in 159 files** passing. Raw logs, timings and the harness are in `/tmp/blanco-flake-evidence/review/`.

An evidence-only Node preload timed the worker-side callback where Vitest enforces each deadline. It recorded the monotonic elapsed time, whether the callback was a hook or a test body, the source file and the actual timeout. The test-body counts match the Vitest totals for all server files in each run. The table shows maxima for callbacks using the default limits and their remaining time.

| Run | Gate time | Slowest 10 s hook (margin) | Slowest 15 s test body (margin) |
| --- | --------: | -------------------------: | ------------------------------: |
| 1   |   739.2 s |    1.657 s (8.343 s spare) |         5.520 s (9.480 s spare) |
| 2   |   443.7 s |    1.621 s (8.379 s spare) |         5.276 s (9.724 s spare) |
| 3   |   442.6 s |    1.771 s (8.229 s spare) |         5.140 s (9.860 s spare) |

- Slowest default-limit hook: `submit.test.ts` beforeEach for S2 submit pipeline > hard rule 9: the same submit twice commits once and replays the ack in run 3, 1.771 s (8.229 s spare) against its 10 s limit.
- Slowest default-limit test body: `recovery.test.ts` TASK56-05: restart uses a nonempty restored checkpoint at seq 0 in run 1, 5.520 s (9.480 s spare) against its 15 s limit.
- Slowest overall hook: `comments.test.ts` beforeAll in run 2, 2.052 s (27.948 s spare) against its 30 s limit.
  Relative to the usual 10 s limit, the margin would be +7.948 s.
- Slowest overall test body: `crash.test.ts` T-04 asset PUT: SIGKILL during the write leaves the asset pending and the retry completes it in run 1, 17.631 s (42.369 s spare) against its 60 s limit.
  Relative to the usual 15 s limit, the margin would be -2.631 s.
