# TASK-41: no scene-derived work on camera-only frames

Camera-only frames now reuse the spatial index, orphan membership, paint order and world transforms
for one stage. A new snapshot, revision, preview, or shape/painter registration change rebuilds
them. The quadratic orphan check is a `Set` lookup, and the per-frame `previewIds` growth loop moved
into the cached model.

## Change

- `render-cache.ts` (new) owns the index for one stage. It compares the scene snapshot identity,
  `snapshot().seq`, the preview identity, and the shape and painter identities of every type that
  appears in the effective scene. Unchanged inputs reuse the cached `RenderModel`; any change
  rebuilds the index and the model. `onBuild` is the observable seam and `builds()` is for tests.
  `dispose()` releases the index and cached references and is safe twice. No module-level state.
- `render-plan.ts` now builds a `RenderModel` once per scene/preview change: merged preview,
  node/edge maps, preview descendants BFS, sibling order, ordered nodes and edges, memoised world
  transforms, rank maps and the type list. The orphan pass uses a `Set` of ordered ids instead of
  `orderedNodes.includes`. `renderPlanFromModel` keeps only the viewport query, candidate
  selection, detail level and output ordering per frame. `renderPlan` remains as a compatibility
  wrapper that builds a fresh model.
- `stage.ts` prepares the cache on every draw and pointer resolution. A camera-only draw calls
  `prepare` with the same scene, seq and preview, receives the cached model, and runs only the
  visible query and paint. The preview overlay ids come from the cached `previewDirtyNodes` and
  `previewEdgeIds` instead of a scene-wide growth loop. It subscribes to availability so a plugin
  registration change requests a frame, adds `StageOptions.onIndexBuild`, and disposes the cache on
  stage disposal.

## Tests

New: `packages/konva/src/render-cache.test.ts` (7 tests) and
`packages/konva/src/stage-cache.test.ts` (3 tests, jsdom).

- `TASK-41: camera-only frames reuse the index, order and plan`: two plans with different camera
  translate values keep `builds()` at 1.
- `TASK-41: a new scene snapshot or revision rebuilds`: a new scene object and a new `seq` each add
  one build.
- `TASK-41: edited text that changes a shape's bounds rebuilds the index`: a text-shaped bounds
  function moves the indexed height from 1 to 4.
- `TASK-41: preview start and end rebuild the index and restore the scene`: preview start and end
  change the child world transform and the preview dirty set, then restore the base bounds.
- `TASK-41: shape and painter registration and cleanup rebuild`: two shape registrations, painter
  add, painter cleanup and shape cleanup each add one build, and the placeholder bounds return.
- `TASK-41: reparent and preview match a fresh cache for order and hit results`: plan ids and
  `hitTest` results equal a fresh cache built from the same state.
- `TASK-41: two caches stay independent and dispose safely`: separate indexes and build counts;
  disposing one twice leaves the other usable.
- `TASK-41: a camera-only pan draws but does not rebuild the index`: a real editor command changes
  the camera, the frame callback fires, and `onIndexBuild` stays at 1.
- `TASK-41: shape registration and its cleanup reach a live stage`: a plugin registers and cleans
  up `test.box`; the next camera command adds one build each time.
- `D-05: two stages on one page keep separate caches after one is disposed`: panning and changing
  one session rebuilds only that stage; the other still draws after the first is disposed.

## Before and after

Same machine, same fixture (seed 39: 8,000 nodes, 2,000 edges, 300 visible on desktop, 77 on the
390 × 844 proxy), same five 30 s runs. "Before" is the unmodified `d4cf1d6` working tree. "After" is
the final code in this change.

| Metric         | Viewport   | CPU throttle | Before p50 | Before p95 | After p50 | After p95 | Target | Result                  |
| -------------- | ---------- | ------------ | ---------: | ---------: | --------: | --------: | -----: | ----------------------- |
| Pan, five runs | 1440 × 900 | 1×           |    16.7 ms |    33.4 ms |   16.7 ms |   16.8 ms |   ≤ 20 | Met after               |
| Pan, five runs | 390 × 844  | 4×           |    83.3 ms |   133.4 ms |   16.8 ms |   50.0 ms |   ≤ 33 | Still above on this run |

