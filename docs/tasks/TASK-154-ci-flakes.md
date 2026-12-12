# TASK-154: Harden two timing-sensitive browser tests

Two existing browser tests fail now and then on GitHub's CI runner and pass on friday. Each one blocked a CI run of PR #25. The owner chose to fix them before merging #25.

- **Base:** `main` at `8b5dfcd`. **Branch:** `task/154`. **Report:** `docs/tasks/reports/TASK-154-codex.md`.
- **Agent:** Codex.

## The failures

1. **`apps/demo/e2e/minimap-wheel-task151.test.ts:9`, "X-03: minimap choice survives reload…"**
   - **What it does:** it turns the minimap on with Shift+M, reloads the page, and expects the minimap to be visible at `:21`.
   - **How it failed:** in CI run 48945888325, attempt 1, the minimap was not found after the reload.
   - **How often:** on friday it failed 2 times in 10 runs against `origin/main` at `79bc488` plus #26.
   - **Likely cause:** the reload races the preference save.
2. **`apps/demo/e2e/motion-presence-task133a.test.ts:6`, "Q-06 §6: motion tokens apply…"**
   - **How it failed:** at `:84`, `expect(await readCenterSticky()).toBe(false)` came back true 50 ms (on the paused page clock) after Fit board. The camera had already reached the centre on the slow runner. This was in CI run 48945888325, attempt 2.

## What to do

- **Find the cause first.** Work out the real cause of each failure from the code: where the preference is saved and when it is durable, and how the camera animation is driven by the page clock. Make each test wait on the condition it depends on, not on time. Examples: wait until the saved preference is readable before reloading, and assert the camera is mid-animation using the editor's own camera or the `cameraSettled` state rather than pixels at a fixed offset.
- **Fix the product if that is the cause.** If the cause is a product bug, for example the minimap preference not being durable before an expected reload, or the animation ignoring the page clock, fix the product, add a unit test, and say so.
- **Keep what the tests prove.** Each test must still prove what it proves today: the choice survives a reload, and Fit animates with motion but jumps with reduced motion. Keep every assertion. Add waits, don't remove checks.
- **Reproduce the failure.** Run each test with `--repeat-each=30 --retries=0` on friday (worktree `~/prj/t154a`, and delete only that). Also run it under CPU throttling, for example with Playwright `--workers` set above the core count, or with `taskset -c 0`, to imitate the slow runner. Show the failure before the fix if you can reproduce it, and 30/30 after.
- **Full gates.** Run `npm run check` and all three browser suites on friday with no retries, and put the tested SHA at the top of each log.

## Rules

Only these two tests and any product cause behind them. Hard rules from `CLAUDE.md` apply. Commit on `task/154` only and never push.

Reply `DONE task/154 <sha>` or `PARTIAL task/154 <sha>`.
