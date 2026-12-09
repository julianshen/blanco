# TASK-137 Report — Tools: arm then place; Pen (Antigravity)

Base: `main` at `5c3d89e`. Branch: `task/137`.

## Summary of Changes

### 1. Pen Tokens, Geometry Thinning, and `core.freehand` `stroke` + Dot Support (`28a61c4`)

- **`docs/design/tokens.json` & `packages/theme/src/tokens.ts`**: Added `pen.width.thin` (`1`), `pen.width.medium` (`2`, matching existing default), and `pen.width.thick` (`4`) next to `pen.tension` (`0.35`), and regenerated via `node tools/design/generate-theme.mjs`.
- **`docs/design/design-system.md`**: Added `"Keep placing"` to the Copy table (`Sticky placement hint`).
- **`packages/geometry/src/freehand.ts` & `packages/geometry/src/index.ts`**: Added pure `thinPolyline(points, tolerance = 1.5)` using Ramer–Douglas–Peucker in canvas units (keeps endpoints, preserves a single-point dot `[p0]`, and bounds perpendicular deviation within `tolerance`).
- **`packages/rules/src/core/shapes.ts`**: Added optional `[draft]` `stroke` colour token prop to `core.freehand` (`checkAllowedKeys(node.props, ["points", "width", "stroke"])`), validated via `isTokenOrNull`.
- **`contracts-draft/` check**: Searched `contracts-draft/` for `freehand` and `Pen`; zero files reference `core.freehand` on `5c3d89e`.
- **`packages/konva/src/painters.ts`**: `core.freehand` now resolves `node.props["stroke"]` (falling back to `"text.primary"` for old strokes) and paints a single-point dot (`points.length === 2`) as an `Ellipse` of radius `strokeWidth / 2`.
- **`packages/export/src/svg.ts`**: `core.freehand` SVG export now resolves `styleColor(node.props["stroke"], "text.primary")`, matching Konva and PNG output.

### 2. Pen Tap Dot, Commit Thinning, Incremental `O(n)` Preview, and Width/Colour UI (`818e16d`)

- **`packages/react/src/pen-options.ts` & `packages/react/src/pen-panel.tsx`**: Added per-board `createPenPreferences()` (not persisted in the scene) and shared `PenWidthControl` (`Thin`, `Medium`, `Thick` with visual previews) + `PenPanel`.
- **`packages/react/src/color-picker.tsx`**: Added `kind="pen"` with `Ink` (`"text.primary"`) plus the existing `shapeExtras` and `shapePalette` swatches.
- **`packages/react/src/chrome-actions.ts` (`penTool`) & `packages/react/src/phone-interaction.ts`**:
  - Incremental preview appends `(point.x, point.y)` in-place to a growing `flatPoints: number[]` array (`O(1)` per move, `O(n)` total) instead of calling `points.flatMap(...)` on every move.
  - Tap with no movement creates a single-point dot (`[0, 0]`) with current `width` and `stroke`.
  - Multi-point strokes run `thinPolyline(points)` once on commit.
- **`packages/react/src/board-chrome.tsx`, `packages/react/src/phone-toolbar.tsx`, `packages/react/src/panels.tsx`**:
  - Desktop shows `PenPanel` anchored above the Pen button when Pen is armed; Phone shows `PenWidthControl` and Pen colour selector in the `Pen tools` bar next to `Done`.
  - Selected `core.freehand` in the inspector replaces the bare `width` number input with `PenWidthControl` and renders the `Stroke` colour picker (`kind="pen"`).

### 3. Generalised Arm-then-Place Tool (`83a34ee`, `c646d88`, `6da8a26`)

- **`packages/react/src/place-tool.ts` & `packages/react/src/canvas-editing.ts`**: Generalised `TEXT_TOOL_ID` into `createPlaceTool(type, writable, openText, place)` for `core.sticky`, `core.rect`, `core.ellipse`, `core.diamond`, `core.section`, and `core.text`.
  - Hovering with a fine pointer shows a ghost preview at default size (`setPreview`, never in history, ignoring `__place_ghost__` in hit tests).
  - Click places centred on pointer; drag shows marquee and sizes from drag rectangle (`>= 16`).
  - Clicking an existing object places on top for Sticky/Shapes/Section; Text keeps click-to-edit.
  - On placement, single-use tools return to `Select` immediately while the text/label/title editor opens focused.
