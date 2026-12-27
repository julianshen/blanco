# TASK-191 · R8-H placement and test follow-ups

**Observed.** Base `c1eceb976dc82f04188e0844769d21903baf37e0`, test commit `f824a96`, tested code `37037bd165c64b19f835230de8c410c2871a6062` on `task/191`. Evidence is in `/tmp/blanco-task191-evidence/`. The subsequent commit adds only this report.

## Image feedback

**Observed.** With the new tests on the base, the plain-error assertion failed because `closest("[data-blanco-occupied]")` returned null. Pending upload and the existing waiting-only assertion passed (`initial-tests.log`, 1 failed, 5 passed). The red case transitions from a pending upload to a permanent refusal. The focused run after the fix passed all 124 tests in the two files (`focused-green.log`).

**Observed.** Chromium at 390 × 844, production e2e build, with IndexedDB opening refused as in the offline suite. I created a This tab only board, registered an updated service worker, picked a malformed PNG and chose Update available from Board actions. The image region contained an alert with no buttons. The Update refusal and image error were fully on screen and separated by 8.41 CSS px. See `image-error-390.png` and `phone.log` for the outer boxes. The first measurement used the Update text span (`phone-text.log`).

| Observed box        |  Left |    Top |  Width | Height | Bottom |
| ------------------- | ----: | -----: | -----: | -----: | -----: |
| Update notification |    12 | 598.70 |    366 |  40.59 | 639.30 |
| Image feedback      | 60.70 | 647.70 | 317.30 |  44.30 |    692 |

## Shared-client deletions

**Observed.** Both tests passed against unchanged shared-client code. I removed one guard at a time from disposable copies of `f824a96` and ran the matching test. Each failed once.

- Without failed-stage cleanup, one dismissal left the retryable UNAVAILABLE problem instead of clearing it (`mutation-acquired.log`). The intact test checks two failed PUTs, one dismissal, a cleared problem and successful reload preparation.
- Without the node.add outbox clause, dismissal changed ready to unavailable (`mutation-node-add.log`). The new row submits only node.add so neither asset.attach nor node.assets can preserve this asset.

## G-17

**Observed.** `state(page).writes` reads the demo counter at `apps/demo/src/index.tsx:336`. The backend wrapper increments it on entry to applyTransaction at line 399, before the write gate or storage completion. The local adapter publishes optimistic scene state and queues the write (`packages/local/src/adapter.ts:506,575–588`). Its drain awaits each applyTransaction in order (lines 346–357).

**Observed.** The original test passed 30/30 ordinary runs (`g17-base.log`). Holding creation with delayWrites left the count at 1 after selection. Releasing writes brought it to 2 before any corner movement. The old comparison failed with expected 1, received 2 (`g17-controlled.log`). On the fixed branch the focused test passed 30/30 with `--repeat-each=30 --retries=0` (`g17-fixed.log`). In separate copies of the test body, releasing the hold before the new poll yielded 1/1 pass (`probe-fixed.log`). With the old sampling restored and release immediately after sampling, 0/1 passed, again 1 versus 2 (`probe-controlled.log`). No sleeps or timeout increases.

**Inferred.** The queued lock explains the earlier TASK-189 symptom. The controlled run proves this ordering can cause the mismatch. The historical failure itself has no timing trace here.

## Review before the gate

**Observed.** I reviewed the diff against the base. The only runtime change adds nonempty error text to the existing reservation conditions. All button branches remain intact. Pending and waiting alone remain unmarked. The new node.add input leaves the other rows and their assertions intact. The re-pick test checks that the original problem survives until dismissal. The G-17 poll assumes exactly creation and lock on a fresh blank board and precedes the unchanged gesture and write and pose assertions. No SDK or user-facing text changes. Focused ESLint with zero allowed warnings and Prettier passed on all four touched source and test files. No new test files were added.

## Verification

**Observed setup issues.** The sandbox blocked the initial Git fetch from writing FETCH_HEAD. The authorized fetch succeeded. Scratch setup first used the wrong Vitest config extension, then lacked the root TypeScript configs (`mutation-setup.log`). Both were corrected before the deletion checks. The standalone phone harness initially lacked Vite on PATH (`probe-phone.log`, exit 127 before test execution). Using the worktree binaries resolved it. npm ci reported seven dependency vulnerabilities. No dependency changes were made.

**Not verified.** Physical phones, real IME and screen readers.

**Observed gate.** Each command ran once on the clean tested commit, serially, with no retries. Port 4173 was free before every command and 4174 was free before offline. Each log begins with the full tested SHA. The CI board fixture was generated with seed 39.

| Command                                                                     | Observed result                                         | Log           |
| --------------------------------------------------------------------------- | ------------------------------------------------------- | ------------- |
| `NODE_OPTIONS=--max-old-space-size=6144 VITEST_MAX_WORKERS=2 npm run check` | Format, lint, types and 1,945 tests in 203 files passed | `check.log`   |
| `npm run e2e -w apps/demo`                                                  | 662 passed, 1 failed                                    | `default.log` |
| `npm run e2e:shared -w apps/demo`                                           | 40 passed                                               | `shared.log`  |
| `npm run e2e:offline -w apps/demo`                                          | 43 passed                                               | `offline.log` |

