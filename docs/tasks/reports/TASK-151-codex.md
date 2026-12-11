# TASK-151 · Minimap, wheel input and object dimensions

## Implementation

| Item | Commit               | Behaviour                                                                                                                                                                                                                                      |
| ---- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| X-03 | `2449687`            | Shift+M, Fit and the command palette toggle the desktop minimap. Click centres the camera without changing zoom. Drag pans continuously. Arrow keys pan by 44 screen pixels, Shift multiplies that step by ten, and Escape focuses the canvas. |
| X-07 | `7bd6f45`            | Trackpad is the default. Mouse mode zooms at the pointer, Shift-wheel pans horizontally and Ctrl/Cmd-wheel pans vertically. Both modes recognise pinch.                                                                                        |
| X-10 | `fbd4b4a`, `1e9808b` | Desktop resizing and drag creation show rounded board dimensions beside the pointer. Release hides the readout and announces the committed size. The W and H inspector fields provide keyboard resizing.                                       |

The minimap caches a raster of the top-level objects on scene changes. On a camera change it projects the raster and the viewport rectangle into the combined extent of the scene and view. Camera commands and personal preferences leave board history untouched. All three preferences use the existing personal grid settings store.

The mouse-mode pinch rule treats Ctrl-wheel with a fractional vertical delta, or a pixel-mode vertical delta of magnitude below 50, as pinch. Browsers can send identical events for physical Ctrl-wheel and pinch. A high-resolution mouse can therefore zoom on Ctrl-scroll, and a large integral pinch delta can pan. Meta-wheel has no pinch exception. The scroll setting is personal and saved per board, like Alignment guides. Each editor reads its own preference. Phone More → View includes the Scroll wheel control for external pointing devices.

Desktop provides single-object resize handles. Only resize and drag-create gestures send dimensions to the overlay. A multiple-object move leaves the readout and its live region quiet. Phone uses its inspector for numeric edits and has neither canvas resize handles nor a dimensions switch. A PNG exported during a resize is byte-identical to the pre-gesture PNG.

## Regression and mutation evidence

On `9b80968fa4c499f739f2494717f3eb40b94392dc`, all four original browser tests failed. The first X-03 test could not show the map with Shift+M. The second could not find the overview canvas to navigate. X-07 could not find the Trackpad choice, and X-10 could not find the 240 × 160 live readout. See `exact-base.log` for the run with the committed test file and `base.log` for the first run.

| Mutation on 1e9808b                             | Browser failure                                          | Evidence                                                 |
| ----------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------- |
| Invert minimap visibility                       | X-03 found the minimap before it was enabled.            | `mutations/map.patch`, `mutations/map.log`               |
| Force Trackpad mapping for all editors          | X-07 found unchanged zoom after scrolling in Mouse mode. | `mutations/wheel.patch`, `mutations/wheel.log`           |
| Mount the dimensions overlay only when disabled | X-10 could not find the live resize dimensions.          | `mutations/dimensions.patch`, `mutations/dimensions.log` |

The existing G-17 unit test in `packages/react/src/text-tool-create.test.tsx` now includes the dimensions metadata in its exact preview expectation. Its pointer inputs, marquee, and create-on-release assertions are unchanged.

## Review and verification

The benchmark times dispatch, the microtask flush and forced layout with `performance.now()`. It alternates hidden/shown three times on the seed-39 board (8,000 nodes and 2,000 edges). Each run resets the camera, discards five warm-up steps and samples 100 steps. An assertion checks that the 105 events moved the camera by 315 pixels. This measures main-thread work and supersedes the earlier frame interval comparison. Compositor and GPU time are outside the measurement.

| Round | Hidden p50 | Shown p50 | Hidden p95 | Shown p95 |
| ----- | ---------: | --------: | ---------: | --------: |
| 1     |     1.4 ms |    2.0 ms |     1.8 ms |    2.6 ms |
| 2     |     1.4 ms |    1.9 ms |     1.7 ms |    2.6 ms |
| 3     |     1.3 ms |    1.9 ms |     2.0 ms |    2.6 ms |

Across 300 samples in each condition, median work rose from 1.4 to 1.9 ms. The 0.5 ms increase is within the 1 ms budget. See `review/perf.log` and `review/minimap-pan.json`.

The 200 × 140 minimap uses a bitmap scaled to device pixel ratio. Fit and floating controls account for its occupied area. A dedicated viewport subscription updates the visible rectangle on resize even when the camera stays fixed. Its accessible description follows the current camera. A separate polite live region announces minimap pointer and keyboard actions after a 250 ms pause. Shift+M and Escape both return focus from the map to the canvas.

The focused browser file now checks both centring axes, Shift+ArrowRight, Undo history, fractional Ctrl-wheel in Trackpad mode, sticky drag-create, dimensions persistence and that PNG export ignores live previews. Fit clearance and window resize at double density bring it to six tests. All six failed on `9b80968` with the final test file. Fit could not find the minimap, and the high-density case could not find its canvas. See `review/base.log`.

Both existing multi-selection move cases in `apps/demo/e2e/multiselect.test.ts` now wait for two moving preview nodes and check that dimensions stay hidden and unannounced. They retain their original gestures and transaction assertions. Unit tests cover known pixel coordinates, click-to-centre deltas, wheel factors and zoom limits, and viewport subscription cleanup.

The final Linux gate ran on 2026-12-12 at `37ea6defddc5f037c85db76aef7a71610a5aa6f3`. Each log starts with its tested SHA. Raw results are in `/tmp/blanco-task151-evidence/review/`. A preliminary lint process exhausted its default Node heap. The final check used `NODE_OPTIONS=--max-old-space-size=8192` and three Vitest workers. All browser suites used their configured workers with zero retries.

| Command                                             | Result                                                                  | Log           |
| --------------------------------------------------- | ----------------------------------------------------------------------- | ------------- |
| `VITEST_MAX_WORKERS=3 npm run check`                | Formatting, lint, typecheck and all 1,685 unit tests passed (183 files) | `check.log`   |
| `npm run e2e -w apps/demo -- minimap-wheel-task151` | 6 passed                                                                | `focused.log` |
| `npm run e2e -w apps/demo`                          | 536 passed                                                              | `default.log` |
| `npm run e2e:shared -w apps/demo`                   | 35 passed                                                               | `shared.log`  |
| `npm run e2e:offline -w apps/demo`                  | 4 passed                                                                | `offline.log` |

Removing the minimap from the workspace occlusion selector placed the lower object edge at y = 806 px, below the minimap top at y = 691 px. The Fit test failed at that geometry assertion. See `review/fit-occlusion.patch` and `review/fit-occlusion.log`.

Each capture has a matching filename under `before/` and `review/after/` in `/tmp/blanco-task151-evidence/`.

| State                      | PNG                   | Viewport   |
| -------------------------- | --------------------- | ---------- |
| ER example board           | `example-map.png`     | 1440 × 900 |
| Camera outside the content | `outside-content.png` | 1440 × 900 |
| Fit menu                   | `zoom-menu.png`       | 1440 × 900 |
| View settings              | `settings.png`        | 1440 × 900 |
| Pointer resize             | `resize.png`          | 1440 × 900 |
| Drag-created rectangle     | `create.png`          | 1440 × 900 |
| Phone More → View          | `phone-view.png`      | 390 × 844  |
