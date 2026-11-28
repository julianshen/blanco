# TASK-02 Proposal: `@blanco/geometry`

Step A proposal for `packages/geometry/src/`. Depends on `@blanco/model` for `Point` and `Pose` only. No DOM, no DPR, no module-level mutable state.

## Intended Exports

### `packages/geometry/src/types.ts`

- `CameraView` (`interface`, `[arch p5; draft]`): `{ readonly zoom: number; readonly offsetX: number; readonly offsetY: number }` — structurally equal to `Camera` in `@blanco/editor`.
- `Transform` (`type`, `[arch p5; draft]`): `readonly [a: number, b: number, c: number, d: number, tx: number, ty: number]` — 2D affine matrix mapping `(x, y)` to `(a*x + c*y + tx, b*x + d*y + ty)`.
- `Bounds` (`interface`, `[draft]`): `{ readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number }` — non-empty axis-aligned bounding box.
- `Segment` (`interface`, `[draft]`): `{ readonly a: Point; readonly b: Point }` — closed line segment between two points.
- `GeometryError` (`type`, `[draft]`): `"singular-matrix" | "zero-zoom" | "invalid-pose" | "non-rigid-transform" | "non-finite"` — explicit failure reason for partial operations.
- `GeometryResult<T>` (`type`, `[draft]`): `{ readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: GeometryError }` — total result wrapper so errors never return `NaN`.

### `packages/geometry/src/transform.ts`

- `IDENTITY_TRANSFORM` (`const`, `[draft]`): `Transform` — identity affine matrix `[1, 0, 0, 1, 0, 0]`.
- `composeTransforms(parent: Transform, child: Transform): Transform` (`[arch p5; draft]`) — returns the composed affine transform `parent ∘ child`.
- `invertTransform(t: Transform): GeometryResult<Transform>` (`[arch p5; draft]`) — inverts an affine transform, returning `"singular-matrix"` when `|det| <= 1e-12` or `"non-finite"` on non-finite entries.
- `applyTransform(t: Transform, p: Point): Point` (`[arch p5; draft]`) — maps point `p` through affine transform `t` and returns a new `Point`.
- `poseToTransform(pose: Pose): Transform` (`[arch p5; draft]`) — converts `pose` (unrotated top-left `x, y`, positive `w, h`, clockwise `r` about local centre) to its local-to-parent `Transform`.
- `transformToPose(t: Transform, size: { readonly w: number; readonly h: number }): GeometryResult<Pose>` (`[arch p5; draft]`) — recovers a `Pose` of given positive `size` when `t` is pure rotation + translation (unit orthogonal columns, `det > 0` within `1e-9`); returns `"non-rigid-transform"` on scale, skew, or reflection, and `"invalid-pose"` when `w <= 0` or `h <= 0`.
- `poseCorners(pose: Pose): readonly [Point, Point, Point, Point]` (`[arch p5; draft]`) — returns the four corners of `pose` in parent space (`topLeft`, `topRight`, `bottomRight`, `bottomLeft`).
- `worldTransformOf(chain: readonly Pose[]): Transform` (`[arch p5; draft]`) — composes a root-to-node chain of poses into a world `Transform` (`IDENTITY_TRANSFORM` when empty).
- `reparentPose(nodeWorld: Transform, newParentWorld: Transform | null, size: { readonly w: number; readonly h: number }): GeometryResult<Pose>` (`[arch p5; draft]`) — computes the local `Pose` under `newParentWorld` (or root when `null`) that preserves `nodeWorld` placement.

### `packages/geometry/src/bounds.ts`

- `poseBounds(pose: Pose): Bounds` (`[draft]`) — returns the tight axis-aligned `Bounds` enclosing all four corners of a rotated `Pose`.
- `pointsBounds(points: readonly Point[]): Bounds | null` (`[draft]`) — returns the tight `Bounds` of `points`, or `null` when empty (never zeros).
- `unionBounds(boxes: readonly Bounds[]): Bounds | null` (`[draft]`) — returns the tight union of `boxes`, or `null` when empty (never zeros).
- `boundsContainsPoint(bounds: Bounds, point: Point, tolerance?: number): boolean` (`[draft]`) — tests whether `point` lies within `bounds` expanded by `tolerance` (default `0`).
- `boundsIntersects(a: Bounds, b: Bounds): boolean` (`[draft]`) — tests whether two axis-aligned bounding boxes overlap (inclusive of shared edges).

### `packages/geometry/src/camera.ts`

