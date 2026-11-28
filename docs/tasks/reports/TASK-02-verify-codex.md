# TASK-02 verification — Codex

## Verdict

**Fail: fixes required before accepting the finite-input/no-NaN invariant.** The ordinary-coordinate rotation direction, centre pivot, composition, inverse round trip and reparenting implementations are correct in the cases checked. All four scoped done-checks pass, but independent finite-input probes produce NaN and successful results containing infinity. Closed-boundary hit tests also miss an exact corner of the brief's own quarter-turn rectangle. The exported identity array is mutable at runtime and can alter later world transforms.

The approved amendments were applied: `worldToScreen` returns a plain Point, and camera functions are not required to reject non-finite inputs. No defect below asks to reverse either amendment. In particular, the numerical failures below use finite inputs and are outside the camera functions.

## Done-check output

Independently executed against the live geometry package:

```text
$ npx vitest run packages/geometry/src
Test Files  4 passed (4)
     Tests  29 passed (29)
  Duration  88ms
exit 0

$ npm run typecheck -w @blanco/geometry
> @blanco/geometry@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
exit 0

$ npx eslint packages/geometry/src --max-warnings 0
(no diagnostics)
exit 0

$ npx prettier --check packages/geometry/src
Checking formatting...
All matched files use Prettier code style!
exit 0
```

Mutation runs used a temporary copy, with a separate baseline run passing all 29 tests. Temporary evidence is at `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/blanco-task02-verify-0MJV8A/`; `mutations.json` contains the results and each run has its own Vitest JSON report. The repository implementation was never mutated. Runtime probes used TypeScript-transpiled copies under that temporary directory, not replacement implementations.

## Invariant coverage

Test names below are the actual names in the repository. “Killed” means the original test suite failed after the listed temporary implementation mutation, not merely that a test contains an assertion.

