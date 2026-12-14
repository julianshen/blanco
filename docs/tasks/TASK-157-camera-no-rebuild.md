# TASK-157: Pan and zoom without rebuilding the scene (R4-A)

Polish round 4, ballot item B01, voted 12/12 and marked "must" by all four reviewers (`reports/review7/TALLY.md`). The owner says Blanco feels slow on the desktop (review 7, D1).

- **Base:** `main` at `9253867`. **Branch:** `task/157`. **Report:** `docs/tasks/reports/TASK-157-<agent>.md`.

## The problem

In `packages/konva/src/stage.ts:538-561`, `shapesClean` is false whenever the camera's zoom or offset changes. Then `shapes.destroyChildren()` runs and every visible item is rebuilt, although the camera is already applied as layer attributes (`shapes.setAttrs(camera)`).

Claude and OpenCode measured this on friday with 128 stickies. Pan and zoom fall 3–6 frames behind the input, with long tasks up to 106 ms. A profile shows destroy, create, `setAttrs`, `_setTextData` and `measureSize` taking most of the time. Sticky drag and pen stay at 60 fps, because they draw on the overlay layer.

Also:

- `apps/demo/src/board-camera.tsx:37-46` writes the camera to `localStorage` on every camera change, which means every pan frame.

## What to do

- **On a camera-only change, keep the Konva nodes** and update only the layer transform. Find out what else depends on the camera before you change anything:
  - viewport culling: add nodes that come into view and remove nodes that leave it, rather than rebuilding;
  - level of detail by zoom band: rebuild only the items whose band changes, or rebuild once when the zoom gesture ends;
  - text and stroke sizes that scale with zoom;
  - focus rings and anything else drawn in screen pixels.

  Each of these must look the same as it does today.

- **Throttle the camera write** in `board-camera.tsx`: write when the camera settles, not on every frame. A reload must still restore the last camera.
- **Add a performance test** that pans and Ctrl+wheel-zooms a 200-object board with real input and records frame intervals. Set its threshold from your measurement on friday before the fix, for example "p90 at most half of the base measurement". The test must fail on `9253867`.
- **Tests:**
  - keep every existing stage and rendering test green;
  - add a unit test that a pure camera change does not recreate the nodes, for example by keeping node identity across a pan;
  - add a browser pixel test that an object drawn after a pan and zoom is in the same place as one drawn after a fresh load at the same camera.

## Evidence

- Before and after frame intervals (median, p90, max, long tasks) for a hand pan, a wheel pan and a Ctrl+wheel zoom at 1, 32, 128 and 200 objects on friday.
- A screenshot pair at 1440 × 900 after a pan and zoom, before and after, to show nothing moved.
- Mutation check: put back the unconditional `destroyChildren()` and show that the new tests fail.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t157a`, and delete only that. Put the tested SHA at the top of each log.

## Rules

- Only the camera path in `packages/konva` and `apps/demo/src/board-camera.tsx`, plus tests.
- The hard rules in `CLAUDE.md` apply. Hard rule 6: a drag preview never enters history.
- Commit on `task/157` only, and never push.

Reply `DONE task/157 <sha>` or `PARTIAL task/157 <sha>`.
