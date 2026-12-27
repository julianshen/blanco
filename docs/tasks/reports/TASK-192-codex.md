# TASK-192 · R8-I browser test follow-ups

**Observed scope.** Base `c49a27737542f4fc01cc2a09251e227c1ce0e170`. Tested commit `4a82772311d622266cd7cf6d95b093ceea0f5e47` on `task/192`. Only five files under `apps/demo/e2e/` changed before this report. Evidence is in `/tmp/blanco-task192-evidence/`.

## Rack photo and Update

**Observed in source.** The new and ready cases arm the load listener before releasing the file. The test ignores the in-progress “Saving before reload…” text. The only accepted refusal is “Still waiting for a save or image upload. Keep this tab open and try again.” That path logs the deadline, finds the nonempty Rack `node.assets` submission, waits for its transaction ID in an ACK and presses Update once. Only a second refusal that arrives before the test timeout reaches and fails the load assertion. After loading, all three cases require a matching server commit and one photo in the reopened Rack inspector.

**Inferred timing.** With setup and two 15 s waits, a second deadline refusal would arrive at about 32 s. Playwright times out the test at 30 s before that refusal reaches the assertion.

**Observed controls.** A harness outside the checkout imported the actual test and released either the original PUT or an IndexedDB outbox writer when Update displayed its refusal at the 15 s deadline. The outbox case completed both PUTs before the deadline. No test limit was extended. Times below are Playwright per-test durations. Each row used a separate run.

| Condition                               | Base           | Final                                                      | Evidence                             |
| --------------------------------------- | -------------- | ---------------------------------------------------------- | ------------------------------------ |
| Original PUT held through deadline      | 30.0 s timeout | Passed in 18.9 s                                           | `red-put.log`, `final-put.log`       |
| Outbox writer held through deadline     | 30.0 s timeout | Passed in 18.3 s                                           | `red-outbox.log`, `final-outbox.log` |
| File release intercepted, no submission | Not run        | Failed as intended in 22.0 s at the matching ACK assertion | `final-never.log`                    |

**Observed ordering.** Both original tests timed out after a late ACK. Both fixed runs logged the refusal. For the PUT, the wire showed submit at 16.738 s and ACK at 16.784 s, then the worker activation request at 17.147 s. For the outbox, those times were 16.496, 16.508 and 16.893 s. The negative control had no submission or activation request.

**Observed intermediate results.** The first implementation (`9d49a73`) passed the two controlled delays in 19.2 s and 18.6 s and correctly failed the missing-submission control in 22.1 s (`fixed-*.log`). Its 30 ordinary repetitions passed once and failed on every run from 2 through 30. All 29 failures were at an extra assertion I added requiring the header to say Synced within 5 s after reload. Each read “Pending sync · 1 change” (`repeat-9d49a73.log`, `repeat-results/`). The focused run (`focus-rack.log`) was on `9d49a73`. All three Rack variants passed on `4a82772` in `offline.log`.

**Inferred limit.** The controlled delays establish two ways to reach the original timeout. They cannot identify which operation delayed the original CI run.

## Pending sync after a reload

**Observed.** On `360a95f`, all five R7-C shared Rack (new) runs without injected delay still showed “Pending sync · 1 change” at 25 s. Plain reload immediately after a sticky submission reproduced it in 5/5 runs and 4/4 native WebSocket controls. Four native Rack controls reached Synced in 32–41 ms without replay. One more timed out before reload (`pending-sync/summary.tsv`).

**Observed.** The server committed and ACKed each original Rack photo at sequence 2. After reload the client received the commit, then resubmitted the same transaction ID without `description`. The server rejected it with `ID_REUSE`. The 15 s `watchReceipts` timer triggered a reconnect and the same rejection. No replay received an ACK. Fresh connections recovered every committed photo and sticky. A separate Rack control still had the transaction in its outbox after three sends at 24 s (`pending-sync/rack-routed-6.jsonl`).

**Inferred.** This is a shared replay product bug outside TASK-192’s tests-only scope. IndexedDB restores the description on the record (`packages/local/src/pending-store.ts:152–164`), but ordinary replay reads it from the nested transaction (`packages/shared-client/src/shared-adapter.ts:451–457`). The changed payload fails the server’s receipt comparison (`apps/server/src/submit.ts:533–554`). The adapter ignores the rejection after seeing the commit and still requires an ACK to clear the entry (`shared-adapter.ts:821–842, 1315`). It may therefore remain pending indefinitely. Observation ended at 25 s.

