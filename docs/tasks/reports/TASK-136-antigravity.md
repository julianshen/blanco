# TASK-136: Camera and placement

Branch: `task/136` (rebased onto `origin/main` at `3d146a4`).

## Kept from OpenCode (`4d1a1aa`)

- `docs/design/tokens.json`, `tools/design/generate-theme.mjs`, `packages/model/src/canvas-metrics.generated.ts`, `packages/theme/src/tokens.ts`: `camera.zoomMin` (`0.01`) and `camera.zoomMax` (`4`) tokens and generated metrics.
- `packages/editor/src/camera-fit.ts`, `packages/editor/src/commands.ts`, `packages/editor/src/camera-range.test.ts`: `clampZoom`, `clampCamera`, `fitCamera` range clamping, and `camera-range.test.ts`.
- `apps/demo/src/board-camera.tsx`: `userSet` guard so the K7 fallback camera is not written to `localStorage`, and clamping restored cameras around viewport centre.
- `packages/react/src/board-clipboard.ts` & `packages/editor/src/insert-placement.ts`: `usableView`, `pasteCentre`, and `gap`/`avoid` support in `freeInsertPose`.

## Additional Fixes & Completions

1. **Zoom range UI limits (`P1`)**
   - `packages/react/src/board-chrome.tsx` & `packages/react/src/phone-toolbar.tsx`: Disabled `Zoom in` at `canvasMetrics.zoomMax` (400%) and `Zoom out` at `canvasMetrics.zoomMin` (1%) using `reason`.
   - `packages/editor/src/camera-fit.ts`: Typed `maxZoom: number = canvasMetrics.zoomMax` so callers passing `1` or dynamic zoom compile cleanly.
2. **Paste at pointer (`P3`)**
   - `packages/react/src/board-chrome.tsx`: Declared `lastPointer` ref, cleared `lastPointer.current` when pointer leaves `[data-blanco-stage]` or `[data-blanco-board]`.
   - `packages/editor/src/object-commands.ts`: Fixed `core.template.insert` so `at` without `position` does not throw, and guarded `fitCamera` with `viewport`.
3. **Move to frame camera pan (`P7`)**
   - `packages/react/src/workspace-camera.ts`: Updated `revealWorkspace` to pan just enough at the current zoom when a moved object fits inside the usable workspace, preserving zoom and clearing `.blanco-dock` / `.blanco-header`.
   - `packages/react/src/selection-bar.tsx` & `packages/react/src/section-list.tsx`: Trigger `revealWorkspace` in `requestAnimationFrame` after `MOVE_TO_FRAME`.
4. **Section placement & Move to frame layout (`P19`)**
   - `packages/editor/src/object-commands.ts`: Resolved bound and elbow connector paths via `resolveConnectorEndpoints` + `connectorPath` in `sectionPlacement` so new sections avoid all connectors with a `gridStep` (16) gap.
   - `packages/editor/src/frame-placement.ts`: Removed `titleBand` from `minY` (`minY: inset`) and sorted `rows` ascending so Move to frame lays out from the frame's top-left inner padding with even gaps and no empty top band.

## Tests & Mutations

- Unit tests:
  - `packages/editor/src/camera-range.test.ts` (5/5)
  - `packages/editor/src/object-commands.test.ts` (`P3` paste at pointer, `P19` section avoiding bound connector)
  - `packages/editor/src/frames-panels-placement.test.ts` (`N7`, `G-19`, `M4`, `P19`)
  - `packages/react/src/chrome.test.tsx` (`P1` Zoom in/out disabled at 400%/1%)
  - `packages/react/src/workspace-camera.test.tsx` (`P7` `revealWorkspace` pan)
  - `apps/demo/src/board-camera.test.tsx` (`P11` K7 fallback not saved)
- Mutations verified:
  - Removed `clampZoom` from `core.view.zoom` in `packages/editor/src/commands.ts` -> `camera-range.test.ts` failed (`3.814697265625` vs `4`).
  - Ignored `at` in `copyPlacement` in `packages/editor/src/object-commands.ts` -> `object-commands.test.ts` (`P3`) failed (`100` vs `600`).
  - Removed `if (!userSet) return;` in `apps/demo/src/board-camera.tsx` -> `board-camera.test.tsx` (`P11`) failed (`localStorage` wrote fallback camera).
- Browser tests (`apps/demo/e2e/camera-placement-task136.test.ts`):
  - Verified selectors: `"Blank board"` (`apps/demo/src/start-page.tsx:262`), `"Save state"` (`packages/react/src/board-chrome.tsx:1000`), `"Zoom level"` / `"Zoom in"` / `"Zoom out"` (`packages/react/src/board-chrome.tsx:1498-1518`), `"Selection actions"` (`packages/react/src/selection-bar.tsx:625`), `menuitem` `sectionName(section)` (`packages/react/src/selection-bar.tsx:651`).
