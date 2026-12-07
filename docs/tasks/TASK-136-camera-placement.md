# TASK-136: camera and placement (polish round 2; R-29, review 5 P1, P3, P7, P11, P19)

Read `docs/tasks/README.md` (pull request flow) and `docs/tasks/POLISH-ROUND-2.md`. Steps and
screenshots for each item are in `docs/tasks/reports/REVIEW-5-hands-on.md`. Base: `origin/main`.
Branch: `task/136`.

Do not change the insert tools (TASK-137 owns arm-then-place), `packages/konva` or the chrome
panels (TASK-139). Never check out, restore or stash a file you did not change.

## Repros (build `5c4f076`, 1440 × 900)

- **P1.** Ctrl+wheel up, or press Zoom in, repeatedly. Zoom passes 10,000% and reaches
  1,122,500%. Zooming out reaches "0%" and the board disappears. The only clamp is
  `GEOMETRY_MIN_ZOOM` and `GEOMETRY_MAX_ZOOM` (1e-6 to 1e6), which are numeric limits, not a
  usable range.
- **P3.** Select objects and press Ctrl+C. Move the pointer to an empty spot and press Ctrl+V.
  The copy lands at the top right, under the Search/Export pill and partly off-screen.
- **P7.** Move a sticky into a full frame. The frame grows, but the sticky ends up under the dock
  and the camera does not follow.
- **P11.** Open a board on the phone. The desktop camera falls back to Fit (K7), and that
  fallback camera is saved. The desktop then reopens the board at 31% in the top-left corner.
- **P19.** A new section can land across connectors and touch other objects. Move to frame
  leaves an empty top band and uneven gaps.

## Work

### 1. Zoom range

Set the zoom range to 1% to 400%. This is a `[draft]` value; Miro uses the same range.

- Add `camera.zoomMin` and `camera.zoomMax` to `docs/design/tokens.json`, next to `pen.tension`.
  This brief permits that edit.
- Expose both through `tools/design/generate-theme.mjs` in `packages/model/src/canvas-metrics.generated.ts`.
- Clamp every camera change to this range:
  - wheel zoom, pinch, Zoom in, Zoom out and the % menu;
  - Fit, search and outline jumps;
  - a restored saved camera.
- The geometry constants stay as they are.
- When zoom reaches the range limit, Zoom in or Zoom out is disabled.

### 2. Paste

Paste places the copy centred at the pointer when the pointer is over the canvas. Otherwise it
goes in the centre of the view. In both cases it then moves to the nearest free spot that is
clear of the floating chrome. Duplicate keeps its current offset. The paste stays one
transaction.

### 3. Move to frame

When a frame grows, or an object is moved into it, the camera pans just enough to keep the moved
object visible and clear of the dock and the bars. Use the same animation and reduced-motion rule
as the outline jump.

### 4. Fallback camera

A camera that the K7 fallback computes is not saved. Only a camera the user sets is saved, as
before.

### 5. Section placement and Move to frame layout

- A new section goes at a free spot that does not cross connectors or touch other objects. Keep
  a gap of one minor grid step.
- Move to frame lays objects out from the frame's top-left inner padding, with even gaps and no
  empty top band.

## Tests (cite the IDs; each fails on `5c4f076`, so say so)

- **Unit tests** in `packages/editor`:
  - the zoom clamp at both ends, for every entry point;
  - the paste position, with and without a pointer;
  - section placement that avoids connector paths.
- **Browser tests**, in `apps/demo/e2e/camera-placement-*.test.ts`:
  - 30 Ctrl+wheel steps up stop at 400%, and 30 steps down stop at 1%, and the readout matches;
  - Zoom in is disabled at 400%;
  - Ctrl+V with the pointer over an empty spot puts the copy's centre within 24 px of the
    pointer, and it does not intersect the pill;
  - after Move to frame grows a frame, the moved object's box is inside the visible area
    and clear of the dock;
  - a phone visit followed by a desktop reload restores the desktop camera the user set.
- **Mutations** (each must fail):
  - remove the clamp from the wheel path;
  - paste at the old origin;
  - save the fallback camera.

## Gate and evidence

Run `VITEST_MAX_WORKERS=3 npm run check` and the three browser suites on friday.

Screenshots at desktop and phone size, before and after:

- the zoom readout at its maximum;
- a paste at the pointer;
- Move to frame after the frame grows.

Report: `docs/tasks/reports/TASK-136-opencode.md`. Commit to `task/136`, push only that branch,
and tell the coordinator the head commit.
