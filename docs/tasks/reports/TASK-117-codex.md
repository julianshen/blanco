# TASK-117 canvas grid

Implemented R-28, G-06, G-07 and G-08. Konva mounts one pointer-transparent CSS pattern behind the scene. It follows the board origin and keeps mark sizes in CSS pixels. At 100% the interval is 16 board units. At 50% the pattern shows every second mark. Standard-zoom panning translates the existing pattern, and extreme zoom keeps the pattern's layer within the viewport.

- Dots is the default. Lines and None are available under Zoom → Fit → View and in the phone More tools sheet. Snap to grid is independent and defaults off.
- Snapping rounds the board-space top-left at 16-unit intervals for placement, drag, inspector X/Y, keyboard nudge and Move to frame. A frame's rotation is accounted for when converting the snapped position back to its coordinates. Connector ports keep priority over the grid. Freehand coordinates stay unchanged. Drag previews use the same rounding as the write and stay outside history.
- Local preferences use IndexedDB `settings` per board. Shared preferences use browser storage keyed by server, board and person. The two panes of a split board share its preference. Board scene, file and room transaction formats did not change.
- Present hides the grid and restores the editing view on exit. Image export defaults to plain. Include grid uses Lines when selected and Dots otherwise. The option applies to PNG and SVG and preserves the same export bounds.

## Verification

The verification copy used base `8bd91cc` and the files below. For `packages/react/src/phone-toolbar.tsx` the overlay applied only the import and the View group delegation. It excluded TASK-116's phone, inspector and plugin changes. The final default and offline browser suites used ports 4401 and 4402. Shared browser tests use dynamically assigned ports.

`VITEST_MAX_WORKERS=3 npm run check` passed Prettier, lint, types and all 1,415 unit and integration tests across 132 files.

| Browser command                    | Result                                                                                                                 |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `npm run e2e -w apps/demo`         | 230 passed and one failed. The prior Pen journey still expects Lines to have the accessible description “Coming soon”. |
| `npm run e2e:shared -w apps/demo`  | 31 passed.                                                                                                             |
| `npm run e2e:offline -w apps/demo` | 4 passed.                                                                                                              |

In a disposable copy, replacing only the stale Lines description assertion with `toBeEnabled()` returned the Pen journey to green. The existing browser test sits outside the brief's write list. A concurrent working-tree revision updated its grid assertions after the full run. The follow-up `npm run e2e -w apps/demo -- grid-canvas.test.ts phone-layout-guide.test.ts` passed all 15 cases with that revision.

The tests cover zoom-independent rounding, frame coordinates, connector ports, untouched pen input, mode and snap separation, persistence, native file isolation, presentation and explicit image export. The browser drag case verifies that the preview adds no writes, then checks one write each for drag, inspector X/Y and nudge.

| Scratch mutation                                                     | Command                                                                       | Result                                                  |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------- |
| Add the personal settings to `session.snapshot().scene` in `setGrid` | `vitest run packages/editor/src/grid-editor.test.ts -t 'per-editor snapping'` | Exit 1. The scene unexpectedly had a `grid` property.   |
| Remove the `core.freehand` exemption from editor snapping            | `vitest run packages/editor/src/grid-editor.test.ts -t 'bound ports win'`     | Exit 1. The pen origin moved from (13, 19) to (16, 16). |

## Performance

Ran `node_modules/.bin/playwright test -c tools/perf/playwright.config.ts` on the disposable overlay. Asset recovery completed. The collaboration case stalled in setup, so I interrupted the long default timeout and ran the remaining cases separately with the same configuration. Measurements below came from headless Chromium 159.0.8154.6 on macOS.

