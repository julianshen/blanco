# CI: sections.test.ts:108 fails on CI since TASK-136

Main's CI has been red since TASK-136 merged.

| Run       | Head                     | `sections.test.ts:108` |
| --------- | ------------------------ | ---------------------- |
| main CI   | `3d146a4` (TASK-139)     | passed                 |
| main CI   | `5c3d89e` (TASK-136, #8) | failed                 |
| main CI   | `2cab2b8` (docs, #9)     | failed                 |
| PR #10 CI | TASK-137, both attempts  | failed                 |

On friday the test passes 50 of 50 runs (`--repeat-each=10 --workers=4`) on both `5c3d89e` and
TASK-137. So it fails only on the slower GitHub runner (2 cores, `--workers` from the CI config).

## The failure

`e2e/sections.test.ts:148`: `frame(page, 920, 254, 120, 96, true)`.

- The test opens the outline, focuses the row "Sticky note: Review notes" and presses Enter.
- The poll waits 5 s for the camera to centre that sticky in the navigation workspace at zoom 1, and
  it times out.
- The page snapshot shows zoom 100% and Select pressed, so the jump happened but the camera ended
  off-centre, or it never stopped moving.

CI artifacts are on friday in `/tmp/ci10/test-results/` (from run 48290401173). The workflow
uploads `test-results` and `playwright-report` as `playwright-report`.

## Suspects

- TASK-139's chip-settle re-centring, which allows up to 4 reframes.
- TASK-136's camera work: `board-camera.tsx` `initComplete` gating `markUserInteracted` and
  `stopView`, and `frameCamera` max zoom.

A reframe that lands after the poll's last read, or a user-interaction mark that cancels the
reframe, would explain it.

## What to do

1. **Reproduce first.** Throttle friday to look like the CI runner. For example, run the full
   default suite with the CI worker count, pin it to 2 cores with `taskset -c 0,1`, or use CDP CPU
   throttling (`Emulation.setCPUThrottlingRate` 4×) in a local copy of the test. Record the failure
   rate before the fix.
2. **Find the cause** in the app, not in the test. Keep the poll's tolerance, timeout and
   expectations as they are. This test has to pass with no `--retries`.
3. **Fix it, then show the result.** Give the throttled failure rate after the fix, as N runs with
   0 failures, and the throttled rate on `5c3d89e` for comparison.
4. **Check and commit.**
   - Run `npm run check` and the default browser suite.
   - Commit on `task/ci-sections`.
   - Write a short report in `docs/tasks/reports/CI-sections-camera-antigravity.md`.

Scope: only this test and the camera code it depends on. Leave `motion-presence-task133a` alone.
It failed once on PR #10 and then passed, and TASK-140 covers camera-timed tests.
