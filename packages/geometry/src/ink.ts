import { canvasMetrics, type Point } from "@blanco/model";
import { distancePointToSegment } from "./hit";
export function controlPoints(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  tension: number,
): readonly [number, number, number, number] {
  const d01 = Math.hypot(x1 - x0, y1 - y0);
  const d12 = Math.hypot(x2 - x1, y2 - y1);
  const sum = d01 + d12;
  if (sum === 0) return [x1, y1, x1, y1];
  const fa = (tension * d01) / sum;
  const fb = (tension * d12) / sum;
  return [x1 - fa * (x2 - x0), y1 - fa * (y2 - y0), x1 + fb * (x2 - x0), y1 + fb * (y2 - y0)];
}

/** Control polygons for the same open cardinal spline used by the canvas painter. */
export function* inkCurves(points: readonly number[]): Generator<readonly Point[]> {
  const at = (i: number): Point => ({ x: points[i] ?? 0, y: points[i + 1] ?? 0 });
  if (points.length <= 4) {
    yield [at(0), at(points.length - 2)];
    return;
  }
  let start = at(0),
    previous: Point | undefined;
  for (let i = 2; i < points.length - 2; i += 2) {
    const a = at(i - 2),
      b = at(i),
      c = at(i + 2);
    const [x, y, nx, ny] = controlPoints(a.x, a.y, b.x, b.y, c.x, c.y, canvasMetrics.penTension);
    const incoming = { x, y };
    yield previous ? [start, previous, incoming, b] : [start, incoming, b];
    start = b;
    previous = { x: nx, y: ny };
  }
  if (previous) yield [start, previous, at(points.length - 2)];
}
/** Subdivide until the control polygon lies within tolerance of its chord. */
export function* flattenInk(
  curve: readonly Point[],
  tolerance: number,
): Generator<{ a: Point; b: Point }> {
  const a = curve[0],
    b = curve.at(-1);
  if (!a || !b) return;
  if (curve.slice(1, -1).every((p) => distancePointToSegment(p, { a, b }) <= tolerance)) {
    yield { a, b };
    return;
  }
  const left = [a],
    right = [b];
  let row = curve;
  while (row.length > 1) {
    const next: Point[] = [];
    let prev: Point | undefined;
    for (const p of row) {
      if (prev) next.push({ x: (p.x + prev.x) / 2, y: (p.y + prev.y) / 2 });
      prev = p;
    }
    const first = next[0],
      last = next.at(-1);
    if (!first || !last) return;
    left.push(first);
    right.unshift(last);
    row = next;
  }
  yield* flattenInk(left, tolerance);
  yield* flattenInk(right, tolerance);
}
