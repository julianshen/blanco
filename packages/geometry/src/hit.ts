import type { Point, Pose } from "@blanco/model";
import { applyTransform, invertTransform, poseToTransform } from "./transform";
import type { Segment } from "./types";

const BOUNDARY_SLACK_FACTOR = 1e-9;

/**
 * Tests whether `point` (in parent space) lies inside `pose` expanded by
 * `toleranceWorld` (default `0`) plus `1e-9 * max(w, h)` boundary slack by
 * transforming to local space. Valid within the package numeric domain
 * (`<= 1e12`). [arch p5; draft]
 */
export function pointInPose(pose: Pose, point: Point, toleranceWorld = 0): boolean {
  const inv = invertTransform(poseToTransform(pose));
  if (!inv.ok) {
    return false;
  }
  const local = applyTransform(inv.value, point);
  const tol = toleranceWorld + BOUNDARY_SLACK_FACTOR * Math.max(pose.w, pose.h);
  return local.x >= -tol && local.x <= pose.w + tol && local.y >= -tol && local.y <= pose.h + tol;
}

/**
 * Shortest Euclidean distance from `point` to `segment`.
 * Treats a segment as degenerate only when both coordinate differences are
 * exactly zero, and avoids squared-length underflow/overflow. Valid within the
 * package numeric domain (`<= 1e12`). [draft]
 */
export function distancePointToSegment(point: Point, segment: Segment): number {
  const dx = segment.b.x - segment.a.x;
  const dy = segment.b.y - segment.a.y;
  if (dx === 0 && dy === 0) {
    return Math.hypot(point.x - segment.a.x, point.y - segment.a.y);
  }
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const proj = (point.x - segment.a.x) * ux + (point.y - segment.a.y) * uy;
  const clamped = Math.max(0, Math.min(len, proj));
  return Math.hypot(point.x - (segment.a.x + clamped * ux), point.y - (segment.a.y + clamped * uy));
}

function orient(p: Point, q: Point, r: Point): number {
  return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
}

function onSegment(p: Point, q: Point, r: Point): boolean {
  return (
    q.x >= Math.min(p.x, r.x) &&
    q.x <= Math.max(p.x, r.x) &&
    q.y >= Math.min(p.y, r.y) &&
    q.y <= Math.max(p.y, r.y)
  );
}

/**
 * Tests whether two closed segments intersect (including collinear overlap and
 * endpoint contact). [draft]
 */
export function segmentIntersectsSegment(a: Segment, b: Segment): boolean {
  const o1 = orient(a.a, a.b, b.a);
  const o2 = orient(a.a, a.b, b.b);
  const o3 = orient(b.a, b.b, a.a);
  const o4 = orient(b.a, b.b, a.b);

  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true;
  }
  if (o1 === 0 && onSegment(a.a, b.a, a.b)) return true;
  if (o2 === 0 && onSegment(a.a, b.b, a.b)) return true;
  if (o3 === 0 && onSegment(b.a, a.a, b.b)) return true;
  if (o4 === 0 && onSegment(b.a, a.b, b.b)) return true;
  return false;
}

/**
 * Tests whether `segment` (in parent space) intersects `pose` expanded by
 * `toleranceWorld` (default `0`) plus `1e-9 * max(w, h)` boundary slack using
 * Liang-Barsky clipping in local space. Valid within the package numeric domain
 * (`<= 1e12`). [draft]
 */
export function segmentIntersectsPose(segment: Segment, pose: Pose, toleranceWorld = 0): boolean {
  const inv = invertTransform(poseToTransform(pose));
  if (!inv.ok) {
    return false;
  }
  const p0 = applyTransform(inv.value, segment.a);
  const p1 = applyTransform(inv.value, segment.b);

  const tol = toleranceWorld + BOUNDARY_SLACK_FACTOR * Math.max(pose.w, pose.h);
  const minX = -tol;
  const minY = -tol;
  const maxX = pose.w + tol;
  const maxY = pose.h + tol;

  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  let t0 = 0;
  let t1 = 1;

  const checks: readonly [number, number][] = [
    [-dx, p0.x - minX],
    [dx, maxX - p0.x],
    [-dy, p0.y - minY],
    [dy, maxY - p0.y],
  ];

  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}