- `worldToScreen(camera: CameraView, world: Point): GeometryResult<Point>` (`[arch p5; draft]`) — converts world coordinates to container-relative CSS pixels (`world * zoom + offset`); returns `"zero-zoom"` when `zoom <= 0`.
- `screenToWorld(camera: CameraView, screenCss: Point): GeometryResult<Point>` (`[arch p5; draft]`) — converts container-relative CSS pixels to world coordinates (`(screenCss - offset) / zoom`); returns `"zero-zoom"` when `zoom <= 0`.
- `clientToWorld(camera: CameraView, client: Point, containerTopLeft: Point): GeometryResult<Point>` (`[arch p5; draft]`) — subtracts `containerTopLeft` from `client` CSS coordinates first, then converts to world coordinates.
- `hitToleranceInWorld(toleranceCss: number, zoom: number): GeometryResult<number>` (`[arch p5; draft]`) — divides CSS-pixel `toleranceCss` by `zoom` to get world units; returns `"zero-zoom"` when `zoom <= 0`.

### `packages/geometry/src/hit.ts`

- `pointInPose(pose: Pose, point: Point, toleranceWorld?: number): boolean` (`[arch p5; draft]`) — tests whether `point` in parent space lies inside `pose` expanded by `toleranceWorld` (default `0`) by transforming to local space and checking `[-tol, w + tol] × [-tol, h + tol]`.
- `distancePointToSegment(point: Point, segment: Segment): number` (`[draft]`) — computes the shortest Euclidean distance from `point` to `segment`, handling zero-length segments without `NaN`.
- `segmentIntersectsSegment(a: Segment, b: Segment): boolean` (`[draft]`) — tests whether two closed segments intersect (including collinear overlap and endpoint contact).
- `segmentIntersectsPose(segment: Segment, pose: Pose, toleranceWorld?: number): boolean` (`[draft]`) — tests whether `segment` in parent space intersects `pose` expanded by `toleranceWorld` (default `0`).

### `packages/geometry/src/index.ts`

- Re-exports all types and functions from `./types`, `./transform`, `./bounds`, `./camera`, and `./hit`.

## Planned Test Names

### `packages/geometry/src/transform.test.ts`

- `arch p5: pose {x:0, y:0, w:2, h:2, r:pi/2} maps local (0,0) to parent (2,0)`
- `arch p5: rotation pivots clockwise about the local centre while x,y is unrotated top-left`
- `arch p5: composeTransforms applies child then parent and is associative within 1e-9`
- `arch p5: composeTransforms is not commutative for translation and rotation`
- `arch p5: local -> world -> local round-trips within 1e-9 for rotated nested poses`
- `arch p5 reparenting: moving into a rotated parent preserves all four world corners within 1e-9`
- `arch p5 reparenting: moving out to the root (null parent) preserves all four world corners within 1e-9`
- `transformToPose recovers a pose from a pure rotation plus translation within 1e-9`
- `transformToPose rejects scaled, skewed, and reflected transforms with non-rigid-transform`
- `transformToPose rejects non-positive width or height with invalid-pose`
- `invertTransform returns singular-matrix for a zero-determinant matrix instead of NaN`
- `transform functions do not mutate input objects and return fresh values`

### `packages/geometry/src/bounds.test.ts`

- `poseBounds of a rotated pose contains all four corners and is tight`
- `poseBounds of an axis-aligned pose matches [x, y, x+w, y+h]`
- `unionBounds contains every input box and is tight`
- `unionBounds and pointsBounds return null for empty input, never zeros`
- `boundsContainsPoint and boundsIntersects handle edges and tolerance accurately`
- `bounds functions do not mutate input objects`

### `packages/geometry/src/camera.test.ts`

- `arch p5 camera: worldToScreen implements world * zoom + cameraOffset`
- `arch p5 camera: screen -> world -> screen round-trips within 1e-9`
- `arch p5 camera: clientToWorld subtracts container top-left before dividing by zoom`
- `arch p5 hit tolerance: 3 CSS px outside a rectangle is hit with tolerance 4 at zoom 0.5 and zoom 4`
- `camera and hitToleranceInWorld return zero-zoom instead of NaN when zoom is 0 or negative`
- `camera functions reject non-finite inputs with non-finite instead of NaN`

### `packages/geometry/src/hit.test.ts`

- `pointInPose agrees with transforming the point to local space and testing 0..w, 0..h`
- `pointInPose respects world tolerance converted from CSS pixels at zoom 0.5 and zoom 4`
- `distancePointToSegment handles perpendicular projection, endpoints, and zero-length segments without NaN`
- `segmentIntersectsSegment detects crossing, endpoint touch, parallel disjoint, and collinear overlap`
- `segmentIntersectsPose detects segments crossing, contained in, touching within tolerance, and missing a rotated pose`
- `hit functions are total on finite inputs and never mutate arguments`
