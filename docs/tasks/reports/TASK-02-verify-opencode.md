# TASK-02 Verification: `@blanco/geometry`

## Verdict

**Pass with fixes.** Core invariants from the brief are implemented and covered by tests; scoped done-checks pass. I found non-finite-input handling gaps that can return `NaN`/`Infinity` where the API should report failure, plus minor test-strength gaps.

## Done-check output

### `npx vitest run packages/geometry`

```
 RUN  v5.1.2 /Users/julianshen/prj/blanco

 Test Files  4 passed (4)
      Tests  29 passed (29)
   Start at  23:28:21
   Duration  136ms (transform 73%, import 15%, worker 7%, tests 6%)
```

### `npm run typecheck -w @blanco/geometry`

```
> @blanco/geometry@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
```

(exit 0)

### `npx eslint packages/geometry --max-warnings 0`

```
(no output)
```

(exit 0)

### `npx prettier --check packages/geometry`

```
Checking formatting...
All matched files use Prettier code style!
```

## Invariant coverage

| Invariant (brief)                                                                                                                                                           | Test(s)                                                                                                                                                                                                                                        | Can it fail?                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| arch p5: `x,y` unrotated top-left in parent coords; `r` clockwise radians about local centre; `{x:0,y:0,w:2,h:2,r:π/2}` maps local `(0,0)` to parent `(2,0)`                | `transform.test.ts` "arch p5: pose {x:0, y:0, w:2, h:2, r:pi/2} maps local (0,0) to parent (2,0)"; "arch p5: rotation pivots clockwise about the local centre while x,y is unrotated top-left"                                                 | Yes. Mutating `poseToTransform` tx/ty sign killed by tests.                                                              |
| arch p5: child-to-world is composition parent ∘ child. Associative within 1e-9 and not commutative                                                                          | `transform.test.ts` "arch p5: composeTransforms applies child then parent and is associative within 1e-9"; "arch p5: composeTransforms is not commutative..."                                                                                  | Yes. Swapping parent/child in `composeTransforms` killed.                                                                |
| arch p5: local → world → local returns input within 1e-9 for rotated, nested poses                                                                                          | `transform.test.ts` "arch p5: local -> world -> local round-trips within 1e-9 for rotated nested poses"                                                                                                                                        | Yes. Inverting/composing wrong would fail round-trip; singular-matrix guard mutant killed in related invert test.        |
| arch p5 reparenting: new pose keeps all four world corners within 1e-9; into rotated parent and out to root                                                                 | `transform.test.ts` "arch p5 reparenting: moving into a rotated parent preserves all four world corners within 1e-9"; "...moving out to the root..."                                                                                           | Yes. `reparentPose` ignoring new parent inverse killed.                                                                  |
| Pose recovered from transform only when rotation+translation (no scale/skew); state what happens otherwise and test it                                                      | `transform.test.ts` "transformToPose recovers a pose from a pure rotation plus translation within 1e-9"; "rejects scaled, skewed, and reflected transforms with non-rigid-transform"; "rejects non-positive width or height with invalid-pose" | Yes for listed cases. Non-finite transform case not covered (see defect).                                                |
| Bounds: axis-aligned box of rotated pose contains four corners and is tight. Union contains each. Empty union represented explicitly, never zeros                           | `bounds.test.ts` "poseBounds of a rotated pose contains all four corners and is tight"; "unionBounds contains every input box and is tight"; "unionBounds and pointsBounds return null for empty input, never zeros"                           | Yes. Empty-union zeros mutant killed.                                                                                    |
| arch p5 camera: `screenCss = world × zoom + cameraOffset`. Screen→world→screen round trips. Input conversion subtracts container top-left first. DPR appears in no function | `camera.test.ts` "arch p5 camera: worldToScreen implements world * zoom + cameraOffset"; "screen -> world -> screen round-trips within 1e-9"; "clientToWorld subtracts container top-left before dividing by zoom"                             | Yes. `worldToScreen` `*`->`+` mutant killed. DPR absence verified by code inspection (no DPR param/use).                 |
| arch p5 hit tolerance: CSS px divided by zoom to get world units. Point 3 CSS px outside hit with tolerance 4 at zoom 0.5 and 4                                             | `camera.test.ts` "arch p5 hit tolerance..." and `hitToleranceInWorld` tests                                                                                                                                                                    | Yes. multiply-by-zoom mutant killed.                                                                                     |
| Point in rotated rectangle agrees with transforming point to local space and testing `0..w`,`0..h`                                                                          | `hit.test.ts` "pointInPose agrees with transforming the point to local space and testing 0..w, 0..h"                                                                                                                                           | Partly. Logic matches, but boundary `<` vs `<=` mutant survived (see Mutants).                                           |
| Every function total on finite input and returns new values (no arg mutation). Divide-by-zero (zoom 0, singular matrix) reports it; no `NaN`                                | Partial across `transform/bounds/camera/hit` tests: singular-matrix, zero-zoom, mutation/freshness tests                                                                                                                                       | Partial. Zero-zoom/singular covered; non-finite inputs can produce NaN/ok-with-NaN in several functions (defects below). |

