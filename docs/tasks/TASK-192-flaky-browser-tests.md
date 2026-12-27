# TASK-192: two flaky browser tests (R8-I)

Tests only. Approved by the owner on 2026-12-28, from the follow-ups in #94.

- **Base:** `origin/main` with #94 merged. **Branch:** `task/192`. **Report:** `docs/tasks/reports/TASK-192-<agent>.md`. **Evidence:** `/tmp/blanco-task192-evidence/`.
- Change files under `apps/demo/e2e/` only. If a fix seems to need product code, a longer timeout, a sleep or a Playwright retry, stop and reply `PARTIAL`.

## 1. R7-C waits for a reload that may never come

`apps/demo/e2e/photo-reload.test.ts`, "R7-C: shared Rack deselection while staging submits the photo before Update fences writes". CI timed out once on the `new` case (run 52107616278). Read "Item 4: R7-C timeout" in `docs/tasks/reports/TASK-191-codex.md` first. If a save or upload runs past the app's 15 s limit, Update refuses with "Still waiting for a save or image upload. Keep this tab open and try again." and no load follows, but the test waits for one unconditionally.

- After `releasePhoto`, accept either a load or that exact refusal. Any other message fails the test.
- On the refusal, first wait until the Rack's `node.assets` submission has been sent and acknowledged, then press Update once and require the load. A second refusal fails the test.
- Do not weaken what the test proves: the Rack photo is submitted, and Update does not discard it. Record in the test output when the refusal path was taken, so a slowdown is visible in the log.
- The `refused PUT` case and line 159, 425 and 546 also wait for a load after Update. Say for each whether the same stall is possible. Change one only if you can show it stalling under a controlled delay.
- Evidence: with the upload held past 15 s, the current test times out and the fixed one passes; the same with the outbox writer held. Show that a photo that is never submitted still fails the fixed test. If the refusal path cannot fit in the 30 s test limit, stop and reply `PARTIAL` with the timings.

## 2. Temporary-folder cleanup fails on a stray file

`apps/demo/e2e/shared-server-process.test.ts:127,187` delete the fixture folder with `rm(dir, { force: true, recursive: true })`. On macOS this failed with `ENOTEMPTY` in one full default run and in 2 of 30 repeats of R7-C, with only `.DS_Store` left behind.

- Use the `maxRetries` option of Node's `rm`, with a small `retryDelay`. This retries the file deletion, not the test. A folder that still cannot be deleted must still fail.
- Look at the other recursive `rm` calls in `apps/demo/e2e/` and use one shared helper if they have the same weakness.
- Evidence: a controlled run that writes a file into the folder during deletion, failing before and passing after. Then R7-C `new` with `--repeat-each=30 --retries=0`; report the count and every failure.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t192 -b task/192 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/192` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change.
- In the report, mark each claim as observed or inferred, and say which tests were red before the change.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/192 <sha>` or `PARTIAL task/192 <sha>` with the reason.
