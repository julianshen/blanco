# TASK-151: Minimap, mouse or trackpad setting, object dimensions (R3-D)

Polish round 3 (`POLISH-ROUND-3.md`), task R3-D, phase 2.

- **Base:** `main` at `9b80968` (R3-C merged). **Branch:** `task/151`. **Report:** `docs/tasks/reports/TASK-151-codex.md`.
- **Agent:** Codex.
- **Order:** do the items in the order below; they are ordered by priority. Commit each numbered item on its own, with its tests, once it passes. If your quota is about to run out, stop at a commit boundary and reply `PARTIAL`. Do not stop at a checkpoint for any other reason.

Read first:

- X-03, X-07 and X-10 in the "Competitor gaps" section of `docs/specs/guide-backlog.md`;
- the round rules in `POLISH-ROUND-3.md` (the non-drag path for X-03 is keyboard panning of the minimap viewport);
- E-01 and E-02 in `docs/specs/product.md`; Q-02, Q-03 and Q-06 in the quality spec;
- `docs/design/design-system.md` (zoom controls, settings popover, tooltips, Copy table), `docs/design/tokens.json`, `packages/konva/src/stage.ts` (the `wheel` handler), `packages/react/src/board-grid.tsx` (how the personal Snap to grid and Alignment guides switches are stored), `workspace-camera.ts`, `board-shortcuts.ts` and `chrome-actions.ts`.

## Scope fence

Nothing else runs in parallel; R3-E starts after this merges. Keep to the camera chrome, the wheel and the resize readout. Do not change the palette, context menu, guides, quick-add, tidy, pen tools or placement colours, except to add palette rows and shortcut-sheet rows through the existing tables. Camera changes go through the existing `core.view.*` commands; a new command lands in `packages/editor` with unit tests first, in its own commit. Personal settings are stored the way the Alignment guides switch is, never in the scene, with no transaction.

## Work, in this order

### 1. X-03: minimap

- **Show and hide.** Hidden by default. Toggled by **Shift+M** `[draft: M is already Comment]`, by a "Minimap" switch in the zoom menu, and by a palette row. The choice is personal and survives a reload. Not on the phone layout (no toggle there either).
- **Look.** A small panel in the bottom-right, above the zoom controls, sized from theme tokens (add tokens if none fit) `[draft: about 200 × 140 CSS px]`. It shows the bounds of the whole board's content plus the current view: each top-level object as a simplified filled rectangle in its own fill colour (no text, no strokes), and the current view as an outlined rectangle. When the view is outside the content, the minimap's extent grows to include it. It is drawn in its own small canvas or layer and is never exported.
- **Pointer.** Clicking a point centres the camera there, without changing zoom. Dragging the view rectangle pans continuously. Each pan is a camera move, not a scene change (no history).
- **Keyboard (non-drag path, hard rule 12).** The minimap is one focusable control with an accessible name and a live description of what part of the board is visible `[draft wording, Copy table]`. Arrow keys pan the camera by one step (Shift for a larger step), the same steps as panning with the keyboard elsewhere if such steps exist. Escape returns focus to the canvas.
- **Performance.** The overview of the content is cached and redrawn only when the scene changes (debounced) `[draft]`; a camera move only moves the view rectangle. On the 10,000-object fixture, a 100-step pan with the minimap shown costs no more than 1 ms per frame above the same pan with it hidden (median, measured in the page). Put the check next to `tools/perf/pen-input.perf.ts`; report the numbers; do not add it to CI.

### 2. X-07: mouse or trackpad setting

- A personal **"Scroll wheel"** setting with two choices `[draft labels, Copy table]`, in the same settings area as Snap to grid:
  - **Trackpad (default):** today's behaviour. Scrolling pans in both axes, and pinching or Ctrl/Cmd+scroll zooms at the pointer.
  - **Mouse:** scrolling zooms at the pointer, Shift+scroll pans horizontally, and Ctrl/Cmd+scroll pans vertically `[draft]`. A pinch on a trackpad (which arrives as Ctrl+wheel) must still zoom, so treat a Ctrl+wheel with a fractional `deltaY` or `deltaMode` 0 under 50 `[draft heuristic; write it down]` as a pinch in both modes, and say in the report how reliable that is.
