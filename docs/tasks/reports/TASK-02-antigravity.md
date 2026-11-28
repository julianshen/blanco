# TASK-02 Report: `@blanco/geometry`

## Files

- `packages/geometry/src/types.ts`
- `packages/geometry/src/transform.ts`
- `packages/geometry/src/bounds.ts`
- `packages/geometry/src/camera.ts`
- `packages/geometry/src/hit.ts`
- `packages/geometry/src/index.ts`
- `packages/geometry/src/transform.test.ts`
- `packages/geometry/src/bounds.test.ts`
- `packages/geometry/src/camera.test.ts`
- `packages/geometry/src/hit.test.ts`

## Exports

- `CameraView` (`types.ts`): Structural match for `Camera` (`zoom`, `offsetX`, `offsetY`) without importing `@blanco/editor` (arch p5).
- `Transform` (`types.ts`): 6-element 2D affine matrix tuple `[a, b, c, d, tx, ty]` (arch p5).
- `Bounds` (`types.ts`): Non-empty axis-aligned bounding box `{ minX, minY, maxX, maxY }`.
- `Segment` (`types.ts`): Closed line segment `{ a, b }`.
- `GeometryError`, `GeometryResult<T>` (`types.ts`): Total error reporting (`singular-matrix`, `zero-zoom`, `invalid-pose`, `non-rigid-transform`, `non-finite`) instead of `NaN`.
- `IDENTITY_TRANSFORM`, `composeTransforms`, `invertTransform`, `applyTransform` (`transform.ts`): Child-to-parent-to-world affine composition and inversion (arch p5).
- `poseToTransform`, `transformToPose`, `poseCorners`, `worldTransformOf`, `reparentPose` (`transform.ts`): Pose-to-transform conversion (clockwise `r` about local centre, `x, y` unrotated top-left), rigid pose recovery, and reparenting preserving all four world corners (arch p5).
- `poseBounds`, `pointsBounds`, `unionBounds`, `boundsContainsPoint`, `boundsIntersects` (`bounds.ts`): Tight AABB for rotated poses, explicit `null` for empty unions/point sets.
- `worldToScreen`, `screenToWorld`, `clientToWorld`, `hitToleranceInWorld` (`camera.ts`): `screenCss = world * zoom + cameraOffset`, container top-left subtraction, and CSS-pixel hit tolerance divided by `zoom` (arch p5).
- `pointInPose`, `distancePointToSegment`, `segmentIntersectsSegment`, `segmentIntersectsPose` (`hit.ts`): Local-space point and segment hit tests against rotated posed rectangles (arch p5).

## Commands

- `npx vitest run packages/geometry/src`: `Test Files  4 passed (4) / Tests  29 passed (29)`
- `npm run typecheck -w @blanco/geometry`: `> @blanco/geometry@0.0.0 typecheck / > tsc --noEmit -p tsconfig.json` (exit 0)
- `npx eslint packages/geometry/src --max-warnings 0`: exit 0 (0 errors, 0 warnings)
- `npx prettier --check packages/geometry/src`: `All matched files use Prettier code style!` (exit 0)

## Guesses

All exported names and shapes below are tagged `[draft]` because the source prose does not fix the `@blanco/geometry` API (settled if the original `contracts/` package or downstream consumers in `@blanco/rules` / `@blanco/editor` fix different names):

- `Transform` tuple order `[a, b, c, d, tx, ty]` and `GeometryResult<T>` / `GeometryError` union (`singular-matrix`, `zero-zoom`, `invalid-pose`, `non-rigid-transform`, `non-finite`).
- `Bounds` (`{ minX, minY, maxX, maxY }`) and `null` return for empty `unionBounds` / `pointsBounds`.
- `CameraView` interface name (structurally equal to `@blanco/editor`'s `Camera`).
- `transformToPose` rigid-column tolerance (`1e-9`) and `invertTransform` singularity threshold (`1e-12`).
- `Segment` and `hit.ts` function signatures (`pointInPose`, `distancePointToSegment`, `segmentIntersectsSegment`, `segmentIntersectsPose`).

## Contract problems

None. `Point` and `Pose` in `packages/model/src/scene.ts` and `Camera` in `packages/editor/src/contracts.ts` match `docs/specs/architecture.md` p5.

## Not verified

- Cross-package imports by `@blanco/rules`, `@blanco/editor`, `@blanco/konva`, or `@blanco/export` (those packages are not yet implemented).
- Root `npm run check` (prohibited by `docs/tasks/README.md` while other agents share the working tree).

## Fixes

Implemented items 1 to 7 from `docs/tasks/TASK-02-geometry.md` ("Review ruling (after verification)"):

1. **Numeric domain (`GEOMETRY_MAX_MAGNITUDE = 1e12`, `GEOMETRY_MIN_ZOOM = 1e-6`, `GEOMETRY_MAX_ZOOM = 1e6`)** exported from `types.ts` (and re-exported from `index.ts`); plain-return functions document the domain. Covered by `camera.test.ts`: `"GeometryResult camera functions return non-finite instead of ok with NaN or Infinity"`.
2. **Finite output & input checks on all `GeometryResult` functions** (`invertTransform`, `transformToPose`, `reparentPose`, `screenToWorld`, `clientToWorld`, `hitToleranceInWorld`). Covered by `camera.test.ts`: `"GeometryResult camera functions return non-finite instead of ok with NaN or Infinity"` and `transform.test.ts`: `"transformToPose rejects non-finite entries and avoids overflowing centre"`.
3. **`transformToPose` non-overflowing position calculation & pre-rigidity non-finite rejection.** Covered by `transform.test.ts`: `"transformToPose rejects non-finite entries and avoids overflowing centre"`.
4. **`distancePointToSegment` exact-zero degeneracy check & `Math.hypot` unit-vector projection (GY-02 underflow fix).** Covered by `hit.test.ts`: `"distancePointToSegment handles perpendicular projection, endpoints, underflow, and zero-length segments without NaN"`.
5. **Closed boundary slack (`1e-9 * max(w, h)`) in `pointInPose` and `segmentIntersectsPose` (GY-03, OD2G-02).** Covered by `hit.test.ts`: `"pointInPose and segmentIntersectsPose include closed rotated corners and exact edges while rejecting 1e-6 outside"`.
6. **`IDENTITY_TRANSFORM` frozen with `Object.freeze` at runtime (GY-04).** Covered by `transform.test.ts`: `"IDENTITY_TRANSFORM is frozen at runtime and worldTransformOf([]) stays identity after mutation attempt"`.
7. **Surviving-mutant tests added:**
   - First-column-only scale `1 + 0.75e-9` in `transform.test.ts`: `"transformToPose rejects scaled, skewed, and reflected transforms with non-rigid-transform"`.
   - Non-empty unsorted `pointsBounds` with negative coordinates and literal expected box in `bounds.test.ts`: `"pointsBounds returns a tight literal box for unsorted points with negative coordinates"`.

### Done-check output after fixes

- `npx vitest run packages/geometry/src`: `Test Files  4 passed (4) / Tests  34 passed (34)`
- `npm run typecheck -w @blanco/geometry`: `> @blanco/geometry@0.0.0 typecheck / > tsc --noEmit -p tsconfig.json` (exit 0)
- `npx eslint packages/geometry/src --max-warnings 0`: exit 0 (0 errors, 0 warnings)
- `npx prettier --check packages/geometry/src`: `All matched files use Prettier code style!` (exit 0)
