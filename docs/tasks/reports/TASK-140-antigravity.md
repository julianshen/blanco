# TASK-140 Report: Export Size, Input Cost, Camera-Timed Tests

Branch: `task/140` (base `main 5b877c9`)

## 1. Work 1 — P23 PNG Export Size Limits & Dialog Warnings

The owner confirmed the PNG export limits as **decided** (not provisional):

- **Warn limit (`PNG_WARN_PIXELS`):** `16,777,216` px (~64 MB RGBA; iOS Safari canvas limit)
- **Refuse limit (`PNG_MAX_PIXELS` / `PNG_MAX_SIDE_PX`):** `268,435,456` px (~1 GB RGBA) or `> 16,384` px per side

### Changes

- `packages/export/src/png.ts`: Exported `PNG_MAX_SIDE_PX`, `PNG_WARN_PIXELS`, `PNG_MAX_PIXELS`, and `pngSizeInfo(width, height, scale)`, and updated `exportPng` to return `TOO_LARGE` when either side or pixel area exceeds the refuse limit. Updated comments from provisional to decided.
- `apps/demo/src/export-dialog.tsx`: Displayed live PNG dimensions and estimated memory (`"W × H px, about N MB in memory"`), iPhone/iPad warning (`"Large PNGs may fail on iPhone and iPad. Choose a lower scale or export a section."`) with `AlertTriangle` in `color["status.warning"]` and `color["text.warning"]`, and disabled `Download` / `Copy` / fallback buttons with a `role="alert"` explanation above the refuse limit.
- `docs/design/design-system.md`: Added P23 copy rows to the Copy table.

### Verification

- Unit tests (`packages/export/src/png.test.ts`, `apps/demo/src/export-dialog.test.tsx`): failed before fix, passed after fix.
- E2E (`apps/demo/e2e/export-perf-task140.test.ts`):
  - `P23: PNG export shows size, warns on iPhone/iPad limit, refuses above hard limit, and blocks download`
  - `P23 phone: Export dialog captures normal, warning, and refused states at 390x844`
  - Failed (`3 failed`) on `main 5b877c9`; passed (`3 passed`) on `task/140`.
  - Desktop (`1440×900`) and phone (`390×844`) screenshots captured for normal, warning, and refused states during the Playwright run:
    - `export-desktop-normal.png`
    - `export-desktop-warning.png`
    - `export-desktop-refused.png`
    - `export-phone-normal.png`
    - `export-phone-warning.png`
    - `export-phone-refused.png`

## 2. Work 2 — P8 10,000-Object Board Pen Input Cost

### Measurement (`tools/perf/pen-input.perf.ts` on `friday`, 200-move stroke on `board-39.blanco`)

- **Baseline (`23f8253`, before fix):**
  - Tail latency: `p95 = 116.3 ms`, `max = 174.5 ms`
  - Top CPU costs (CDP Profiler): Konva rebuilding/redrawing ~300 visible `shapes` nodes (`konva.js` `measureText` 663.28 ms, `constructor` 553.45 ms, `measureSize` 500.17 ms, `setAttr` 422.2 ms, `_setTextData` 413.24 ms, `fillText` 367.38 ms) and `buildRenderModel` (`packages/konva/src/render-plan.ts:37`, 552.95 ms) rebuilding 10,000-node maps on every move.
- **Fixes (`551afad`):**
  - `packages/konva/src/render-cache.ts`: Cache `baseModel` (`preview: null`) and build preview-only `RenderModel` in `O(|preview|)` via `overlayMap` without rebuilding 10,000-node maps/transforms.
  - `packages/konva/src/stage.ts`: Track `lastShapes: ShapesState | null`; when `shapesClean` is true, skip `shapes.destroyChildren()`, `shapes.setAttrs()`, non-preview `plan` items, and `shapes.draw()`, painting only `overlay`.