| Brief invariant                                                    | Existing test(s)                                                                                                                                                                                                                                                                                                                          | Can it fail / limitation                                                                                                                                                           |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clockwise quarter-turn maps `(0,0)` to `(2,0)`                     | `arch p5: pose {x:0, y:0, w:2, h:2, r:pi/2} maps local (0,0) to parent (2,0)`                                                                                                                                                                                                                                                             | Yes; M1 and M2 killed. Literal expected coordinates are independent of the implementation.                                                                                         |
| Unrotated top-left and local-centre pivot                          | `arch p5: rotation pivots clockwise about the local centre while x,y is unrotated top-left`                                                                                                                                                                                                                                               | Yes; M1 and M2 killed. Checks centre and two opposite corners with literal coordinates.                                                                                            |
| Parent composed after child; associativity within 1e-9             | `arch p5: composeTransforms applies child then parent and is associative within 1e-9`                                                                                                                                                                                                                                                     | Yes; M3 killed. Includes sequential application, not only associativity.                                                                                                           |
| Composition is not commutative                                     | `arch p5: composeTransforms is not commutative for translation and rotation`                                                                                                                                                                                                                                                              | Compares distinct translation/rotation orders and requires distance greater than 1. Not separately mutation-isolated.                                                              |
| Nested local/world/inverse round trip                              | `arch p5: local -> world -> local round-trips within 1e-9 for rotated nested poses`                                                                                                                                                                                                                                                       | Numeric round-trip assertion; M10 killed this test. Correctness of the shared transform helpers is also anchored by literal-coordinate tests.                                      |
| Reparent into a rotated parent, preserving four corners            | `arch p5 reparenting: moving into a rotated parent preserves all four world corners within 1e-9`                                                                                                                                                                                                                                          | Yes; M4 killed. An additional independent centre-rotation calculation gave maximum corner error `1.0658141036401503e-14`.                                                          |
| Reparent out to root                                               | `arch p5 reparenting: moving out to the root (null parent) preserves all four world corners within 1e-9`                                                                                                                                                                                                                                  | Yes; M1/M2 killed. Covers all four corners.                                                                                                                                        |
| Recover rigid transforms; reject scale, skew and reflection        | `transformToPose recovers a pose from a pure rotation plus translation within 1e-9`; `transformToPose rejects scaled, skewed, and reflected transforms with non-rigid-transform`                                                                                                                                                          | Ordinary examples are checked. M5 survived: the suite does not constrain the first-column tolerance independently near its boundary.                                               |
| Reject nonpositive pose dimensions                                 | `transformToPose rejects non-positive width or height with invalid-pose`                                                                                                                                                                                                                                                                  | Checks exact error results for zero width and negative height. Other dimension combinations and arithmetic overflow are not covered.                                               |
| Rotated bounds contain every corner and are tight                  | `poseBounds of a rotated pose contains all four corners and is tight`; `poseBounds of an axis-aligned pose matches [x, y, x+w, y+h]`                                                                                                                                                                                                      | Explicit min/max checks; rotated expected corners come from `poseCorners`, so correlated mistakes could survive that test alone. The axis-aligned case has a literal expected box. |
| Union contains inputs, is tight, and empty union is explicit       | `unionBounds contains every input box and is tight`; `unionBounds and pointsBounds return null for empty input, never zeros`                                                                                                                                                                                                              | Literal expected union; M6 killed. There is **no nonempty pointsBounds test**; M11 survived.                                                                                       |
| Camera formula and round trip                                      | `arch p5 camera: worldToScreen implements world * zoom + cameraOffset`; `arch p5 camera: screen -> world -> screen round-trips within 1e-9`                                                                                                                                                                                               | Exact formula example and numeric round trip. Plain Point result matches the amendment. No DPR usage found by inspection.                                                          |
| Subtract container origin before conversion                        | `arch p5 camera: clientToWorld subtracts container top-left before dividing by zoom`                                                                                                                                                                                                                                                      | Yes; M7 killed. Expected `(40,25)` is literal.                                                                                                                                     |
| CSS tolerance divided by zoom; 3 px hits within 4 px at both zooms | `arch p5 hit tolerance: 3 CSS px outside a rectangle is hit with tolerance 4 at zoom 0.5 and zoom 4`; `pointInPose respects world tolerance converted from CSS pixels at zoom 0.5 and zoom 4`                                                                                                                                             | Yes; M8 killed both. The camera test also rejects a point 5 CSS px outside.                                                                                                        |
| Rotated point membership agrees with local-space rectangle         | `pointInPose agrees with transforming the point to local space and testing 0..w, 0..h`                                                                                                                                                                                                                                                    | Tests five points, but recomputes the same inverse/comparison algorithm as the implementation. It misses exact-boundary errors; see GY-03.                                         |
| Report zero zoom and singular inversion, never divide into NaN     | `camera and hitToleranceInWorld return zero-zoom instead of NaN when zoom is 0 or negative`; `invertTransform returns singular-matrix for a zero-determinant matrix instead of NaN`                                                                                                                                                       | Exact error assertions; M9 killed. No coverage of finite intermediate overflow in a nonsingular inverse.                                                                           |
| Every function total on finite input                               | `hit functions are total on finite inputs and never mutate arguments`; zero-length segment test                                                                                                                                                                                                                                           | Inadequate: the “total” test only checks two boolean return types at small coordinates. GY-01 and GY-02 reproduce violations with finite inputs.                                   |
| New results and no argument mutation                               | `transform functions do not mutate input objects and return fresh values`; `bounds functions do not mutate input objects`; `hit functions are total on finite inputs and never mutate arguments`                                                                                                                                          | Yes for the operations sampled; M10 killed. Coverage does not exercise every export, and does not protect the shared identity constant.                                            |
| Segment distance and closed intersections from approved proposal   | `distancePointToSegment handles perpendicular projection, endpoints, and zero-length segments without NaN`; `segmentIntersectsSegment detects crossing, endpoint touch, parallel disjoint, and collinear overlap`; `segmentIntersectsPose detects segments crossing, contained in, touching within tolerance, and missing a rotated pose` | Useful ordinary-coordinate assertions, but large/tiny distances and exact rotated corner contact are absent.                                                                       |

Additional successful probes: an iterative 100,000-pose identity chain returned identity without stack overflow; the non-finite input rejection in `invertTransform` behaved as documented. Empty bounds, degenerate segments, and ordinary reparenting were exercised. None of these establishes full numeric-range correctness.

## Mutants

Every mutant was applied individually to the temporary copy and restored before the next run. The full original test suite was run for each.