| Case                                  | Result                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Asset recovery                        | 20 images ready. 60 offline writes recovered, with zero lost or duplicate writes and zero missing receipts. Image recovery took 38.48 s and reconnect after offline took 10.66 s. The harness used its default 60 s offline interval.                                                                                                                                                        |
| 200-object input, 20 Mbps / 80 ms RTT | p50 80.20 ms, p95 87.80 ms, within the 100 ms target.                                                                                                                                                                                                                                                                                                                                        |
| 200-object open, 20 Mbps / 80 ms RTT  | Cold p95 8.58 s. Warm p95 278.70 ms across five runs, within the 3 s warm target.                                                                                                                                                                                                                                                                                                            |
| 10,000-object input                   | The original case timed out at 30 s on both the candidate and `8bd91cc`. On the base, hit-testing confirmed the first blocked probe, node-00319 at (1111, 262), reaches the floating inspector.                                                                                                                                                                                              |
| Collaboration                         | A 25 s setup timeout reproduced on the candidate and `8bd91cc`. The scenario searches for the exact dialog name `More` while the page shows `More tools` with Object list present. Updating the selector in a disposable baseline copy completed a two-member, one-second smoke run, with p95 visibility 52 ms and convergence 156 ms. The full 20-member benchmark produced no measurement. |

A separate large-board input probe skipped targets that hit chrome. For 37 unobstructed clicks, candidate p50/p95 were 76.40/87.30 ms. The base probe measured 81.90/128.70 ms. These are diagnostic measurements with other verification jobs running.

The final grid implementation passed both pan budgets on the 10,000-object fixture. I reran `pan.perf.ts` through the existing configuration after completing the browser and root gates. Each viewport ran five 30 s pans. The host load average at the start was 13.70 and no other TASK-117 verification jobs were running.

| Viewport              | CPU throttle | Initially visible | p50      | p95      | Max       | p95 budget |
| --------------------- | ------------ | ----------------- | -------- | -------- | --------- | ---------- |
| Desktop 1440 × 900    | 1×           | 300               | 16.70 ms | 16.80 ms | 33.50 ms  | 20 ms, met |
| Phone proxy 390 × 844 | 4×           | 77                | 16.70 ms | 16.80 ms | 166.70 ms | 33 ms, met |

The earlier background-position implementation measured 33.30 ms desktop and 33.40 ms phone p95 while other tests were active. The final CSS uses compositor translation at normal zoom. The runs had different host loads, so their difference cannot be attributed exclusively to that change. The phone data comes from Chromium with CPU throttling.

Raw perf results are in `/private/tmp/blanco-task117-evidence/perf/`.

## Screenshots

Chromium captures are in `/private/tmp/blanco-task117-evidence/`.

| File                      | State                           |
| ------------------------- | ------------------------------- |
| `grid-dots-1100.png`      | Dots at 1100 px                 |
| `grid-lines-1100.png`     | Lines at 1100 px                |
| `grid-none-1100.png`      | None at 1100 px                 |
| `grid-lines-50-1100.png`  | Lines at 50% zoom after panning |
| `grid-view-menu-1100.png` | Desktop View menu               |
| `grid-phone-view.png`     | Phone View controls             |

## File list

- `apps/demo/e2e/grid-canvas.test.ts`
- `apps/demo/src/board-files.tsx`
- `apps/demo/src/board-views.tsx`
- `apps/demo/src/drag-tool.ts`
- `apps/demo/src/grid-preferences.ts`
- `apps/demo/src/index.tsx`
- `apps/demo/src/shared-board.tsx`
- `packages/editor/src/asset-commands.ts`
- `packages/editor/src/contracts.ts`
- `packages/editor/src/create-editor.ts`
- `packages/editor/src/grid-editor.test.ts`
- `packages/editor/src/index.ts`
- `packages/editor/src/object-command-data.ts`
- `packages/editor/src/object-commands.ts`
- `packages/export/src/grid-svg.test.ts`
- `packages/export/src/svg.ts`
- `packages/geometry/src/grid-geometry.test.ts`
- `packages/geometry/src/grid.ts`
- `packages/geometry/src/index.ts`
- `packages/konva/src/grid-layer.ts`
- `packages/konva/src/stage.ts`
- `packages/local/src/grid-settings.test.ts`
- `packages/local/src/idb-backend.ts`
- `packages/react/src/board-chrome.tsx`
- `packages/react/src/board-grid.tsx`
- `packages/react/src/board-provider.tsx`
- `packages/react/src/contracts.ts`
- `packages/react/src/phone-interaction.ts`
- `packages/react/src/phone-toolbar.tsx`
- `docs/tasks/reports/TASK-117-codex.md`
