import type { Point, Pose } from "@blanco/model";
import type { GeometryResult, Transform } from "./types";

const SINGULAR_EPS = 1e-12;
const RIGID_EPS = 1e-9;

/** Frozen identity 2D affine transform. [draft] */
export const IDENTITY_TRANSFORM: Transform = Object.freeze([1, 0, 0, 1, 0, 0] as const);

/**
 * Composes `parent ∘ child` so applying the result applies `child` then `parent`.
 * Valid within the package numeric domain (`<= 1e12`). [arch p5; draft]
 */
export function composeTransforms(parent: Transform, child: Transform): Transform {
  const [pa, pb, pc, pd, ptx, pty] = parent;
  const [ca, cb, cc, cd, ctx, cty] = child;
  return [
    pa * ca + pc * cb,
    pb * ca + pd * cb,
    pa * cc + pc * cd,
    pb * cc + pd * cd,
    pa * ctx + pc * cty + ptx,
    pb * ctx + pd * cty + pty,
  ];
}

/**
 * Inverts a 2D affine transform. Returns `"singular-matrix"` when `|det| <= 1e-12`,
 * or `"non-finite"` if any entry is non-finite. [arch p5; draft]
 */
export function invertTransform(t: Transform): GeometryResult<Transform> {
  if (!t.every(Number.isFinite)) {
    return { ok: false, error: "non-finite" };
  }
  const [a, b, c, d, tx, ty] = t;
  const det = a * d - b * c;
  if (!Number.isFinite(det) || Math.abs(det) <= SINGULAR_EPS) {
    return { ok: false, error: "singular-matrix" };
  }
  const invDet = 1 / det;
  const ia = d * invDet;
  const ib = -b * invDet;
  const ic = -c * invDet;
  const id = a * invDet;
  const itx = -(ia * tx + ic * ty);
  const ity = -(ib * tx + id * ty);
  const result: Transform = [ia, ib, ic, id, itx, ity];
  if (!result.every(Number.isFinite)) {
    return { ok: false, error: "non-finite" };
  }
  return { ok: true, value: result };
}

/**
 * Maps a point through affine transform `t` and returns a new `Point`.
 * Valid within the package numeric domain (`<= 1e12`). [arch p5; draft]
 */
export function applyTransform(t: Transform, p: Point): Point {
  const [a, b, c, d, tx, ty] = t;
  return {
    x: a * p.x + c * p.y + tx,
    y: b * p.x + d * p.y + ty,
  };
}

/**
 * Converts a `Pose` (unrotated top-left `x, y`, positive `w, h`, clockwise `r`
 * about the local centre) to its local-to-parent `Transform`. [arch p5; draft]
 */
export function poseToTransform(pose: Pose): Transform {
  const cos = Math.cos(pose.r);
  const sin = Math.sin(pose.r);
  const hw = pose.w / 2;
  const hh = pose.h / 2;
  const cx = pose.x + hw;
  const cy = pose.y + hh;
  return [cos, sin, -sin, cos, cx - cos * hw + sin * hh, cy - sin * hw - cos * hh];
}

/**
 * Recovers a `Pose` of given positive `size` when `t` is pure rotation + translation
 * (unit orthogonal columns with `det > 0` within `1e-9`). Returns `"non-finite"` on
 * non-finite inputs or outputs, `"invalid-pose"` when `w <= 0` or `h <= 0`, and
 * `"non-rigid-transform"` on scale, skew, or reflection. [arch p5; draft]
 */
export function transformToPose(
  t: Transform,
  size: { readonly w: number; readonly h: number },
): GeometryResult<Pose> {
  if (!t.every(Number.isFinite) || !Number.isFinite(size.w) || !Number.isFinite(size.h)) {
    return { ok: false, error: "non-finite" };
  }
  if (size.w <= 0 || size.h <= 0) {
    return { ok: false, error: "invalid-pose" };
  }
  const [a, b, c, d, tx, ty] = t;
  const col1Sq = a * a + b * b;
  const col2Sq = c * c + d * d;
  const dot = a * c + b * d;
  const det = a * d - b * c;
  if (
    Math.abs(col1Sq - 1) > RIGID_EPS ||
    Math.abs(col2Sq - 1) > RIGID_EPS ||
    Math.abs(dot) > RIGID_EPS ||
    Math.abs(det - 1) > RIGID_EPS
  ) {
    return { ok: false, error: "non-rigid-transform" };
  }

  const r = Math.atan2(b, a);
  const hw = size.w / 2;
  const hh = size.h / 2;
  const x = (a - 1) * hw + c * hh + tx;
  const y = b * hw + (d - 1) * hh + ty;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r)) {
    return { ok: false, error: "non-finite" };
  }
  return {
    ok: true,
    value: {
      x,
      y,
      w: size.w,
      h: size.h,
      r,
    },
  };
}

/**
 * Returns the four corners of `pose` in parent space in order
 * `[topLeft, topRight, bottomRight, bottomLeft]`. [arch p5; draft]
 */
export function poseCorners(pose: Pose): readonly [Point, Point, Point, Point] {
  const t = poseToTransform(pose);
  return [
    applyTransform(t, { x: 0, y: 0 }),
    applyTransform(t, { x: pose.w, y: 0 }),
    applyTransform(t, { x: pose.w, y: pose.h }),
    applyTransform(t, { x: 0, y: pose.h }),
  ];
}

/**
 * Composes a root-to-node chain of poses (`parent ∘ ... ∘ child`) into a world
 * `Transform`. Returns a fresh identity tuple when `chain` is empty. [arch p5; draft]
 */
export function worldTransformOf(chain: readonly Pose[]): Transform {
  let acc: Transform = [...IDENTITY_TRANSFORM];
  for (const pose of chain) {
    acc = composeTransforms(acc, poseToTransform(pose));
  }
  return acc;
}

/**
 * Computes the local `Pose` under `newParentWorld` (or root when `null`) that
 * preserves `nodeWorld` placement. [arch p5; draft]
 */
export function reparentPose(
  nodeWorld: Transform,
  newParentWorld: Transform | null,
  size: { readonly w: number; readonly h: number },
): GeometryResult<Pose> {
  if (newParentWorld === null) {
    return transformToPose(nodeWorld, size);
  }
  const invParent = invertTransform(newParentWorld);
  if (!invParent.ok) {
    return invParent;
  }
  return transformToPose(composeTransforms(invParent.value, nodeWorld), size);
}
