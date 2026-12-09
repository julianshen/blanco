import type { Point } from "@blanco/model";
import { distancePointToSegment } from "./hit";

function rdpRange(
  points: readonly Point[],
  start: number,
  end: number,
  tolerance: number,
  keep: Uint8Array,
): void {
  if (end - start <= 1) return;
  const a = points[start];
  const b = points[end];
  if (!a || !b) return;
  const segment = { a, b };
  let maxDist = -1;
  let maxIndex = -1;
  for (let i = start + 1; i < end; i++) {
    const point = points[i];
    if (!point) continue;
    const dist = distancePointToSegment(point, segment);
    if (dist > maxDist) {
      maxDist = dist;
      maxIndex = i;
    }
  }
  if (maxDist > tolerance && maxIndex !== -1) {
    keep[maxIndex] = 1;
    rdpRange(points, start, maxIndex, tolerance, keep);
    rdpRange(points, maxIndex, end, tolerance, keep);
  }
}

/** Reduce a freehand stroke on commit with Ramer-Douglas-Peucker in canvas units. */
export function thinPolyline(points: readonly Point[], tolerance = 1.5): Point[] {
  if (points.length <= 2) return points.map(({ x, y }) => ({ x, y }));
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  rdpRange(points, 0, points.length - 1, tolerance, keep);
  const result: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (keep[i] && point) result.push({ x: point.x, y: point.y });
  }
  return result;
}