| Mutant | Exact change                                                                                              | Result                                                                                                                                                                                       |
| ------ | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1     | In poseToTransform, `Math.sin(pose.r)` to `-Math.sin(pose.r)`                                             | **Killed**, 5 failing tests: rotation literals, both reparent cases and pose recovery.                                                                                                       |
| M2     | Pose translation components replaced by `pose.x, pose.y`, rotating about the origin instead of the centre | **Killed**, 5 failing tests.                                                                                                                                                                 |
| M3     | Compose x translation `pa * ctx + pc * cty + ptx` to `ctx + ptx`                                          | **Killed**, 2 failing tests: composition and reparenting into a rotated parent.                                                                                                              |
| M4     | Reparent composition uses `newParentWorld` instead of `invParent.value`                                   | **Killed**, rotated-parent reparent test.                                                                                                                                                    |
| M5     | Remove `Math.abs(col1Sq - 1) > RIGID_EPS` from rigid-transform rejection                                  | **Survived**, all 29 tests passed. This is non-equivalent: `[1 + 0.75e-9,0,0,1,0,0]` is rejected by the original and accepted by the mutant. Add an independent first-column threshold case. |
| M6     | Empty union returns `{minX:0,minY:0,maxX:0,maxY:0}` instead of null                                       | **Killed**, empty-bounds test.                                                                                                                                                               |
| M7     | Client x conversion adds rather than subtracts `containerTopLeft.x`                                       | **Killed**, container-origin test.                                                                                                                                                           |
| M8     | Hit tolerance multiplies by zoom rather than dividing                                                     | **Killed**, 2 tolerance tests.                                                                                                                                                               |
| M9     | Remove the `Math.abs(det) <= SINGULAR_EPS` branch                                                         | **Killed**, singular-matrix test.                                                                                                                                                            |
| M10    | applyTransform assigns its calculated x into the input point before returning                             | **Killed**, 11 tests, including the explicit nonmutation test.                                                                                                                               |
| M11    | Nonempty pointsBounds always returns the zero box                                                         | **Survived**, all 29 tests passed. Add a nonempty unsorted point set with negative/extreme coordinates and a literal expected box.                                                           |

Nine of eleven mutants were killed. The two survivors are test coverage gaps, not claims that the unmutated implementation contains those mutations.

## Defects

### GY-01 — Major: finite transform inputs can produce NaN or successful infinite poses

**Where:** `packages/geometry/src/transform.ts`, invertTransform lines 37–44, applyTransform lines 49–54, composeTransforms lines 14–20 and transformToPose lines 98–106.

**Requirement:** TASK-02 requires totality on finite input and no NaN. Arch p5 says to compose transforms and invert the new parent transform to preserve world placement. The following examples all have finite inputs and mathematically representable outputs.

**Minimal reproductions and observed results:**

```ts
invertTransform([1e-6, 0, 1, 1, 1e308, 1e308]);
// actual: {ok:true, value:[1000000, -0, -1000000, 1, NaN, -1e308]}
// Expected x translation is 0: the equal products cancel mathematically.

applyTransform([2, 0, -2, 1, 0, 0], { x: 1e308, y: 1e308 });
// actual: {x:NaN, y:1e308}; expected x = 0.

composeTransforms([2, 0, -2, 1, 0, 0], [1e308, 1e308, 0, 1, 0, 0]);
// actual: [NaN,1e308,-2,1,0,0]; expected first coefficient = 0.

transformToPose([1, 0, 0, 1, 1.7e308, 0], { w: 1.7e308, h: 2 });
// actual: {ok:true,value:{x:Infinity,y:0,w:1.7e308,h:2,r:0}}
// Identity rotation should retain x = 1.7e308.
```

Input checks on invertTransform do not protect its computed output. transformToPose unnecessarily constructs a centre that overflows before subtracting the half-width. These failures can flow into reparenting and bounds as apparently successful geometry.

**Suggested fix:** Use scaled or rearranged arithmetic where a finite result exists; for pose recovery, calculate the displacement relative to half-size before adding translation rather than constructing and subtracting an overflowing centre. Validate computed results before returning `ok:true`. For truly unrepresentable results, ask the coordinator to reconcile the finite-input guarantee with the approved plain-return transform APIs; do not silently return NaN, clamp geometry, or invent a new result shape. Add these cancellation and identity-recovery regression cases, including through reparentPose.

### GY-02 — Major: segment distance overflows to NaN and underflows to the wrong branch

**Where:** `packages/geometry/src/hit.ts` > distancePointToSegment, lines 28–40.

**Requirement:** The approved proposal requires shortest Euclidean distance, including degenerate segments without NaN; the task requires totality on finite input.

```ts
distancePointToSegment({ x: 5e199, y: 1 }, { a: { x: 0, y: 0 }, b: { x: 1e200, y: 0 } });
// actual: NaN; expected: 1.

distancePointToSegment({ x: 5e-201, y: 0 }, { a: { x: 0, y: 0 }, b: { x: 1e-200, y: 0 } });
// actual: 5e-201; expected: 0 (the point lies on the segment).
```

Squaring the segment length overflows in the first case, causing infinity/infinity in the projection. It underflows to zero in the second case, misclassifying a nonzero segment as degenerate. Both expected distances are representable.

**Suggested fix:** Normalize or scale the direction before projection and use a stable norm such as Math.hypot; determine degeneracy from the actual endpoint differences rather than a squared value that may underflow. Avoid recreating overflow when computing the projection. Add both extremes and retain the existing exact zero-length test.

### GY-03 — Minor: an exact rotated corner is excluded from closed hit tests

**Where:** `packages/geometry/src/hit.ts` > pointInPose and segmentIntersectsPose.