- **After (`551afad`, `friday/t22h`):**
  - `p50 = 29.10 ms`, `p95 = 29.60 ms`, `min = 24.0 ms`, `max = 31.5 ms` (~3.9× `p95` reduction).
  - Top remaining non-idle CPU costs: `hitTest` (`packages/konva/src/hit-test.ts:26`, 597.58 ms), `get` (`packages/konva/src/render-cache.ts:12`, 274.06 ms), `walk` (`packages/konva/src/hit-test.ts:79`, 258.39 ms), `renderPlanFromModel` (`packages/konva/src/render-plan.ts:104`, 205.93 ms).
  - `tools/perf/pan.perf.ts` on `friday` (`551afad`): `1 passed (5.1m)`.

## 3. Work 3 — Camera-Timed Tests & Shared Projection Helper

### Changes

- `packages/konva/src/stage.ts` & `apps/demo/src/index.tsx`: Maintained `data-camera-settled` on `[data-blanco-stage]` and exposed `window.__blancoTest.cameraSettled()`.
- `apps/demo/e2e/camera-projection.config.ts`: Added shared `projectWorldBox(page, world)`, `projectNode(page, nodeId)`, and `waitForCameraSettled(page)`.

### Migrated Tests & Caught Mutations

1. `apps/demo/e2e/motion-presence-task133a.test.ts`: Checks `cameraSettled() === false` at 50 ms and `waitForCameraSettled(page)` after 300 ms (and `cameraSettled() === true` under reduced motion). Catches `motion.camera = 0` (missing glide).
2. `apps/demo/e2e/sections.test.ts`: `frame()` uses `waitForCameraSettled(page)` + `projectWorldBox(...)`. Catches `frameWorkspace` center offset regressions.
3. `apps/demo/e2e/camera-placement-task136.test.ts`: P3 and P7 use `projectNode(...)` and `waitForCameraSettled(page)`. Catches missing header pill / dock avoidance in paste and Move to frame.
4. `apps/demo/e2e/tools-task137.test.ts`: Uses `projectNode(page, ...)` to verify screen-space placement of clicked and dragged rectangles. Catches coordinate-frame offset bugs.
5. `apps/demo/e2e/outline-board.test.ts`: Waits for `waitForCameraSettled(page)` after outline jumps. Catches missing camera jump on outline selection.

### Remaining Timer Waits Left for Later

- `apps/demo/e2e/asset-preview.test.ts:108` (`waitForTimeout(250)`)
- `apps/demo/e2e/chrome-task142.test.ts:123` (`waitForTimeout(600)`)
- `apps/demo/e2e/fab.test.ts:50` (`waitForTimeout(50)`)
- `apps/demo/e2e/sequence.test.ts:31` (`waitForTimeout(50)`)
- `apps/demo/e2e/rack.test.ts:47` (`waitForTimeout(50)`)
- `apps/demo/e2e/touch-drag.ts:3` (`setTimeout(resolve, 100)`)

## 4. Work 4 & Work 5 — Single Reframe for Outline Jumps & Preview-Only Edges

- **Work 4 (`39d6647`):** Added `onFramed` callback in `packages/react/src/workspace-camera.ts` and `framed` guard in `packages/react/src/board-sections.tsx` so an outline jump performs a single `core.view.set` reframe without a second reframe when the `"Back to outline"` chip settles. Verified in `packages/react/src/board-sections.test.tsx` (`Review`, `centreY 265 vs 499`) and `apps/demo/e2e/export-perf-task140.test.ts` (`Outline jump triggers a single camera reframe`).
- **Work 5 (`d423e28`):** Updated `packages/konva/src/stage.ts` so preview-only `edge` plan items draw from `model.edgesById` on `overlay` without requiring a `SceneIndex` record. Verified in `packages/konva/src/stage-cache.test.ts` (failed with 0 `Line`s before fix; passed after).

## 5. Verification Summary

- **Local (`VITEST_MAX_WORKERS=3 npm run check`):** Prettier, ESLint (`--max-warnings 0`), TypeScript `typecheck`, and Vitest (`171` test files, `1615` tests passed).
- **Playwright on `friday` (`abe006f`):**
  - Default suite: `442 passed`, `1 failed` (`e2e/fixtures-10000.test.ts:8:1` — generated `tools/perf/fixtures/board-39.blanco` is gitignored and absent in the fresh `t140a` worktree).
  - Shared suite (`-c e2e/shared-server.config.mjs`): `33 passed`.
  - Offline suite (`-c playwright.offline.config.mjs`): `4 passed`.
