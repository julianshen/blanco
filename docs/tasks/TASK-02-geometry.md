# TASK-02: `packages/geometry`

Write directory: `packages/geometry/src/`. Package: `@blanco/geometry`. Depends on
`@blanco/model` for `Point` and `Pose` only. No DOM.

Read: `docs/specs/architecture.md` sections "Document model" (Pose, Transforms, Camera, Hit
tolerance) and "Rendering and input"; `packages/model/src/scene.ts`;
`packages/editor/src/contracts.ts` for the shape of `Camera` (`zoom`, `offsetX`, `offsetY`).
This package may not import `@blanco/editor`, so accept a structurally equal parameter type of
your own.

**This task has two steps. Stop after step A and wait for approval.**

## Step A: propose

Write `docs/tasks/reports/TASK-02-proposal.md` with: every export you intend (name, signature,
one line of meaning), the file it goes in, and the full list of test names. Write no code.

## Step B: implement, after approval

## Scope

Affine transforms, pose maths, bounds, camera conversion, hit tolerance, and point and segment
tests against a posed rectangle. Not in scope: ports and edge routing (they need shapes from
`@blanco/rules`), spatial index, snapping, anything that reads a `Scene`.

## Invariants the tests must cover

- arch p5: `x`, `y` are the **unrotated** top-left corner in parent coordinates; `r` is
  **clockwise** in radians about the **local centre**. With y pointing down, a pose
  `{x:0,y:0,w:2,h:2,r:π/2}` maps local `(0,0)` to parent `(2,0)`.
- arch p5: child-to-world is the composition parent ∘ child. Composition is associative within
  1e-9 and not commutative.
- arch p5: local → world → local returns the input within 1e-9 for rotated, nested poses.
- arch p5 reparenting: given a node's world transform and a new parent's world transform,
  the new pose keeps all four world corners within 1e-9. Test moving into a rotated parent and
  out to the root.
- A pose is recovered from a transform only when the transform is a rotation plus translation
  (poses carry no scale or skew). State what the function does otherwise and test it.
- Bounds: the axis-aligned box of a rotated pose contains its four corners and is tight. A
  union of boxes contains each. An empty union is represented explicitly, never as zeros.
- arch p5 camera: `screenCss = world × zoom + cameraOffset`. Screen → world → screen round
  trips. Input conversion subtracts the container's top-left first. Device pixel ratio appears
  in no function of this package.
- arch p5 hit tolerance: a tolerance in CSS pixels is divided by zoom to get world units. A
  point 3 CSS px outside a rectangle is hit with tolerance 4 at zoom 0.5 and at zoom 4.
- Point in a rotated rectangle agrees with transforming the point to local space and testing
  `0..w`, `0..h`.
- Every function is total on finite input and returns new values (no mutation of arguments).
  Functions that would divide by zero (zoom 0, singular matrix) report it; they do not return
  `NaN`.

## Review ruling (after verification)

From `reports/TASK-02-verify-codex.md` (GY-) and `reports/TASK-02-verify-opencode.md` (OD2G-).

1. **Numeric domain.** The guarantees hold for finite inputs whose coordinates, sizes and
   translations have magnitude at most `1e12`, and zoom in `[1e-6, 1e6]`. Export the bounds as
   constants. Outside that domain, results are unspecified. Do not rewrite arithmetic for
   `1e308` inputs (GY-01 and GY-02 beyond this domain are declined).
2. **A successful result is always finite.** Every function returning `GeometryResult` checks
   its output and returns `{ ok: false, error: "non-finite" }` instead of `ok: true` with `NaN`
   or `Infinity`. This also covers non-finite input (OD2G-01). Plain-return functions
   (`applyTransform`, `worldToScreen`, `distancePointToSegment`, and others) document the domain
   and add no checks.
3. **`transformToPose`** computes the position without forming an overflowing centre (GY-01,
   cheap fix) and rejects non-finite entries before the rigidity checks.
4. **`distancePointToSegment`** treats a segment as degenerate only when both coordinate
   differences are exactly zero (GY-02 underflow case).
5. **Closed boundaries (GY-03, OD2G-02).** `pointInPose` and `segmentIntersectsPose` compare in
   local space with a slack of `1e-9 × max(w, h)` added to the caller's tolerance. Test: the
   quarter-turn square's corner `(0, 0)` is inside; a point `1e-6 × max(w, h)` outside still
   misses; exact `w + tolerance` edge is inside.
6. **`IDENTITY_TRANSFORM`** is frozen at runtime, and a test shows it cannot be changed and that
   `worldTransformOf([])` stays identity after an attempt (GY-04).
7. **Surviving mutants.** Add a first-column-only scale case of `1 + 0.75e-9` to the rigidity
   test, and a non-empty unsorted `pointsBounds` case with negative coordinates and a literal
   expected box.