**Observed.** The unit runner printed “Checkpoint verification failed” and “Checkpoint write failed” and exited 0. The desktop waiting-camera test and G-17 both passed in the default suite. The only gate failure was `e2e/conformance-rule-10.test.ts:51`. Playwright reported ENOTEMPTY removing `fixture-CeIy3s`, with no assertion failure reported. The directory contained only `.DS_Store` when inspected afterward. See `default-rule10.md` and `fixture-after.log`. I left that fixture code untouched and did not retry the suite. The full gate remains red.

**Inferred.** The error is consistent with a file appearing during fixture cleanup in `shared-server-process.test.ts:187`. The listing cannot establish when the file was created or which process wrote it.

**Observed rerun.** On `9202ac3` (code unchanged since `37037bd`), the requested single default-suite rerun passed all 663 tests, including rule 10 and G-17, with `--workers=1 --retries=0` (`default-rerun.log`). The previous fixture parent was gone. After global setup and before rule 10, `ls -la` showed only the `empty` template in the new parent and `lsof +D` found no open handles (`default-rerun-preflight.log`).

## Item 4: R7-C timeout

**Inferred diagnosis.** The strongest explanation for the 30 s CI timeout is the test's unconditional `page.waitForEvent("load")` at `apps/demo/e2e/photo-reload.test.ts:270`. Update can abandon an attempt and ask the user to try again. The test keeps waiting for navigation, so it never reaches the Rack submission check at lines 271–279. The controlled runs demonstrate this test assumption failing with successful photo staging. They give no evidence of a TASK-190 deadlock. The specific delay in CI remains unknown.

**Observed in CI.** [Run 52107616278, attempt 1](https://github.com/julianshen/blanco/actions/runs/52107616278/job/161124593255) at `7504c51` recorded one timeout and 42 passes with two workers. [Artifact 17976397740](https://github.com/julianshen/blanco/actions/runs/52107616278/artifacts/17976397740) shows “Synced”, “Update available” and “Still waiting for a save or image upload. Keep this tab open and try again.” It has no trace or per-step timing. The test, reload coordinator, shared asset and adapter code, and photo queue match the investigated branch at `1a71490`.

**Observed locally.** On clean `1a71490`, the offline suite filtered to the exact shared Rack `(new)` case with `--repeat-each=30 --retries=0 --workers=1` had **28 passes, 2 failures, 0 timeouts**. Runs 9 and 20 reported only `ENOTEMPTY` removing fixture directories in 2.4 s and 2.5 s. Evidence is under `/tmp/blanco-task191-evidence/item4/` in `repeat.log`, `repeat-results/`, `ci-excerpt.txt` and `ci-error.md`.

**Observed in source.** For a new file, `packages/shared-client/src/assets.ts:147–160,206–215,237–289` shares the active upload promise across retry callers. `packages/react/src/photo-attachments.tsx:43–84` joins it, executes the captured target's command and moves the photo out of staging before receipt settlement. `apps/demo/src/offline-status.tsx:199–210` waits for the pending marker to clear before `prepareReload`, which awaits durable storage (`packages/shared-client/src/shared-adapter.ts:488–498`). The 15 s deadline starts before save and runs through worker activation. On expiry the coordinator aborts the attempt and clears the requested worker. Late completion cannot reload that attempt (`apps/demo/src/offline-reload.ts:54–74,110–144`). The same generic alert can also appear when no waiting worker is available after save.

**Observed under controlled delays.** A temporary harness outside the checkout imported the unchanged test and logged browser events and wire frames. Its initial module-loading error occurred before test execution (`loader.log`). The undelayed control passed in 2.7 s with two HTTP 204 PUTs, a Rack submission, `SKIP_WAITING`, controller change and a second load (`control.log`). Two separate runs held work until the app displayed its refusal, using the original 30 s test limit.

- **Observed, original PUT held** (`put.log`). Update refused at 16.456 s from probe start, 15.007 s after the board became inert. Once released, both PUTs returned 204, `node.assets` for Rack went out at 16.470 s and ACK 2 arrived at 16.477 s. The test timed out at 30 s.
- **Observed, IndexedDB outbox writer held** (`outbox.log`). Both PUTs returned 204 by 1.633 s and the pending photo marker cleared at 1.634 s. Update refused at 16.595 s. Releasing the writer yielded the Rack submission at 16.600 s and ACK 2 at 16.607 s. Playwright reported the outstanding load wait at `photo-reload.test.ts:270:38` at 30 s.

**Observed comparison.** Both delays ended with Synced, no `SKIP_WAITING` and no second load. Both Playwright page snapshots matched CI byte for byte from the “Page snapshot” heading onward. **Inferred limit.** That screen alone cannot distinguish a delayed upload from slow persistence or establish which operation consumed the CI deadline.