## Mutants

Temporary copy `/tmp/geom-verify.cLhu` (isolated vitest config; symlinked repo node_modules). Mutations applied one at a time, scoped test file run, then reverted.

| Change                                                                                   | Result                                 |
| ---------------------------------------------------------------------------------------- | -------------------------------------- |
| `poseToTransform`: flip tx/ty sin signs (`+sin*hh` -> `-sin*hh`, `-sin*hw` -> `+sin*hw`) | Killed (`transform.test.ts`)           |
| `composeTransforms`: swap parent/child inputs                                            | Killed (`transform.test.ts`)           |
| `reparentPose`: ignore `newParentWorld` inverse, use `nodeWorld` directly                | Killed (`transform.test.ts`)           |
| `worldToScreen`: use `+ zoom` instead of `* zoom`                                        | Killed (`camera.test.ts`)              |
| `hitToleranceInWorld`: multiply by zoom instead of divide                                | Killed (`camera.test.ts`)              |
| `unionBounds`: return zeros for empty input                                              | Killed (`bounds.test.ts`)              |
| `pointInPose`: use `<` instead of `<=` for upper bounds                                  | **Survived** (`hit.test.ts`, 6 passed) |
| `invertTransform`: remove singular-det guard                                             | Killed (`transform.test.ts`)           |

## Defects

### OD2G-01 Non-finite inputs return NaN/Infinity or ok-with-NaN (major)

- **Where:** `packages/geometry/src/camera.ts` (`worldToScreen`, `screenToWorld`, `clientToWorld`, `hitToleranceInWorld`), `packages/geometry/src/transform.ts` (`transformToPose`, `reparentPose` via `transformToPose`), `packages/geometry/src/hit.ts` (`distancePointToSegment` can return NaN for NaN coords), `packages/geometry/src/bounds.ts`/transform consumers propagate NaN.
- **Reproduction (temp probe, outside repo):**
  ```ts
  screenToWorld({ zoom: 2, offsetX: 0, offsetY: 0 }, { x: Infinity, y: 0 }); // {ok:true,value:{x:Infinity,y:0}}
  hitToleranceInWorld(Infinity, 2); // {ok:true,value:Infinity}
  transformToPose([1, 0, 0, 1, 0, NaN], { w: 10, h: 10 }); // {ok:true,value:{x:0,y:NaN,w:10,h:10,r:0}}
  reparentPose([1, 0, 0, 1, NaN, 0], [1, 0, 0, 1, 0, 0], { w: 10, h: 10 }); // {ok:true,value:{x:NaN,y:NaN,...}}
  distancePointToSegment({ x: NaN, y: 0 }, { a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }); // NaN
  ```
- **Why it matters:** Brief requires "Every function is total on finite input..." and divide-by-zero/singular cases report errors, not NaN. Non-finite inputs are outside finite-input guarantee, but returning `ok:true` with NaN poisons downstream geometry; `transformToPose` currently classifies NaN transforms as rigid because NaN comparisons fail open.
- **Suggested fix:** Add finite checks at API boundaries. For `GeometryResult` functions, return `{ok:false,error:"non-finite"}` when inputs/results are non-finite. For total Point/number functions, either define explicit behavior in docs/tests or return a safe sentinel; at minimum `transformToPose` should reject non-finite matrix entries before rigid checks. Align with TASK-02 amendment ("camera functions have no non-finite checks") by either updating amendment/brief decision in report/contract or adding checks consistently.

