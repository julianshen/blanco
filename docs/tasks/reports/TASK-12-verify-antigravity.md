# TASK-12 Verification Report (Antigravity)

## Verdict

**pass with fixes**

Scoped tests, typecheck, lint, and formatting pass on `packages/konva`, and core transform, tolerance, paint-order, and 200-case incremental-update invariants hold. Two functional defects were reproduced in `scene-index.ts` and `render-plan.ts`, and one test-coverage gap (`core.group` mutant survived; edge/locked-node hit testing untested).

## Done-check output

```text
$ git status --short packages/konva
 M packages/konva/package.json
 M packages/konva/src/index.ts
?? packages/konva/src/hit-test.test.ts
?? packages/konva/src/hit-test.ts
?? packages/konva/src/index.test.ts
?? packages/konva/src/perf.test.ts
?? packages/konva/src/render-plan.test.ts
?? packages/konva/src/render-plan.ts
?? packages/konva/src/scene-index.test.ts
?? packages/konva/src/scene-index.ts

$ npx vitest run packages/konva/src
 ✓ packages/konva/src/scene-index.test.ts (3 tests) 3ms
 ✓ packages/konva/src/render-plan.test.ts (3 tests) 3ms
 ✓ packages/konva/src/hit-test.test.ts (5 tests) 4ms
 ✓ packages/konva/src/perf.test.ts (1 test) 28ms
 ✓ packages/konva/src/index.test.ts (2 tests) 57ms
 Test Files  5 passed (5)
      Tests  14 passed (14)

$ npm run typecheck -w @blanco/konva
> tsc --noEmit -p tsconfig.json (exit 0)

$ npx eslint packages/konva/src --max-warnings 0
(exit 0)

$ npx prettier --check packages/konva/src
All matched files use Prettier code style!
```

## Invariant coverage

| Invariant                                                                        | Test                                                                                                                                                                                                                      | Can it fail                                                                                          |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Rotated/translated parent world bounds & hit position (arch p5)                  | `scene-index.test.ts`: `arch p5: child of rotated translated parent has world bounds at true position`; `hit-test.test.ts`: `arch p5: child of rotated translated parent is hit at true world position and not unrotated` | Yes (asserts exact `worldBounds` and hit vs miss coords)                                             |
| Tolerance `toleranceCss / zoom` at zoom 0.5 and 4 (arch p5)                      | `hit-test.test.ts`: `arch p5: point 3 CSS px outside shape hit with tolerance 4 at zoom 0.5 and 4`                                                                                                                        | Yes (killed M1)                                                                                      |
| Topmost-first order: later sibling first, child above parent                     | `hit-test.test.ts`: `topmost first: later sibling first; child above parent`                                                                                                                                              | Yes (killed M3)                                                                                      |
| `core.group` never hits; children do                                             | `hit-test.test.ts`: `core.group never hits; children do`                                                                                                                                                                  | **No** (test mock sets `hitTest: () => false`, so `hit-test.ts` guard is not exercised; M2 survived) |
| Locked nodes still hit (E-02)                                                    | None                                                                                                                                                                                                                      | N/A (code does not skip `locked`, but no test covers it)                                             |
| Edges in index and hit within tolerance                                          | None                                                                                                                                                                                                                      | N/A (code handles edges, but no test covers edge indexing/hit testing)                               |
| Outside viewport absent except `editing`/`captured` (arch p7)                    | `render-plan.test.ts`: `arch p7: item outside viewport absent, except when editing or captured`                                                                                                                           | Yes (killed M6)                                                                                      |
| Preview leaves `scene` deep-equal (hard rule 6)                                  | `render-plan.test.ts`: `hard rule 6: preview moving node changes plan and leaves scene deep-equal`                                                                                                                        | Yes (`expect(s).toEqual(before)`)                                                                    |
| `detail` is `summary` below zoom 0.4 except `editing`; `placeholder` for unknown | `render-plan.test.ts`: `detail is summary below zoom 0.4 except editing; placeholder for unknown`                                                                                                                         | Yes (killed M4)                                                                                      |
| Unknown type placeholder bounds (hard rule 11)                                   | `scene-index.test.ts`: `hard rule 11: unknown type gets placeholder pose bounds`                                                                                                                                          | Yes                                                                                                  |
| `update(scene, affected)` equals full rebuild (200 seeded cases)                 | `index.test.ts`: `update with affected gives same index contents as full rebuild (200 seeded cases)`                                                                                                                      | Yes for node pose changes (killed M5); **No** for bound-target deletion                              |
| 10,000 nodes rebuild & nearby query                                              | `perf.test.ts`: `10,000 nodes: viewport query returns nearby only and full rebuild completes`                                                                                                                             | Yes (`hits.length > 200` throws)                                                                     |
| No module-level mutable state; two indexes independent                           | `index.test.ts`: `two indexes are independent; no module-level mutable state`                                                                                                                                             | Yes                                                                                                  |

