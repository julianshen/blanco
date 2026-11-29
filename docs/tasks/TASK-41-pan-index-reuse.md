# TASK-41: no scene-derived work on camera-only frames (A-09 pan)

Write directory: `packages/konva/src/` only. Do not edit `packages/react`, `packages/editor` or any
plugin; other agents are editing them. Never check out, restore or stash any file.

Read: `docs/tasks/reports/TASK-40-pan-diagnosis-codex.md` (candidate 1, and "Where the frame goes");
`docs/specs/architecture.md` around line 138 (camera transform first, one preview per frame);
`packages/konva/src/` (render model, spatial index, stage); `tools/perf/` (the measurement).

## Problem

On a camera-only frame (pan or zoom, no scene, preview or registration change) the stage rebuilds
the spatial index of an unchanged scene (27 ms median at the phone proxy), runs a quadratic orphan
membership check (10 ms), and recomputes paint order. None of it depends on the camera.

## Change

- Cache the index, orphan membership and paint order on the identity of their inputs: the scene
  snapshot (or its revision), the preview, the set of registered shapes and painters, and any
  dependent bounds. A camera change alone reuses them; a change to any input rebuilds them.
- Replace the quadratic orphan check with a `Set` lookup.
- Keep the visible query per frame (it is cheap: 0.4 ms p95).
- No module-level caches (hard rule 3): the cache belongs to one stage instance and is released on
  dispose.

## Tests (first, in `packages/konva`)

- A camera-only update does not rebuild the index (count builds through an injected or observable
  seam, not by timing).
- Each invalidation input rebuilds it: new snapshot, edited text that changes bounds, preview
  start and end, shape or painter registration and its cleanup, reparent.
- Visible set and hit order after a reparent and during a preview equal those from a fresh stage
  built on the same state.
- Two stages on one page keep separate caches (D-05).

## Measure

Run `npx playwright test -c tools/perf/playwright.config.ts pan.perf.ts` before and after, on the
same machine, and report both p95 values for desktop and phone proxy. Expect the phone proxy to
remain above target until the availability work (diagnosis candidate 2) lands; report the number
either way.

## Report

`docs/tasks/reports/TASK-41-opencode.md`, Prettier-formatted, with the scoped done-check output
(vitest, typecheck, eslint, prettier for `packages/konva`) and the before/after numbers.