- **`packages/react/src/board-provider.tsx` & `packages/react/src/board-chrome.tsx` & `packages/react/src/board.tsx`**:
  - `actionCommand` arms tools (`core.tool.set`) instead of inserting immediately.
  - `Enter` on the stage/board with a place tool armed places at the centre of the usable workspace via `freeInsertPose` (yielding `board.tsx` `Enter`-to-edit when a place tool is armed).
  - `Escape` disarms back to `Select` with nothing created; tool shortcuts switch tools when no editor is open (`P4`).
  - Added per-board `Keep placing` switch (`role="switch"`, not saved, `>= 44×44` target on phone); Escape or switching tools turns it off.
- **`packages/react/src/phone-interaction.ts` & `packages/react/src/phone-toolbar.tsx`**: Text, Rectangle, Ellipse, Diamond, and Section arm placement mode on phone with `"Tap to place …"` hints and `Keep placing` on Sticky.

## Existing Tests Updated for Arm-then-Place

- **`packages/react/src/chrome.test.tsx`**: Updated 4 tests (`D-05` x2, `hard rule 8`, `TASK65-05`, `R-29`) to press `Enter` after arming `Sticky note` or `Section`.
- **`packages/react/src/inspector.test.tsx`**: Updated `RV25-14` to test empty numeric validation on a plugin node (`vendor.test.widget`) since `core.freehand` `width` is now `Thin`/`Medium`/`Thick` buttons.
- **Browser tests (`apps/demo/e2e/`)**:
  - `a11y.test.ts`, `conformance-rule-10.test.ts`, `connector-gestures.test.ts`, `export-fidelity.test.ts`, `files.test.ts`, `focus-transient-task143.test.ts`, `header-rebuild.test.ts`, `idb-upgrade.test.ts`, `insert-placement.test.ts`, `insert-visible.test.ts`, `inspector-card.test.ts`, `keyboard-editing-task136.test.ts`, `layout-guide.test.ts`, `motion-presence-task133a.test.ts`, `polish-colour.test.ts`, `section-title.test.ts`, `split-views.test.ts`, `stage.test.ts`, `start.test.ts`, `ui-font.test.ts`: Added `Enter` (and `Escape` to close the opened editor where a subsequent step clicks or inspects) after arming `Sticky note`, `Rectangle`, or `Section`.
  - `phone.test.ts` & `section-title.test.ts` (phone): Added `touchscreen.tap` on the canvas after tapping `Text` or `Section`.
  - `text-tool-create.test.ts`: Updated line 140 to assert `Select` is `aria-pressed="true"` while the newly placed text block's editor is open (tool returns to `Select` on placement per TASK-137).

## Verification

- **Before-fix failure confirmations on `5c3d89e`**:
  - `packages/geometry/src/freehand.test.ts`: failed (`thinPolyline is not a function`).
  - `packages/rules/src/core/core.test.ts`: failed (`Unknown property stroke` on `core.freehand`).
  - `packages/export/src/export-fidelity-svg.test.ts`: failed (`stroke="#b6d8ed"` absent; exported `#292735`).
  - `packages/konva/src/painters.test.ts`: failed (dot painted `Line` instead of `Ellipse`).
  - `packages/react/src/pen-tool.test.tsx`: failed (`./pen-options` absent; `penTool` not exported, `flatMap` rebuilt on every move, `< 2` points dropped tap).
  - `packages/react/src/inspector.test.tsx` (`TASK-137 P20`): failed (bare `<input aria-label="width">` rendered).
  - `packages/react/src/place-tool.test.tsx`: failed (`./place-tool` absent; `actionCommand("sticky")` returned `core.node.create`).
- **Mutation checks**:
  - Reverting `thinPolyline` in `chrome-actions.ts` fails `pen-tool.test.tsx` (`points.length < 100`).
  - Reverting `stroke` colour in `export/src/svg.ts` fails `export-fidelity-svg.test.ts` (`stroke="#b6d8ed"`).
  - Reverting `actionCommand` to `core.node.create` fails `place-tool.test.tsx` (`actionCommand arms sticky`).
  - Reverting `placeTypeForTool` guard in `board.tsx` fails `e2e/tools-task137.test.ts` (`Enter with Shapes armed`).
