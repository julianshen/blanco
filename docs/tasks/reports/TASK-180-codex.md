# TASK-180 — Export notice and shared-server startup

## X-14 export notice

The test now waits for the call to `scrollIntoView({ block: "nearest" })`. The original problem, preview-only, and Download assertions remain. There is no change to the dialog.

At base `462d2f0`, a scratch copy held the notice effect’s scroll behind a promise. The test released it immediately after `findByText` resolved. That put the notice in the DOM one microtask before the scroll. The original assertion observed zero calls. The corrected assertion passed under the same ordering. Removing the scroll from the dialog failed the corrected assertion with zero calls. This reproduces the ordering underlying the failure without establishing the exact scheduling in CI run 50968827880. See `ordering-red.log`, `ordering-green.log`, `removed-scroll.log` and `x14.py` in `/tmp/blanco-task180-evidence/`.

The entire export-dialog file passed in 50 consecutive fresh Vitest processes under six CPU-bound processes (150 tests, `export-50.log`). A search for assertions after asynchronous text and role queries in `apps/demo/src` and `packages/react/src` found no other clear instance. In the export preview-size cases the size, warning and button state come from the same render. Offline Update and the selection bar’s colour and frame cases assert synchronous click handlers. The notification and phone history cases check the rendered status or action itself. Outline camera movement, dialog autofocus, focus restoration and Copy error delivery already wait for their respective effects.

## B-01 startup measurements

The fixture starts the backend and Vite concurrently. A temporary instrumented checkout timestamped entry to and resolution of PGlite’s readiness wait, the end of storage initialization, and both children’s real listening messages. The idle sample used three fresh fixtures per version with no added stress. The loaded sample used 20 fresh fixtures per version on the same Mac with six `yes` processes sharing the scheduler. Both measurements use Node 26 and include the actual fixture and server entry points. Absolute times depend on host activity. Raw observations and the harness are in `{base,fixed}-{idle,load}.jsonl` and `bench.py`.

| Version and load | Launches | Spawn to DB wait | DB wait | Schema and remaining storage init | Storage ready to backend listen | Backend total median / max | Vite listen median / max |
| ---------------- | -------: | ---------------: | ------: | --------------------------------: | ------------------------------: | -------------------------: | -----------------------: |
| Base, idle       |        3 |              334 |   1,273 |                                64 |                              86 |              2,065 / 2,150 |                198 / 344 |
| Prepared, idle   |        3 |              340 |     297 |                               188 |                             124 |                973 / 1,044 |                220 / 249 |
| Base, loaded     |       20 |              634 |   2,904 |                               145 |                             212 |              3,806 / 5,136 |                411 / 656 |
| Prepared, loaded |       20 |              540 |     550 |                               411 |                             259 |              1,814 / 2,424 |                411 / 604 |

All times are milliseconds. Phase columns are medians of individual intervals. The totals measure spawn to readiness and exclude preparing the private copy. Including the private copy and port allocation, the loaded complete-fixture median / max fell from 3,811 / 5,144 ms to 2,381 / 3,098 ms (`*-bench.log`). This Mac did not reproduce the historical 20-second deadline. Cold PGlite initialization was the largest measured delay on base, consistent with the earlier server-unit-test profile. The historical failures captured no child output, so their precise cause remains unknown.

## Database lifetime and process cleanup

Playwright global setup creates and closes one pristine on-disk PGlite cluster per suite. Before its first boot each fixture copies that cluster to its own directory, requesting a filesystem clone when available. The backend applies its real schema. Restart reopens the same private directory. The special asset-store backend also gets a private copy. The collaboration performance config uses the same setup. PGlite is a demo development dependency. Production entry points, storage, schema and deadlines are unchanged.

In `isolation.log` the template has no `boards` table. Backend A created that table. A probe row written to its database survived stop/start; B created its own `boards` table and had no probe table. Suite teardown owns any fixture directories left by an interrupted worker.

The ready check identifies the backend or demo, the deadline and captured stdout/stderr, explicitly identifying empty output. A new test starts a real Node child that writes a diagnostic and never announces readiness. With a 1,500 ms injected deadline the helper reports the name, time and diagnostic. The test verifies the PID already returns ESRCH when the failure reaches the caller. The normal limit remains 20,000 ms. A closed worker IPC channel also stops its child.

The forced startup failure removed the fixture directory and both PIDs on base and branch. Forcibly terminating the worker on base left its temporary fixture directory. On the branch, the directory belonged to the suite. In a real Playwright SIGINT during launch, the runner exited 130, global teardown removed the suite directory, and both recorded PIDs disappeared. An initial probe sampled PIDs only at runner exit and saw one child still exiting; the follow-up observed termination within 1.50 seconds. See `{base,fixed}-{failed,interrupted}.log`, `pw-interrupt-immediate.log` and `pw-interrupt.log`.

## Verification

At `6885ee42813432229629ee779012681103468f38`, `npm run check` passed 1,821 tests in 200 files. The default browser suite passed 658/658. Three consecutive full shared runs each passed 39/39 and three consecutive full offline runs each passed 11/11. No launch failed in either series. The suites ran one at a time with zero retries after checking port 4173. The first line of each log is the tested SHA. See `check.log`, `default.log`, `shared-{1,2,3}.log` and `offline-{1,2,3}.log`. This report is the only change after that verification.

During development, the first scratch benchmark omitted the server workspace’s nested dependencies and failed to resolve Ajv; it was discarded before collecting samples. The first offline package-add command lacked cached package metadata. Resolving the existing locked PGlite version succeeded. An initial typecheck rejected nullable child output streams. Targeted lint and the first workspace check identified a test-boundary filename, an unbound Node global and a void-expression shorthand. The corrected test files passed typecheck and lint in the release gate. Logs include `bench-harness-error.log`, `type.log`, `lint-focused.log` and `check-lint-failure.log`. The deliberately failing scroll mutation, forced ordering and interruption probes are described above.
