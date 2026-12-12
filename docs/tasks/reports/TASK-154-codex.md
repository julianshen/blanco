# TASK-154 — Browser timing failures

The product base was `8b5dfcd`. The baseline tests ran on `3dbe769`, which adds only the brief. All final gates used `6825040ae8740b825a6f1e343c50d3c9b56ecc8b` on Linux on 2026-12-12. Each log starts with its tested SHA. [Logs and probes](/tmp/blanco-task154-evidence/)

## X-03 — Minimap persistence

A toggle updates the grid store synchronously. The local demo starts `backend.settings.write("grid:<board ID>", …)` without awaiting it. “Saved locally” describes the document. For preferences, the write promise resolves on IndexedDB’s transaction `complete` event. Previously the settings transaction waited for auto-commit. Navigation could discard it after the final toggle queued its write. The baseline reproduced the missing minimap after reload while the correct board was visible.

A Chromium probe queued additional reads in that same settings transaction to keep it busy through reload. With auto-commit the reopened board had no stored choice and no minimap. Calling `commit()` immediately after queueing the write preserved the preference. The same probe against the shipped fix, with no injected commit, reopened with the minimap visible (`pref-probe.log`, `pref-production.log`). The backend still waits for transaction completion before reporting success. The unit regression attempts to abort the transaction after the write is queued and checks the value from a reopened backend. Before the fix, the abort succeeded.

The browser journey now observes its board’s committed off value and then its committed on value from independent read-only transactions. Waiting for both distinguishes the final toggle from the earlier on value. The original post-reload, Fit-menu, palette, focus and phone assertions remain.

## Q-06 — Fit animation

The editor publishes the destination immediately. The Konva stage begins interpolation on its next draw, measures elapsed time with `performance.now()`, and schedules subsequent draws with `requestAnimationFrame`. Playwright’s installed clock controls both. In [CI attempt 2](https://github.com/julianshen/blanco/actions/runs/48945888325/attempts/2), the unsettled-camera assertion passed. It was the centre-pixel assertion that failed. The test had assumed the sticky would still be outside the sample 50 ms after Enter, without verifying the pan had painted or sampling an actual intermediate frame.

On the baseline with 6× Chromium CPU throttling, the painted X offset went from 400 to -1251.25. The sticky entered the centre sample while the stage still reported unsettled (X = -533.29). That demonstrates why centre coverage alone cannot identify completion. The precise CI pixel timing was not reproduced in the twelve throttled traces.

The test now waits for the sticky editor to receive focus and close, confirms each pan changed the camera and painted an empty centre, then advances the paused clock one frame at a time until the painted shapes layer is strictly between the start and destination. It checks the original unsettled and empty-centre assertions there, then verifies settled and painted after the animation. Reduced-motion Fit still has to paint the sticky and settle on the next frame. Control transitions and toast lifetime assertions are unchanged. The camera implementation needed no change.

## Repetitions and full gates

`npm run e2e -w apps/demo -- minimap-wheel-task151 motion-presence-task133a -g 'minimap choice survives|motion tokens apply' --repeat-each=30 --retries=0`. The normal runs used the configured single worker. For the constrained runs, `taskset -c 0` bound Playwright, Chromium and Vite to the same logical CPU.

| Run            | Minimap | Motion | Log                |
| -------------- | ------- | ------ | ------------------ |
| Base, normal   | 29/30   | 30/30  | `base-normal.log`  |
| Base, one CPU  | 30/30   | 30/30  | `base-one-cpu.log` |
| Fixed, normal  | 30/30   | 30/30  | `fix-normal.log`   |
| Fixed, one CPU | 30/30   | 30/30  | `fix-one-cpu.log`  |

| Command                                           | Result                                                              | Log               |
| ------------------------------------------------- | ------------------------------------------------------------------- | ----------------- |
| `VITEST_MAX_WORKERS=3 npm run check`              | Format, lint and typecheck passed. 1,746 tests in 192 files passed. | `check.log`       |
| `npm run e2e -w apps/demo -- --retries=0`         | 546 passed                                                          | `e2e.log`         |
| `npm run e2e:shared -w apps/demo -- --retries=0`  | 36 passed                                                           | `e2e-shared.log`  |
| `npm run e2e:offline -w apps/demo -- --retries=0` | 4 passed                                                            | `e2e-offline.log` |