**Observed test scope.** Because the header can stay pending despite a saved photo, final R7-C no longer checks the header. It verifies the matching server commit and the photo in the reopened Rack inspector.

## Other Update waits

**Observed in source.** All four load waits below are unchanged. Line numbers refer to `c49a277` in `apps/demo/e2e/photo-reload.test.ts`. Update starts its 15 s timer before saving and leaves it running through worker activation (`apps/demo/src/offline-reload.ts:117–144`). The shared reload fence awaits storage (`packages/shared-client/src/shared-adapter.ts:488–498`). Local Update drains the local worker and ordered writes (`packages/local/src/adapter.ts:630–640`, `apps/demo/src/index.tsx:479–486`).

| Wait             | Observed before the click                                                                                | Inferred risk of waiting for a load after refusal                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Refused PUT, 269 | Retry completes far enough to observe an ACK before the final Update.                                    | No held PUT at that point. Slow outbox finalization or worker activation could still prevent the load.          |
| 159              | Desktop checks optimistic attachment after retry. Phone dismisses. Both wait for Dismiss to disappear.   | A local write can still be draining, especially after retry. A slow save or worker switch could still time out. |
| 425              | The corrected scalar is visible. The test checks for an edit warning but does not await durable storage. | Yes. A delayed outbox write can outlast Update, and the edit-warning check does not catch that refusal.         |
| 546              | The failed photo was dismissed and its feedback removed after two refused PUTs.                          | The dismissed upload is no longer pending. A worker switch could still miss the deadline.                       |

**Observed scope.** I reviewed these four waits by inspection only, without injecting delays there. Physical phones, real IME and screen readers were not verified.

## Fixture cleanup

**Observed.** All six recursive removals under `apps/demo/e2e/` now call `removeFixtureDirectory` in `shared-server-process.test.ts`. Node retries removal at most three times with a 50 ms retry delay setting. The single-file marker removal is unchanged.

**Observed controls.** An initial watcher on the live database wrote a file but did not reproduce the race (`delete-early.log`). I used a dedicated subdirectory with 256 files and a watcher that created one `.DS_Store` in the fixture parent during deletion. On the base, real fixture close failed with ENOTEMPTY and only that file remaining (`delete-red.log`). The changed helper removed the directory before commit, so `delete-green.log` is headed by the base SHA `c49a277`. The committed helper passed the same control on `9d49a73` (`delete-committed.log`). An unwritable fixture propagated EACCES on unlink (`delete-readonly.log`). The helper was unchanged between `9d49a73` and the final gate.

**Observed final repeat.** On `4a82772`, the exact R7-C shared Rack `(new)` case passed **30/30** with `--repeat-each=30 --retries=0 --workers=1` in 2.2 minutes. No deadline messages or cleanup failures appeared (`repeat.log`).

## Verification

**Observed pre-gate review.** I reviewed the diff against the base. The load listener precedes each action and only the exact deadline enters recovery. The test allows one more Update attempt. Matching transaction IDs excludes the ready case's earlier image ACK. The final checks retain the Rack submission requirement and verify the committed photo after reload. The helper preserves recursive and force semantics, propagates errors and leaves server shutdown ahead of directory removal. No product changes, new sleeps, longer timeouts, Playwright retries or lint overrides.

**Observed setup.** An initial helper in a config file failed focused lint because the browser import rule disallowed Node filesystem access (`initial-lint.log`). I moved the helper into the existing server fixture module. Focused ESLint, Prettier and demo typechecking then passed on the final edits. No new test files remain. npm ci reported seven dependency vulnerabilities. No dependency changes were made.

**Observed gate.** I generated the seed 39 board fixture and ran the commands below once each, in order, on the clean tested commit. Each log starts with the tested SHA. Port 4173 was free before each command and 4174 was also free before offline. All four commands exited 0. The unit log includes “Checkpoint verification failed” and “Checkpoint write failed” diagnostics with zero test failures.

| Command                                                                     | Observed result                                         | Evidence      |
| --------------------------------------------------------------------------- | ------------------------------------------------------- | ------------- |
| `NODE_OPTIONS=--max-old-space-size=6144 VITEST_MAX_WORKERS=2 npm run check` | Format, lint, types and 1,945 tests in 203 files passed | `check.log`   |
| `npm run e2e -w apps/demo`                                                  | 663 passed, including rule 10                           | `default.log` |
| `npm run e2e:shared -w apps/demo`                                           | 40 passed                                               | `shared.log`  |
| `npm run e2e:offline -w apps/demo`                                          | 43 passed, including all three shared Rack variants     | `offline.log` |