Per-run p95. Desktop before: 33.4 / 33.4 / 33.4 / 33.4 / 33.4 ms. Desktop after: 16.8 / 16.8 /
16.8 / 16.8 / 16.8 ms. Phone before: 100.0 / 133.4 / 166.7 / 100.0 / 116.7 ms. Phone after: 50.0 /
50.0 / 50.0 / 49.9 / 49.9 ms.

Two further after runs measured phone p95 49.9 ms and 33.5 ms; their per-run phone p95 sets were
50.0 / 49.9 / 33.4 / 33.4 / 33.4 ms and the same set again. So the phone proxy lands at
33.5–50.0 ms p95, and the desktop result is stable at 16.8 ms.

Host load, from `uptime`: before 18.55 / 14.64 / 9.17 (1 / 5 / 15 min); after
4.75 / 4.30 / 5.06. The after run therefore had a quieter host. The desktop p95 halving from 33.4
to 16.8 and the phone p50 falling from 83.3 to 16.8 are large enough to attribute to removing the
rebuild and ordering work, but this is not a load-controlled A/B. TASK-39 measured 33.4 ms desktop and 100.0 ms phone on
the same host at load about 7; that phone number is between this session's before and after values.

## Files

- `packages/konva/src/render-cache.ts`: per-stage cache of the index and render model.
- `packages/konva/src/render-cache.test.ts`: cache invalidation and equivalence tests.
- `packages/konva/src/render-plan.ts`: cached model, Set orphan check, per-frame plan.
- `packages/konva/src/stage-cache.test.ts`: stage-level camera, registration and D-05 tests.
- `packages/konva/src/stage.ts`: cache wiring, cached preview overlay ids, availability draw.
- `docs/tasks/reports/TASK-41-opencode.md`: this report.

## Exports

- `render-cache.ts`: `createRenderCache`, `RenderCache`, `RenderCacheOptions`. `prepare` reuses or
  rebuilds; `plan` is the camera-only path; `builds` and `onBuild` expose the rebuild count.
- `render-plan.ts`: `buildRenderModel`, `mergePreview`, `renderPlanFromModel`, `RenderModel`,
  `RenderView`. They serve the scene-derived/camera-derived split. `renderPlan` keeps its old
  signature and behaviour for callers that do not cache.
- `stage.ts`: `StageOptions.onIndexBuild` (optional) observes rebuilds without timing.

## Commands

- `npx vitest run packages/konva`
  - `Test Files  12 passed (12)`
  - `Tests  37 passed (37)`
- `npm run typecheck -w @blanco/konva`
  - `tsc --noEmit -p tsconfig.json` with no diagnostics, exit 0.
- `npx eslint packages/konva/src --max-warnings 0`
  - no output, exit 0.
- `npx prettier --check packages/konva/src`
  - `All matched files use Prettier code style!`
- `npx playwright test -c tools/perf/playwright.config.ts pan.perf.ts`
  - before: `1 passed (5.1m)`; after: `1 passed (5.1m)`.
  - Results are in `/tmp/task41-before`, `/tmp/task41-after`, `/tmp/task41-after-b`,
    `/tmp/task41-after-c` and `/tmp/task41-after-d`; the working-tree copies are under
    `tools/perf/results/` and are gitignored by `tools/perf/.gitignore`.

## Guesses

- **Cache identity.** The cache keys on the scene object, `snapshot().seq`, the preview object and
  the registered shape/painter objects for types in the effective scene. A host that mutates a
  scene or preview in place without replacing it would not invalidate. The model is immutable by
  contract, so this is the narrowest identity that catches every tested change.
- **Revision guard.** `seq` is included even though a new scene object already rebuilds, so a host
  that bumps the revision without replacing the scene also invalidates.
- **Registration scope.** Only types present in the effective scene are checked. A registration
  for a type that is not in the scene cannot change this scene's index or plan; when a snapshot
  with that type arrives, the scene identity change rebuilds and the type joins the checked set.
