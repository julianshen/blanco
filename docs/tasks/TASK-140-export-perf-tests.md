# TASK-140: Export size, input cost, camera-timed tests

Polish round 2 (`POLISH-ROUND-2.md`), phase 2. Base: `main` at `5b877c9` (TASK-137 merged).
Agent: Antigravity. Branch: `task/140`. Report: `docs/tasks/reports/TASK-140-antigravity.md`.

Before you start, read:

- P8 and P23 in `docs/tasks/reports/REVIEW-5-hands-on.md`;
- A-09 in `docs/specs/acceptance.md`;
- the "Camera-timed tests" row at the end of `POLISH-ROUND-1.md`;
- the follow-ups in PR #10 (TASK-137) and PR #11 (`docs/tasks/CI-sections-camera.md`).

## Problems

- **P23. A large PNG export gives no size or memory warning.**
  - `exportPng` in `packages/export/src/png.ts` checks only 16,384 px per side.
  - A 16,000 × 16,000 export passes that check. It allocates about 1 GB of RGBA and can crash the tab.
  - On iOS Safari, anything over 16,777,216 px (4096²) fails silently.
  - The Export dialog (`apps/demo/src/export-dialog.tsx`) shows no output size before export.
- **P8. Input on the 10k board is slow on friday.**
  - Each pen move costs about 200 ms.
  - Pan p50 is 367 ms at 28%.
  - friday has no GPU, so part of this may be rasterisation. Measure first, and fix only the CPU-side costs you can show.
- **Camera-timed tests.** Some browser tests sample the camera at a fixed clock step, or click at fixed coordinates.
  - `motion-presence-task133a.test.ts:82` reads canvas pixels 50 ms into the Fit glide. It failed on CI in PR #4 and PR #10.
  - About 14 e2e files click at hard-coded positions, so they break when placement or the camera changes.
- **The chip and the camera move each other (PR #11 follow-up).**
  - In focused section navigation, the "Back to outline" chip is placed beside the target. That changes the clear workspace, which reframes the camera, which moves the chip again.
  - #11 caps this at 4 reframes and freezes the chip after that, so the end state is consistent. The camera still jumps between two centres up to 4 times.
- **Preview-only edges are not drawn (PR #10 follow-up).**
  - Since TASK-137, preview-only items stay out of the SceneIndex.
  - The stage draws preview-only nodes from `model.nodesById`. Its edge branch still needs an index record.
  - Nothing creates a preview-only edge today, but a plugin could.

## Work

### 1. PNG size (P23)

- **Limits.** Keep them in one place in `packages/export` as `[draft]` constants, and export them for the dialog.
  - **Warn** above 16,777,216 output pixels: the iOS Safari canvas limit, about 64 MB of RGBA.
  - **Refuse** above 268,435,456 output pixels (the Chromium canvas area limit) or above 16,384 px per side.
  - The owner has not chosen these values. Record them in the report as `provisional`.
- **`exportPng`.** Return `TOO_LARGE` for the refuse case, with a message that gives the pixel size and the limit. The dialog already adds "Choose a lower scale or export a section."
- **Export dialog, PNG only:**
  - show the output size (for example "6,400 × 4,800 px, about 117 MB in memory") and update it when the scale or the scope changes;
  - above the warn limit, show a warning in `text.warning` (with `status.warning` for an icon, if used), with copy that names iPhone and iPad;
  - above the refuse limit, disable Export and explain why.
  - Read colours and sizes from `@blanco/theme`, and add any new copy to the Copy table in `design-system.md`.

### 2. Input cost on the 10k board (P8)

1. **Measure first.**
   - Add a perf test in `tools/perf` (next to `input.perf.ts` and `pan.perf.ts`) that draws a 200-move pen stroke on the 10,000-object fixture.
   - Record the per-move cost, from pointer event to painted frame, at p50 and p95.
   - Run it and `pan.perf.ts` on friday, before and after your change.
   - CI generates the fixture (`tools/perf/generate-board.mjs`). Generate it locally the same way. Don't commit it.
2. **Profile one pen move** with the Chrome DevTools protocol (`Profiler` or `Tracing`). Report the top costs.
3. **Fix only the CPU costs you can show.** Examples: a full shapes-layer redraw per preview change, an index query per move, or React re-rendering chrome on each move.
4. **Report the before and after numbers.**
   - If what remains is GPU rasterisation, say so. Hands-on review 6 measures A-09 on a machine with a GPU.
   - Don't add a frame-time gate to CI.

### 3. Camera-timed tests and a projection helper

- **Helper.** Add one shared e2e helper in `apps/demo/e2e/` that returns an object's on-screen centre and box. It reads `window.__blancoTest` (camera, snapshot) and the stage's bounding box. Use it in place of hard-coded click coordinates.
- **Waiting on the camera.** Expose the camera animation's progress or a "settled" flag through `__blancoTest`, if it isn't already there. Tests should wait on that, not on a fixed `clock.runFor`.
- **Which tests to migrate:**
  - Fix `motion-presence-task133a.test.ts` (the glide check) and `sections.test.ts` this way.
  - Also migrate the tests that click fixed coordinates near objects the camera or placement can move: start with `camera-placement-task136`, `tools-task137` and `outline-*`.
  - List any you leave for later in the report.
  - Keep every assertion's meaning. A migrated test must still fail when the behaviour breaks: for each migrated test, show one mutation that it catches.

### 4. Remove the chip and camera loop

- Compute the navigation workspace with the chip at its final slot, or leave the chip out of the workspace while the camera reframes, so one jump is one reframe.
- Keep #11's budget as a guard, and add a unit test showing one reframe per jump in the case from #11: target "Review", centreY 265 vs 499.

### 5. Draw preview-only edges

- Draw preview-only edges the same way as preview-only nodes: from the model, on the overlay layer, when there is no index record.
- Add a konva unit test.

## Tests

- **Unit tests** for:
  - the PNG limits (at, below and above each limit);
  - the dialog size text;
  - the single reframe;
  - the preview-only edge.
- **Browser tests** in `apps/demo/e2e/export-perf-task140.test.ts`:
  - P23: choose a scale that passes the warn limit on the example board, and check that the warning and the size appear; choose one past the refuse limit, and check that Export is disabled and nothing downloads;
  - the outline jump: one reframe only (count camera changes through `__blancoTest`).
- **Each new test fails on `5b877c9`.** Say so in the report.
- **Run all three browser suites on friday:** default, `-c e2e/shared-server.config.mjs` and `-c playwright.offline.config.mjs`.
  - PR #10 needed a fourth fix round because only the default suite was run.
  - Use your runner with the `task/140` worktree.

## Out of scope

- GPU or WebGL rendering;
- changing the A-09 targets;
- connector routing (N15);
- Safari and iOS testing;
- the export pipeline beyond PNG size.

## Done when

- `npm run check` passes.
- The new tests pass on the branch and fail on `5b877c9`.
- All three browser suites pass on friday.
- The report includes:
  - the perf numbers before and after;
  - the profile summary;
  - the migrated-test list with their mutations;
  - desktop (1440 × 900) and phone (390 × 844) screenshots of the Export dialog: normal, warning and refused.

Reply `DONE task/140 <sha>`.