- Zoom steps use the existing zoom limits and anchor at the pointer (E-01). One wheel event is one camera change; nothing enters history.
- The setting is read through the editor or stage options, not a module global; two editors on one page can hold different settings (hard rule 3).

### 3. X-10: object dimensions

- While resizing a selection with the pointer, and while drag-creating a shape, sticky, text box or section, a small readout near the selection shows its width × height in board units, rounded to whole units `[draft]`. For a multi-selection it shows the selection bounds. It follows the handle being dragged and stays on screen. It is on the overlay layer and never exported.
- A personal **"Show dimensions"** switch next to Alignment guides, **on by default** `[draft]`. Not on the phone (no resize handles there); say so in the report if that is wrong.
- The readout is also announced once to screen readers when the gesture ends (for example "Resized to 240 × 160") `[draft copy]`. Keyboard resizing through the inspector's W and H fields is the non-drag path; it already exists.

## Tests

- **Unit tests** for the pure parts: minimap extent and view-rectangle mapping (content only, view outside content, zoomed in and out), click-to-centre mapping, keyboard step; the wheel mapping in both modes, including the pinch heuristic; the dimension text and rounding for single and multi-selections.
- **Browser tests** in `apps/demo/e2e/minimap-wheel-task151.test.ts`, driving real mouse, keyboard and wheel input:
  - Shift+M shows the minimap, the zoom-menu switch hides it, and the choice survives a reload; it is absent on the phone layout;
  - clicking the minimap centres the camera on that point (check the camera and that an object there is now near the view centre); dragging the view rectangle pans; arrow keys on the focused minimap pan; Escape returns focus to the canvas;
  - the minimap's view rectangle moves when the canvas is panned with the wheel;
  - Trackpad mode: wheel pans, Ctrl+wheel zooms; Mouse mode: wheel zooms at the pointer (the point under the pointer stays put), Shift+wheel pans sideways; a pinch-like Ctrl+wheel zooms in both modes; the setting survives a reload;
  - a resize shows the readout with the expected numbers during the drag and hides it on release; drag-creating a rectangle shows it; the switch off hides it; the readout is not in an exported PNG.
- **Each new browser test fails on `9b80968`.** Say so per test.
- **Mutations:** for each item, revert it alone and name the test that fails. Save each diff next to its log.
- **Run all three browser suites on friday** with their configured workers and no retries (worktree `~/prj/t151a`, delete only that). Record the tested SHA at the top of each log, including the `npm run check` log.
- If you change an existing test, list it with the reason, and keep its assertions and inputs; add a new case rather than changing a gesture.

## Rules

- Colours and sizes come only from `@blanco/theme`. New copy goes in the Copy table. Shortcut labels come from one place (`chrome-actions.ts` / `board-shortcuts.ts`).
- No module-level mutable state (hard rule 3); every listener returns a cleanup (hard rule 4). Camera moves and previews never enter history (hard rule 6). Public types never mention Konva (hard rule 2).
- Add feature entries to `.claude/feature-map.yaml` for the minimap, the scroll-wheel setting and the dimensions readout.
- Commit on `task/151` only. Never push.

## Done when

- `npm run check` passes.
- The new tests pass on the branch and fail on `9b80968`.
- All three browser suites pass.
- The report has before and after screenshots, desktop 1440 × 900: the minimap on the example board, the minimap with the view outside the content, the zoom menu with the switch, the settings with Scroll wheel and Show dimensions, a resize with the readout, drag-creating a shape with the readout; phone 390 × 844: the zoom menu without the minimap switch.

Reply `DONE task/151 <sha>`, or `PARTIAL task/151 <sha>` with the items left.