- **Preview changes.** Any preview identity change rebuilds, including each drag frame. The brief
  requires preview start and end to invalidate; invalidating every preview avoids stale bounds.
  Drag frames still pay the rebuild, as they did before. Candidate 3 (retained Konva groups) is
  the next step if preview frames need the same treatment.
- **Preview descendants.** `previewDirtyNodes` keeps the old behaviour: preview nodes and all
  descendants are drawn to the overlay even when outside the viewport.
- **`renderPlan` compatibility.** The exported per-call helper still builds a fresh model and does
  not update the index; only `createStage` uses the cached path.

## Contract problems

None. No contract, schema or package dependency changed. `@blanco/session` is not imported by the
new tests; the fake session is typed from `createEditor`'s parameter so the package boundary stays
unchanged.

## Not verified

- The phone proxy remains above the 33 ms target on the primary after run (50.0 ms p95; repeats
  reached 49.9 ms and 33.5 ms). A physical phone, touch input and real gesture coalescing are **not verified**;
  the proxy is desktop Chromium at 390 × 844 with 4× CPU throttling.
- The before and after runs had different host load (18.6 vs 4.8 one-minute averages). This is not
  a controlled benchmark; the numbers show the direction and the current baseline, not a pure
  speedup ratio.
- Drag preview frames still rebuild the index on each preview change. Their frame interval is not
  separately measured.
- The new `buildRenderModel` still walks the whole scene when it rebuilds. The rebuild cost itself
  is not profiled; the change only removes it from camera-only frames.
- The `onIndexBuild` seam is a new draft option; only tests and the perf harness use it.
- Only Chromium 159 on macOS 27.2.1 was measured. No Safari, Firefox, Edge or physical device.

## Follow-up

Addressed the two test-gap observations in `TASK-41-verify-antigravity.md` without touching
production code. Only `packages/konva/src/render-cache.test.ts` and
`packages/konva/src/stage-cache.test.ts` changed.

- **Revision guard.** Added `TASK-41: the revision guard rebuilds with the same scene reference`.
  It calls `cache.prepare(s, 1, null)` and then `cache.prepare(s, 2, null)` with the identical
  scene object, asserts the returned model still has `scene === s`, and asserts the build count
  goes from 1 to 2. A second `prepare(s, 2, null)` keeps the count at 2. The previous
  `{ ...s }`/`s` sequence could not distinguish the scene-identity and `seq` guards.
- **Availability scheduling.** Replaced the pan-driven registration test with
  `TASK-41: subscribeAvailability alone schedules a frame for registration and cleanup`. The test
  wraps the editor's `subscribeAvailability`, captures the stage's listener, and invokes it
  directly after registering and after cleaning up `test.box`. No `core.view.pan` or other view,
  preview or session event occurs. It asserts that registration alone does not rebuild, then that
  the captured availability callback rebuilds the index and increases the frame count, and the same
  again after the shape cleanup.

### Mutation confirmation

The updated tests and mutants ran in copies outside the repository:

- `/tmp/blanco-task41-mut1.1urB0o`: removed `nextSeq === seq` from `render-cache.ts`.
  `npx vitest run packages/konva/src/render-cache.test.ts -t "revision guard"` failed:
  `AssertionError: expected 1 to be 2` at `render-cache.test.ts:134`.
- `/tmp/blanco-task41-mut2.Q8hF9D`: removed the `editor.subscribeAvailability(...)` cleanup from
  `stage.ts`. `npx vitest run packages/konva/src/stage-cache.test.ts -t "subscribeAvailability"`
  failed: `AssertionError: expected undefined to be defined` at `stage-cache.test.ts:234`.
- The same tests pass in the repository and in the clean copy with the subscription and `seq`
  guard intact.

### Done-check output

| Command                                          | Observed output                  |
| ------------------------------------------------ | -------------------------------- |
| `npx vitest run packages/konva`                  | 12 files passed, 38 tests passed |
| `npm run typecheck -w @blanco/konva`             | `tsc --noEmit` exited 0          |
| `npx eslint packages/konva/src --max-warnings 0` | exit 0, no output                |
| `npx prettier --check packages/konva/src`        | all matched files use Prettier   |

The pan measurement was not re-run for this follow-up; it changes no production code.