### OD2G-02 `pointInPose` boundary semantics not strongly tested (minor)

- **Where:** `packages/geometry/src/hit.ts` `pointInPose`; `packages/geometry/src/hit.test.ts`.
- **Reproduction:** Mutant changing `<= pose.w + toleranceWorld` / `<= pose.h + toleranceWorld` to `<` survived full `hit.test.ts`.
- **Why it matters:** Boundary inclusion is important for hit testing; existing tests do not include exact-edge local/world points after rotation/tolerance.
- **Suggested fix:** Add exact-boundary cases, e.g. local `(w, h/2)` mapped through rotated pose and a tolerance-expanded edge case where point is exactly `w + toleranceWorld`.

## Rule violations

- **Write scope:** Only `packages/geometry/src/*` and `packages/geometry/{package.json,tsconfig.json}` changed in git status; report written to `docs/tasks/reports/TASK-02-verify-opencode.md`. No other dirs touched.
- **Existing declarations:** Did not modify `packages/model/src/*`, `packages/editor/src/contracts.ts`, docs, schemas, tools.
- **No new deps:** `packages/geometry/package.json` depends only on `@blanco/model`.
- **No module-level mutable state:** None observed.
- **No array index as identity / no Konva/Yjs/DOM/Node in non-test pure code:** None observed. `Math.*` only.
- **Lint/type suppressions:** None added.

## Draft/contract checks

- **Proposal amendment followed:** `worldToScreen` returns plain `Point`; camera functions have no non-finite checks (`camera.ts`). This matches TASK-02 message amendment, but conflicts with "report it; they do not return NaN" robustness; flagged as OD2G-01.
- **`[draft]` tags present** on new exports in `types.ts`, `transform.ts`, `bounds.ts`, `camera.ts`, `hit.ts`.
- **`CameraView` structural match:** has `zoom, offsetX, offsetY` like `packages/editor/src/contracts.ts` `Camera`; no import from `@blanco/editor`.
- **Model dependency:** imports only `Point`, `Pose` from `@blanco/model`.

## Not checked

- `packages/model` behavior beyond its exported types (explicitly out of scope / another agent working there).
- Performance characteristics / allocation behavior.
- Full numeric stability for extreme finite magnitudes (very large but finite values) beyond spot probes.
- Integration with future `@blanco/rules` ports/edge routing (not in scope).
- Browser/container behavior; package is pure math as required.

## Re-verification

Re-checked 2026-11-28 against `packages/geometry/src/` after Antigravity fixes, using Codex/OpenCode reproductions and temp probes in `/tmp/geom-reverify.jXD6`.

### Review ruling items 1-7