**Requirement:** Point testing uses the inclusive local rectangle `0..w, 0..h`; the approved segment API includes closed endpoint contact. Arch p5 defines clockwise rotation about the local centre.

```ts
const pose = { x: 0, y: 0, w: 2, h: 2, r: Math.PI / 2 };
pointInPose(pose, { x: 0, y: 0 });
// actual: false; expected: true.
segmentIntersectsPose({ a: { x: 0, y: 0 }, b: { x: 0, y: 0 } }, pose);
// actual: false; expected: true.
```

This square rotates onto itself, so `(0,0)` is a boundary corner. The inverse maps it to approximately `(-6.123233995736766e-17, 2)`, and exact comparisons classify it outside. Other ordinary poses similarly reject some of their own computed corners. The point test's expected value repeats the same inverse/comparison calculation, masking the issue.

**Suggested fix:** Define consistent numeric boundary handling for transformed closed shapes, separate from the user-visible hit tolerance, and apply it to point comparison and clipping. Add analytically known quarter-turn corners and zero-length corner-contact segments; also assert that meaningfully outside points still miss. Do not use a broad hard-coded world-space tolerance that swallows small objects.

### GY-04 — Minor: exported identity is mutable shared module state

**Where:** `packages/geometry/src/transform.ts:8` > IDENTITY_TRANSFORM; worldTransformOf.

**Requirement:** Task rules prohibit module-level mutable state. A readonly TypeScript tuple does not freeze the JavaScript array supplied to SDK consumers.

```js
Object.isFrozen(IDENTITY_TRANSFORM); // false
IDENTITY_TRANSFORM[4] = 123; // JavaScript consumer; executed only in a temporary copy
worldTransformOf([]); // [1,0,0,1,123,0], no longer identity
```

The function copies a shared mutable source, so one consumer can corrupt later independent views' transforms. The existing test only checks that the returned tuple is not the same object as the constant.

**Suggested fix:** Freeze the exported identity tuple at runtime and ensure worldTransformOf initializes from an immutable identity. Add a test that verifies the constant cannot change and that repeated empty-chain calls remain identity. A plain readonly annotation is insufficient for the JavaScript boundary.

## Rule violations

- **Module state:** GY-04 is the runtime-mutability issue found. The remaining module-level values are scalar epsilon constants; no other evolving global state was found.
- **Imports and dependencies:** Non-test source imports only Point/Pose from `@blanco/model`, plus its own modules. No Konva, Yjs, DOM, Node runtime API or editor import was found. The package manifest lists only the allowed model dependency and has no unstaged change. CameraView structurally matches the editor declaration.
- **Identity:** Tuple indices identify matrix coefficients/corner positions, not document objects. No array position is used as a persistent object identity.
- **Write scope and declarations:** Scoped status shows new geometry implementation/test files and the entry-point export change. No protected declaration was edited in the inspected geometry diff. Complete historical write provenance and test-first ordering cannot be established from the present working tree; pre-existing staged scaffold files are not attributed to the implementer merely because they appear as added.
- **Verification scope:** This verifier changed only this report in the repository. Mutants, transpiled runtime copies and JSON results are in the temporary directory. No staging, commits or root formatting/check commands were used.
- **Approved draft choices:** The tuple order and geometry result union are compatible with the source's affine-transform requirement; the source does not prescribe those API names. Bounds shape/null empty unions, CameraView and Segment/function signatures are likewise consistent with the approved proposal. The `1e-9` rigidity and `1e-12` singularity thresholds are engineering choices explicitly approved in that proposal, not numbers sourced from arch p5. They are not reported as defects merely for rejecting sufficiently near-singular matrices. The two camera amendments are implemented. Draft names and shapes are tagged in the code. These choices do not excuse the finite-intermediate arithmetic failures above.

## Not checked

- No downstream integration with rules, editor, Konva, export, DOM rendering, device input or DPR backing-store setup was run. No root suite was run.
- No claim of exhaustive floating-point robustness or arbitrary-depth/large-coordinate preservation is made. The adversarial probes establish specific failures; passing ordinary-coordinate tests and a deep identity chain does not cover all finite inputs.
- Non-finite camera input rejection was explicitly excluded by the amendment. Other malformed/out-of-contract inputs are not part of the verdict. For example, transformToPose also accepts NaN coefficients as an `ok:true` NaN pose, but GY-01 deliberately relies on finite-input examples instead.
- Runtime JavaScript mutation of IDENTITY_TRANSFORM was tested only on the temporary module. Repository state was not modified to reproduce it.
- The two surviving mutants require additional tests; nonempty pointsBounds and the independent first-column rigidity threshold have no effective current coverage. This report does not implement those tests or the proposed fixes.
