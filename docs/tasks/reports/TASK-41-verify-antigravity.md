# TASK-41 Verification Report

**Verdict:** Pass (with minor test-coverage gaps noted below; no blocking implementation defects found).

## Done-check output

All checks ran in `/Users/julianshen/prj/blanco` without modifying `packages/konva`:

- `npx prettier --check packages/konva/src`: **All matched files use Prettier code style!**
- `npx vitest run packages/konva`: **12 test files passed, 37 tests passed** (`render-cache.test.ts` 7/7, `stage-cache.test.ts` 3/3, `render-plan.test.ts` 3/3, `scene-index.test.ts` 3/3, `hit-test.test.ts` 5/5, `painters.test.ts` 4/4, `perf.test.ts` 1/1, `index.test.ts` 2/2, `image.test.ts` 2/2, `paintport.test.ts` 3/3, `fixes.test.ts` 3/3, `frame-loop.test.ts` 1/1).
- `npm run typecheck -w @blanco/konva`: **`tsc --noEmit -p tsconfig.json` exited 0**.
- `npx eslint packages/konva/src --max-warnings 0`: **exited 0, zero warnings**.

## Invariant coverage

| Invariant                                                      | Test                                                                                                                                                                                | Can it fail?                                                                                                                                                                       |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Camera-only frame does not rebuild index                       | `render-cache.test.ts`: `TASK-41: camera-only frames reuse the index, order and plan`; `stage-cache.test.ts`: `TASK-41: a camera-only pan draws but does not rebuild the index`     | Yes (killed by `M1_always_rebuild`)                                                                                                                                                |
| New snapshot / revision rebuilds                               | `render-cache.test.ts`: `TASK-41: a new scene snapshot or revision rebuilds`                                                                                                        | Partial: snapshot change killed (`M7_ignore_scene`), but `seq`-only change with identical scene ref survived (`M2_ignore_seq`) because the test had just swapped to `{ ...s }`     |
| Edited text changing bounds rebuilds                           | `render-cache.test.ts`: `TASK-41: edited text that changes a shape's bounds rebuilds the index`                                                                                     | Yes (killed by `M10_skip_index_update`)                                                                                                                                            |
| Preview start and end rebuild and restore                      | `render-cache.test.ts`: `TASK-41: preview start and end rebuild the index and restore the scene`                                                                                    | Yes (killed by `M3_ignore_preview`)                                                                                                                                                |
| Shape/painter registration & cleanup rebuild                   | `render-cache.test.ts`: `TASK-41: shape and painter registration and cleanup rebuild`; `stage-cache.test.ts`: `TASK-41: shape registration and its cleanup reach a live stage`      | Yes for `render-cache.ts` (`M4_ignore_registrations`), though `stage-cache.test.ts` manually pans so `M9_drop_stage_avail` survived                                                |
| Reparent & preview match fresh stage for visible and hit order | `render-cache.test.ts`: `TASK-41: reparent and preview match a fresh cache for order and hit results`                                                                               | Partial: index update & preview killed, while dropping `nodeRank` sort (`M8_drop_node_sort`) and `previewDirtyNodes` (`M5_drop_previewDirtyNodes`) survived in the current fixture |
| Set-based orphan membership                                    | `render-plan.ts` (`orderedIds = new Set(...)`)                                                                                                                                      | Code inspection confirms `Set.has` replaces `orderedNodes.includes`; `M6_drop_orphan_append` survived                                                                              |
| Per-stage cache, no module-level state, safe dispose (D-05)    | `render-cache.test.ts`: `TASK-41: two caches stay independent and dispose safely`; `stage-cache.test.ts`: `D-05: two stages on one page keep separate caches after one is disposed` | Yes                                                                                                                                                                                |

## Mutants

Executed in an isolated copy under `/tmp/blanco-task41-mutants` (deleted after verification):

| Mutant                      | Change                                                                   | Result                                                                  |
| --------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `M1_always_rebuild`         | Bypass cache-hit check in `render-cache.ts`                              | **KILLED**                                                              |
| `M2_ignore_seq`             | Replace `nextSeq === seq` with `true` in `render-cache.ts`               | **SURVIVED** (test changed `scene` ref back to `s` on the `seq=2` call) |
| `M3_ignore_preview`         | Replace `nextPreview === preview` with `true` in `render-cache.ts`       | **KILLED**                                                              |
| `M4_ignore_registrations`   | Replace `!registrationsChanged()` with `true` in `render-cache.ts`       | **KILLED**                                                              |
| `M5_drop_previewDirtyNodes` | Omit `model.previewDirtyNodes` from `nodeCandidates` in `render-plan.ts` | **SURVIVED**                                                            |
| `M6_drop_orphan_append`     | Drop orphan append loop in `render-plan.ts`                              | **SURVIVED**                                                            |
| `M7_ignore_scene`           | Replace `nextScene === scene` with `true` in `render-cache.ts`           | **KILLED**                                                              |
| `M8_drop_node_sort`         | Remove `nodeRank` sort in `renderPlanFromModel` (`render-plan.ts`)       | **SURVIVED**                                                            |
| `M9_drop_stage_avail`       | Disable `editor.subscribeAvailability` listener in `stage.ts`            | **SURVIVED** (`stage-cache.test.ts` triggers a pan after registration)  |
| `M10_skip_index_update`     | Remove `index.update(nextModel.scene)` in `render-cache.ts`              | **KILLED**                                                              |

## Defects

- **None** blocking the implementation. Minor test-gap observations:
  1. `render-cache.test.ts` (`a new scene snapshot or revision rebuilds`) passes `{ ...s }` on `seq=1` and then `s` on `seq=2`, so `nextScene !== scene` masks `nextSeq !== seq` (`M2_ignore_seq`). Testing `cache.prepare(s, 1, null)` followed directly by `cache.prepare(s, 2, null)` would cover the `seq` guard directly.
  2. `stage-cache.test.ts` (`shape registration and its cleanup reach a live stage`) executes `core.view.pan` after registering/unregistering, masking whether `subscribeAvailability` alone schedules a frame (`M9_drop_stage_avail`).

## Rule violations

- **None.** All changes are inside `packages/konva/src/`, existing public contracts are preserved (`renderPlan` compatibility wrapper kept), no new dependencies were added, no module-level mutable state exists (`createRenderCache` encapsulates all state per stage instance and releases it on `dispose()`), and no DOM/Node APIs were added to pure modules.

## Not checked

- `tools/perf/pan.perf.ts` was not re-run during this verification (port 4273 perf numbers in `TASK-41-opencode.md` were not re-measured).
