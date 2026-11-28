# TASK-12 Report — `packages/konva` render model / spatial index / hit testing

## Files

- `packages/konva/package.json` — added `rbush` dependency and `@types/rbush` devDependency (root package.json kept unchanged after correction).
- `packages/konva/src/scene-index.ts` — per-view spatial index, world transform/bounds computation, affected-update, edge endpoint resolution.
- `packages/konva/src/render-plan.ts` — pure render plan with visibility margin, editing/captured inclusion, preview overlay, detail levels, paint order.
- `packages/konva/src/hit-test.ts` — topmost-first hit testing and marquee selection bounds containment.
- `packages/konva/src/index.ts` — package exports.
- `packages/konva/src/scene-index.test.ts` — index transform/placeholder/affected-update tests.
- `packages/konva/src/hit-test.test.ts` — hit transform/tolerance/topmost/group/marquee tests.
- `packages/konva/src/render-plan.test.ts` — visibility/editing-captured/preview/detail tests.
- `packages/konva/src/index.test.ts` — 200 seeded affected-vs-full rebuild equivalence and independence test.
- `packages/konva/src/perf.test.ts` — 10k node rebuild/query smoke test (timing recorded below).

## Exports

- `createSceneIndex(lookup): SceneIndex` — per-view rbush-backed index; computes node world transforms through parent chains (arch p5), world bounds from `shape.geometry.bounds` or pose placeholder for unknown types (hard rule 11), edge bounds from resolved endpoint positions; `update(scene, affected?)` recomputes affected ids and descendants; `query`, `get`, `nodeIds`, `edgeIds`, `scene`, `dispose`.
- `renderPlan(input): readonly RenderItem[]` — ordered draw list; viewport query + one-viewport margin, always includes `editing`/`captured` ids (arch p7), preview nodes/edges replace/add without mutating scene (hard rule 6), paint order parents-before-children and siblings by `compareOrder` with edges after nodes `[draft]`, detail `summary` below zoom 0.4 except editing, `placeholder` for unknown types.
- `hitTest(input): readonly Id[]` — topmost-first ids for `ToolPointer.targets`; candidate rect query, local-space `shape.geometry.hitTest` with `toleranceCss / zoom` (arch p5), edge straight-segment distance hit, locked nodes still hittable by shape, `core.group` never hits, edges returned above nodes.
- `marqueeHits(index, rect): readonly Id[]` — nodes whose world bounds lie fully inside rect `[draft]`.
- Types: `SceneIndex`, `IndexedItem`, `NodeRecord`, `EdgeRecord`, `SceneRecord`, `RenderItem`, `RenderPlanInput`, `DetailLevel`, `HitTestInput`.

## Commands

- `npm install` (after adding rbush/@types/rbush to konva package): `added 2 packages, and audited 215 packages... found 0 vulnerabilities`; after moving `@types/rbush` to konva devDependencies and removing from root: `up to date, audited 216 packages... found 0 vulnerabilities`.
- `npm run typecheck -w @blanco/konva`: pass (`tsc --noEmit -p tsconfig.json`, exit 0). Note: full `tsc -p tsconfig.json` also surfaced pre-existing errors in `packages/editor/src/create-editor.ts` due concurrent editor-contract changes; konva-only errors were none.
- `npx vitest run packages/konva`: pass — `Test Files  5 passed (5) / Tests  14 passed (14)`.
- `npx eslint packages/konva --max-warnings 0`: pass after fixes.
- `npx prettier --check packages/konva`: pass.

Perf probe (temp dir, verbose): `TASK-12 perf: rebuild10k=25.49ms query=0.13ms hits=9` (not asserted; environment-dependent).

## Guesses / [draft]

- `marqueeHits` exported as `[draft]` helper for marquee selection; returns node ids whose world bounds are fully inside the given world rect, in query order.
- Render-plan edges are ordered by `compareOrder` and emitted after all nodes; edge detail uses same zoom/placeholder rules as nodes.
- For preview-replaced/added nodes, render plan composes world transforms from pose chain through preview/scene parent nodes; unknown preview node types render as `placeholder`.
- Spatial index stores edge endpoint points resolved at update time (bound endpoint -> target port world point, fallback when unresolved); edge hit test uses straight segment distance in world space.
- `update(scene, affected?)` treats affected ids as dirty and also recomputes descendants; edges touching dirty bound targets or missing records are recomputed. Deleted ids removed by scene diff. This is conservative and intended to match full rebuild contents.
- `SceneIndex` exposes `nodeIds/edgeIds/get/scene` helpers for pure hit/render consumers; not specified in brief but needed internally and kept minimal.

## Contract problems

- `packages/editor/src/contracts.ts` changed in worktree (concurrent Codex area) causing `npm run typecheck -w @blanco/konva` to report errors in `packages/editor/src/create-editor.ts` when typechecking through workspace deps. I did not change editor files; konva source has no konva-local TS errors. Editor team should ensure editor package typechecks with its new contract additions (`Editor.shape`, `ToolPointer.targets`, re-exported `ShapeDefinition` are present).

## Not verified

- No Konva/DOM/canvas rendering or browser behavior; this task is pure model/index/hit logic only.
- Hit testing uses shape `geometry.hitTest` in local space and straight-segment edge distance; it does not implement Konva pixel-perfect hit regions, stroke styling, or text hit areas.
- Performance numbers are from one local run and not asserted; only smoke coverage (10k rebuild/query returns nearby nodes).
- Affected-update optimization is conservative; it recomputes more than strictly necessary in some cases but tests assert equivalence to full rebuild for 200 seeded cases.

## Fixes

### K12-01 incremental edge recompute on deleted bound target

- **Change**: `packages/konva/src/scene-index.ts` now recomputes an edge when endpoint target id is dirty/deleted (`dirty.has(target)`), not only when target is in current dirty node set. It also recomputes when endpoint resolved position moved, so incremental update matches full rebuild for bound-target deletion/fallback cases.
- **Regression**: `packages/konva/src/fixes.test.ts` "K12-01: incremental update after bound target deletion equals full rebuild".

### K12-02 preview-moved parent descendants

- **Change**: `packages/konva/src/render-plan.ts` marks preview nodes and their descendants as preview-dirty. `worldForNode` recomputes transforms for preview-dirty nodes instead of reusing stale index world transforms; render includes preview-dirty descendants even when outside queried viewport set only by preview root.
- **Regression**: `packages/konva/src/fixes.test.ts` "K12-02: children of preview-moved parent are drawn at moved position".

### K12-03 group/edge/locked hit coverage

- **Change**: No behavior change needed in `hit-test.ts` (`core.group` skip and edge/locked behavior already present). Added regression coverage using a test group shape whose `hitTest` returns true; asserted group skipped, child hit, locked node hit, edge hit.
- **Regression**: `packages/konva/src/fixes.test.ts` "K12-03: group test shape with true hitTest is skipped; edge and locked node hit".

### Scoped done-check (after fixes)

- `npx vitest run packages/konva/src` — PASS, 6 files / 17 tests.
- `npm run typecheck -w @blanco/konva` — PASS.
- `npx eslint packages/konva/src --max-warnings 0` — PASS.
- `npx prettier --check packages/konva/src` — PASS (ran `npx prettier --write packages/konva/src/fixes.test.ts` once for formatting).
