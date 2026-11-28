# TASK-12: render model, spatial index and hit testing in `packages/konva`

Write directory: `packages/konva/src/`. This task writes **no Konva code**: only the pure layer
that decides what to draw and what is under the pointer, so it can be tested without a canvas.
The Konva stage binding is a later task verified in a real browser.

Dependencies: `@blanco/model`, `@blanco/geometry`, `@blanco/editor` (types only), `@blanco/theme`.
Add `rbush` (spatial index, OD-10, coordinator decision) and its types to `packages/konva`
`dependencies` and run `npm install` once.

Read: `docs/specs/architecture.md` "Rendering and input" and "Document model" (transforms, hit
tolerance); `packages/editor/src/contracts.ts` (`Editor.shape`, `Preview`, `ToolPointer.targets`,
the re-exported `ShapeDefinition`); `packages/geometry/src/index.ts`; `packages/rules/src/core/` for what real shapes look like. This package may not import
`@blanco/rules`, so write two minimal shape definitions in a test helper instead.

## 1. `scene-index.ts`

`createSceneIndex(lookup: (type) => ShapeDefinition | undefined)` returns an object with
`update(scene, affected?)`, `query(worldRect)`, `dispose()`. It keeps, per node, the world
transform (composed through parents, arch p5) and the world bounds of `shape.geometry.bounds`
(a placeholder size from the pose when the type is unknown: hard rule 11 shows a bounds
placeholder). Edges use the bounds of their two endpoint positions (bound endpoints resolve to
the target port in world space, else the fallback). With `affected`, only those ids and their
descendants are recomputed. One index per view; no module state.

## 2. `render-plan.ts`

`renderPlan({ scene, preview, camera, viewport, index, editing, captured })` returns the ordered
list of items to draw: `{ id, kind: "node" | "edge", world: Transform, detail: "full" | "summary"
| "placeholder" }`.

- Visible items come from `index.query` of the viewport in world space plus a margin of one
  viewport. Items in `editing` (focused text) and `captured` (under a pointer capture) are always
  included (arch p7).
- Paint order: parents before children, siblings by `compareOrder`, edges after nodes `[draft]`.
- Preview nodes and edges replace their scene counterparts and new ones are added (hard rule 6:
  the scene itself is never changed).
- `detail` is `summary` below zoom 0.4 `[draft]` except for `editing`; `placeholder` for unknown
  types.

## 3. `hit-test.ts`

`hitTest({ scene, index, lookup, world, toleranceCss, zoom })` returns ids topmost first, for
`ToolPointer.targets`. Candidates come from `index.query` of a small rect; each candidate is
tested in its local space with `shape.geometry.hitTest(node, local, toleranceLocal)`, where the
tolerance is `toleranceCss / zoom` (arch p5). Edges hit within tolerance of their straight
segment. Locked nodes are still hit (E-02 inspect). `core.group` never hits; its children do.
Also export `marqueeHits(rect)`: nodes whose world bounds lie fully inside.

## Tests

- arch p5: a child of a rotated, translated parent is hit at its true world position and not at
  its unrotated one.
- arch p5: a point 3 CSS px outside a shape is hit with tolerance 4 at zoom 0.5 and at zoom 4.
- Topmost first: of two overlapping siblings the one with the later order key is first; a child
  is above its parent.
- arch p7: an item outside the viewport is absent from the plan, except when editing or captured.
- hard rule 6: a preview moving a node changes the plan and leaves `scene` deep-equal.
- `update` with `affected` gives the same index contents as a full rebuild (seeded random scenes,
  200 cases).
- 10,000 nodes: a viewport query returns only nearby nodes and a full rebuild completes; record
  its time in the report without asserting a number.
- No module-level mutable state; two indexes are independent.

## Review ruling (after verification)

From `reports/TASK-12-verify-antigravity.md`: fix K12-01 (incremental update after a bound
target is deleted must equal a full rebuild; add this case to the seeded comparison) and K12-02
(children of a preview-moved parent are drawn at the moved position). Close K12-03: a group test
shape whose `hitTest` returns true, plus edge and locked-node hit tests.
