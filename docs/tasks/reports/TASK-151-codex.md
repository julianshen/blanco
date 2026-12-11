# TASK-151 · Minimap, wheel input and object dimensions

## Implementation

| Item | Commit               | Behaviour                                                                                                                                                                                                                                      |
| ---- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| X-03 | `2449687`            | Shift+M, Fit and the command palette toggle the desktop minimap. Click centres the camera without changing zoom. Drag pans continuously. Arrow keys pan by 44 screen pixels, Shift multiplies that step by ten, and Escape focuses the canvas. |
| X-07 | `7bd6f45`            | Trackpad is the default. Mouse mode zooms at the pointer, Shift-wheel pans horizontally and Ctrl/Cmd-wheel pans vertically. Both modes recognise pinch.                                                                                        |
| X-10 | `fbd4b4a`, `1e9808b` | Desktop resizing and drag creation show rounded board dimensions beside the pointer. Release hides the readout and announces the committed size. The W and H inspector fields provide keyboard resizing.                                       |

The minimap caches a raster of the top-level objects on scene changes. On a camera change it projects the raster and the viewport rectangle into the combined extent of the scene and view. Camera commands and personal preferences leave board history untouched. All three preferences use the existing personal grid settings store.

The mouse-mode pinch rule treats Ctrl-wheel with a fractional vertical delta, or a pixel-mode vertical delta of magnitude below 50, as pinch. Browsers can send identical events for physical Ctrl-wheel and pinch. A high-resolution mouse can therefore zoom on Ctrl-scroll, and a large integral pinch delta can pan. Meta-wheel has no pinch exception. The mapping takes its preference from each editor.

Desktop provides single-object resize handles. For a multiple-object move the readout uses the union of preview bounds. Phone uses its inspector for numeric edits and has neither canvas resize handles nor a dimensions switch. A PNG exported during a resize is byte-identical to the pre-gesture PNG.

## Regression and mutation evidence

On `9b80968fa4c499f739f2494717f3eb40b94392dc`, all four new browser tests failed. The first X-03 test could not show the map with Shift+M. The second could not find the overview canvas to navigate. X-07 could not find the Trackpad choice, and X-10 could not find the 240 × 160 live readout. See `exact-base.log` for the run with the committed test file and `base.log` for the first run.

| Mutation on the release candidate               | Browser failure                                          | Evidence                                                 |
| ----------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------- |
| Invert minimap visibility                       | X-03 found the minimap before it was enabled.            | `mutations/map.patch`, `mutations/map.log`               |
| Force Trackpad mapping for all editors          | X-07 found unchanged zoom after scrolling in Mouse mode. | `mutations/wheel.patch`, `mutations/wheel.log`           |
| Mount the dimensions overlay only when disabled | X-10 could not find the live resize dimensions.          | `mutations/dimensions.patch`, `mutations/dimensions.log` |

The existing G-17 unit test in `packages/react/src/text-tool-create.test.tsx` now includes the dimensions metadata in its exact preview expectation. Its pointer inputs, marquee, and create-on-release assertions are unchanged.

## Gate and screenshots

The Linux gate ran on 2026-12-12 at `1e9808b8a8fd56361cd0c86d0dfc04dd76432425`. The evidence directory is `/tmp/blanco-task151-evidence/` and the first line of each gate log records the tested SHA.

| Command                              | Result                                                                  | Log           |
| ------------------------------------ | ----------------------------------------------------------------------- | ------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | Passed formatting, lint, typecheck and all 1,682 tests across 183 files | `check.log`   |
| `npm run e2e -w apps/demo`           | 534 passed in 21.9 min                                                  | `default.log` |
| `npm run e2e:shared -w apps/demo`    | 35 passed in 6.6 min                                                    | `shared.log`  |
| `npm run e2e:offline -w apps/demo`   | 4 passed in 11.6 s                                                      | `offline.log` |

All browser suites used the configured workers and zero retries. Port changes were local to the disposable Linux worktree.

The minimap benchmark ran `node_modules/.bin/playwright test -c tools/perf/playwright.config.ts minimap-pan.perf`. It imports the seed-39 board (8,000 nodes and 2,000 edges), resets the camera for each pass, discards five warm-up frames and samples 100 wheel-pan frames per condition.

| Minimap | Median frame |      p95 |      Max |
| ------- | -----------: | -------: | -------: |
| Hidden  |      83.3 ms | 100.1 ms | 216.6 ms |
| Shown   |      83.3 ms | 116.6 ms | 199.9 ms |

The median difference rounded to 0.0 ms, within the 1 ms budget. The shown run had a 16.5 ms higher p95. The results measure total frame intervals on this host. See `perf.log` and `minimap-pan.json` for the command result and all samples.

Each capture has a matching filename under `before/` and `after/` in the evidence directory.

| State                      | PNG                   | Viewport   |
| -------------------------- | --------------------- | ---------- |
| ER example board           | `example-map.png`     | 1440 × 900 |
| Camera outside the content | `outside-content.png` | 1440 × 900 |
| Fit menu                   | `zoom-menu.png`       | 1440 × 900 |
| View settings              | `settings.png`        | 1440 × 900 |
| Pointer resize             | `resize.png`          | 1440 × 900 |
| Drag-created rectangle     | `create.png`          | 1440 × 900 |
| Phone More → View          | `phone-view.png`      | 390 × 844  |