## Mutants

Tested against a temporary copy of `packages/konva/src/` outside the workspace:

- `M1`: `hit-test.ts` `const tolWorld = toleranceCss;` (dropped `/ zoom`) -> **KILLED**
- `M2`: `hit-test.ts` removed `if (rec.node.type === "core.group") continue;` -> **SURVIVED**
- `M3`: `hit-test.ts` flipped `nodeHits.sort` to bottom-most first -> **KILLED**
- `M4`: `render-plan.ts` dropped `&& !editing.has(id)` in `summary` check -> **KILLED**
- `M5`: `scene-index.ts` replaced `collectDescendants` loop with `dirty.add(id)` -> **KILLED**
- `M6`: `render-plan.ts` dropped `for (const id of editing) queried.add(id);` -> **KILLED**

## Defects

- **K12-01 (medium):** `scene-index.ts` incremental `update(scene, affected)` does not recompute bound edges whose target node was deleted.
  - **Reproduction:** Create a scene with node `n1` and edge `e1` whose endpoint `a` is `{ kind: "bound", target: "n1", portId: "e", fallback: { x: 100, y: 100 } }`. Call `idx.update(s1)`, then delete `n1` in `s2` and call `idx.update(s2, ["n1"])`. `dirtyNodes` filters `dirty` by `nodesById.has(id)`, so `"n1"` is excluded and `e1` keeps `{ x: 10, y: 5 }` instead of falling back to `{ x: 100, y: 100 }` as a full rebuild produces.
  - **Suggested fix:** Check `dirty.has(edge.a.target)` / `dirty.has(edge.b.target)` (instead of `dirtyNodes`) or also check `!nodesById.has(edge.a.target)` when the previous `EdgeRecord` had a different resolved point.
- **K12-02 (medium):** `render-plan.ts` `worldForNode` returns a stale `index.get(node.id)` transform for non-previewed children of a preview-moved/rotated parent.
  - **Reproduction:** Node `c` has `parentId: "p"`. `preview` moves `p` to `x: 100` without listing `c` in `preview.nodes`. In `renderPlan`, `rec.node === node` is `true` for `c`, so `worldForNode(c)` returns `[1, 0, 0, 1, 5, 5]` instead of `[1, 0, 0, 1, 105, 5]`.
  - **Suggested fix:** Recompute `worldForNode` whenever any ancestor of `node` is in `previewNodeIds` (and include children of previewed parents in visibility if needed).
- **K12-03 (low / test gap):** `hit-test.test.ts` defines `core.group` with `hitTest: () => false`, allowing mutant `M2` to survive, and lacks tests for edge hit testing and locked-node hit testing.
  - **Suggested fix:** Give `core.group` a `hitTest: () => true` in `hit-test.test.ts` to verify the `core.group` skip in `hit-test.ts`, and add tests for edge hit testing and locked nodes.

## Rule violations

None. Only `packages/konva/package.json` (`rbush`, `@types/rbush` as specified) and `packages/konva/src/` were modified; no module-level mutable state, no array index as identity, and no Konva/Yjs/DOM/Node APIs in non-test code.

## Not checked

- Konva stage/canvas rendering and browser pointer events (explicitly out of scope for TASK-12).
- `packages/editor` typechecking (concurrently being modified).

## Re-verification

**Verdict: pass**

Re-checked `K12-01` through `K12-03` in `packages/konva/src/` against `Fixes` in `docs/tasks/reports/TASK-12-opencode.md`:

- **K12-01 (`packages/konva/src/scene-index.ts`, `packages/konva/src/fixes.test.ts`):** Confirmed `scene-index.ts` checks `dirty.has(edge.a.target)` / `dirty.has(edge.b.target)` and endpoint movement. `K12-01: incremental update after bound target deletion equals full rebuild` passes.
- **K12-02 (`packages/konva/src/render-plan.ts`, `packages/konva/src/fixes.test.ts`):** Confirmed `render-plan.ts` computes `previewDirtyNodes` (including descendants) and recomputes `worldForNode` when `previewDirtyNodes.has(node.id)`. `K12-02: children of preview-moved parent are drawn at moved position` passes.
- **K12-03 (`packages/konva/src/fixes.test.ts`):** Confirmed `K12-03: group test shape with true hitTest is skipped; edge and locked node hit` passes, and re-running mutant `M2` (removing `if (rec.node.type === "core.group") continue;` in `hit-test.ts`) is now **KILLED** by `fixes.test.ts`.
- **Scoped done-check:** `npx vitest run packages/konva/src` (6 files, 17 tests passed), `npm run typecheck -w @blanco/konva` (passed), `npx eslint packages/konva/src --max-warnings 0` (passed), `npx prettier --check packages/konva/src` (passed).
