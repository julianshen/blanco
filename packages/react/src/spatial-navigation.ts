import type { Point } from "@blanco/model";

export interface SpatialObject {
  readonly id: string;
  readonly parent: string | null;
  readonly point: Point;
}
export function spatialNearest(
  objects: readonly SpatialObject[],
  ids: readonly string[],
  viewCentre: Point,
  axis: Point,
  parent: string | null,
): SpatialObject | undefined {
  const selected = new Set(ids);
  const origins = objects.filter((o) => selected.has(o.id));
  const origin = origins.length
    ? {
        x:
          (Math.min(...origins.map((o) => o.point.x)) +
            Math.max(...origins.map((o) => o.point.x))) /
          2,
        y:
          (Math.min(...origins.map((o) => o.point.y)) +
            Math.max(...origins.map((o) => o.point.y))) /
          2,
      }
    : viewCentre;
  let best: SpatialObject | undefined,
    bestScore = Infinity;
  for (const candidate of objects) {
    if (
      selected.has(candidate.id) ||
      candidate.parent !== (origins[0] ? origins[0].parent : parent)
    )
      continue;
    const dx = candidate.point.x - origin.x,
      dy = candidate.point.y - origin.y;
    const along = dx * axis.x + dy * axis.y,
      across = Math.abs(dx * axis.y - dy * axis.x);
    if (origins.length && (along <= 0 || across > along)) continue;
    const score = origins.length ? along + 2 * across : Math.hypot(dx, dy);
    if (score < bestScore || (score === bestScore && best && candidate.id < best.id)) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}