| Item                                                                                                             | Status                                                  | Evidence / test                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Notes                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Numeric domain constants + unspecified outside domain; no 1e308 arithmetic rewrite                            | **Fixed**                                               | `packages/geometry/src/types.ts` exports `GEOMETRY_MAX_MAGNITUDE=1e12`, `GEOMETRY_MIN_ZOOM=1e-6`, `GEOMETRY_MAX_ZOOM=1e6`; `camera.test.ts` "GeometryResult camera functions return non-finite instead of ok with NaN or Infinity" asserts constants. Docs on plain-return functions state domain.                                                                                                                                                              | No full 1e308 rewrite observed; `transformToPose` now avoids overflowing centre by relative computation.                                                                                                                                                                                                                                       |
| 2. Successful `GeometryResult` is always finite; non-finite input covered for GeometryResult functions           | **Fixed**                                               | `camera.ts` `screenToWorld/clientToWorld/hitToleranceInWorld` return `non-finite`; `transform.ts` `invertTransform/transformToPose/reparentPose` check finite. Tests: `camera.test.ts` non-finite case, `transform.test.ts` "transformToPose rejects non-finite entries..." / invert non-finite. Temp probes: `screenToWorld(...Infinity...) => non-finite`, `hitToleranceInWorld(Infinity,2)=>non-finite`, `transformToPose([1,0,0,1,NaN,0],...)=>non-finite`. | Plain-return functions still document domain and do not add checks, as allowed.                                                                                                                                                                                                                                                                |
| 3. `transformToPose` computes position without overflowing centre and rejects non-finite before rigidity checks  | **Fixed**                                               | `transform.ts` lines: finite guard before rigid checks; `x=(a-1)*hw + c*hh + tx`, `y=b*hw + (d-1)*hh + ty`; output finite check. `transform.test.ts` "transformToPose rejects non-finite entries and avoids overflowing centre" covers NaN and `1.7e308` identity case.                                                                                                                                                                                         | Matches GY-01 cheap fix.                                                                                                                                                                                                                                                                                                                       |
| 4. `distancePointToSegment` degenerate only when both coordinate diffs exactly zero                              | **Fixed**                                               | `hit.ts` uses `if (dx === 0 && dy === 0)` and `Math.hypot`/normalized projection. `hit.test.ts` "distancePointToSegment handles... underflow..." includes tiny segment case `distancePointToSegment({x:5e-201,y:0},{a:{x:0,y:0},b:{x:1e-200,y:0}})==0`.                                                                                                                                                                                                         | Covers GY-02 underflow branch.                                                                                                                                                                                                                                                                                                                 |
| 5. Closed boundaries with slack `1e-9*max(w,h)` for `pointInPose` and `segmentIntersectsPose`                    | **Fixed**                                               | `hit.ts` `BOUNDARY_SLACK_FACTOR=1e-9`; both functions add `tol=toleranceWorld + factor*max(w,h)`. `hit.test.ts` "pointInPose and segmentIntersectsPose include closed rotated corners and exact edges while rejecting 1e-6 outside" checks quarter-turn corner `(0,0)`, zero-length corner segment, exact `w+tolerance` edge, and `-1e-6*scale` outside misses.                                                                                                 | OD2G-02/GY-03 addressed.                                                                                                                                                                                                                                                                                                                       |
| 6. `IDENTITY_TRANSFORM` frozen at runtime; mutation attempt cannot change; `worldTransformOf([])` stays identity | **Fixed**                                               | `transform.ts` `IDENTITY_TRANSFORM = Object.freeze([1,0,0,1,0,0] as const)`. `transform.test.ts` "IDENTITY_TRANSFORM is frozen at runtime and worldTransformOf([]) stays identity after mutation attempt" asserts frozen, mutation throws TypeError, and empty chain remains identity. Temp probe confirmed.                                                                                                                                                    | GY-04 addressed.                                                                                                                                                                                                                                                                                                                               |
| 7. Surviving mutants covered                                                                                     | **Partially fixed (OD2G-02 still survives `<` mutant)** | Added tests: `transform.test.ts` includes `col1NearBoundary = [1 + 0.75e-9,0,0,1,0,0]` in non-rigid rejection; `bounds.test.ts` "pointsBounds returns a tight literal box for unsorted points with negative coordinates" expects `{minX:-12,minY:-15,maxX:7,maxY:9}`. Reran original OD2G-02 mutant in temp copy (`<=`->`<` in `pointInPose`): **SURVIVED** with `hit.test.ts` 7/7 passing.                                                                     | New tests cover Codex M5/M11; they do not kill the exact-boundary `<` mutant because new boundary case hits boundary-slack path, not exact `w+tol` equality. Add a case where point is exactly `pose.w + toleranceWorld` with slack irrelevant/controlled (e.g. `pointInPose({x:0,y:0,w:10,h:10,r:0},{x:12,y:5},2)==true` and `12+eps` false). |

### Surviving mutant rerun (OD2G-02)

- **Mutant:** `packages/geometry/src/hit.ts` in `pointInPose`, changed `local.x <= pose.w + tol && ... local.y <= pose.h + tol` to `<`.
- **Command:** `npx vitest run packages/geometry/src/hit.test.ts` in `/tmp/geom-reverify.jXD6`.
- **Result:** **SURVIVED** — `Test Files 1 passed, Tests 7 passed`.

### Scoped done-check (rerun)

- `npx vitest run packages/geometry`: **4 files passed, 34 tests passed**.
- `npm run typecheck -w @blanco/geometry`: **pass**.
- `npx eslint packages/geometry --max-warnings 0`: **pass** (no output).
- `npx prettier --check packages/geometry`: **pass**.

### Verdict update

**Pass with fixes** remains appropriate. Items 1-6 are fixed; item 7 is only partially fixed because the exact-upper-bound `pointInPose` mutant still survives despite added tests.
