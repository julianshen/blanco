import type { Point, Pose } from "@blanco/model";
import { poseCorners } from "./transform";
import type { Bounds } from "./types";

/** Returns the tight axis-aligned `Bounds` enclosing all four corners of `pose`. [draft] */
export function poseBounds(pose: Pose): Bounds {
  const [c0, c1, c2, c3] = poseCorners(pose);
  return {
    minX: Math.min(c0.x, c1.x, c2.x, c3.x),
    minY: Math.min(c0.y, c1.y, c2.y, c3.y),
    maxX: Math.max(c0.x, c1.x, c2.x, c3.x),
    maxY: Math.max(c0.y, c1.y, c2.y, c3.y),
  };
}

/**
 * Returns the tight axis-aligned `Bounds` of `points`, or `null` when empty
 * (never `{0, 0, 0, 0}`). [draft]
 */
export function pointsBounds(points: readonly Point[]): Bounds | null {
  if (points.length === 0) {
    return null;
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Returns the tight union of `boxes`, or `null` when `boxes` is empty
 * (never zeros). [draft]
 */
export function unionBounds(boxes: readonly Bounds[]): Bounds | null {
  if (boxes.length === 0) {
    return null;
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const box of boxes) {
    if (box.minX < minX) minX = box.minX;
    if (box.minY < minY) minY = box.minY;
    if (box.maxX > maxX) maxX = box.maxX;
    if (box.maxY > maxY) maxY = box.maxY;
  }
  return { minX, minY, maxX, maxY };
}

/** Tests whether `point` lies within `bounds` expanded by `tolerance` (default `0`). [draft] */
export function boundsContainsPoint(bounds: Bounds, point: Point, tolerance = 0): boolean {
  return (
    point.x >= bounds.minX - tolerance &&
    point.x <= bounds.maxX + tolerance &&
    point.y >= bounds.minY - tolerance &&
    point.y <= bounds.maxY + tolerance
  );
}

/** Tests whether two axis-aligned bounding boxes overlap (inclusive of shared edges). [draft] */
export function boundsIntersects(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}
