import { canvasMetrics, type Point } from "@blanco/model";
import type { Bounds } from "./types";

export interface GuideLine {
  readonly from: Point;
  readonly to: Point;
  readonly gap?: number;
}
export interface GuideMatch {
  readonly delta: number;
  readonly lines: readonly GuideLine[];
}
export type GuideAxes = Partial<Record<"x" | "y", GuideMatch>>;
export type GuideAnchors = readonly ("min" | "center" | "max")[];
const all = ["min", "max", "center"] as const;

export function alignmentGuides(
  box: Bounds,
  neighbours: readonly Bounds[],
  zoom: number,
  options: { x?: GuideAnchors; y?: GuideAnchors; travel?: Point } = {},
): GuideAxes {
  const result: GuideAxes = {};
  for (const axis of ["x", "y"] as const) {
    const horizontal = axis === "x";
    const min = horizontal ? "minX" : "minY",
      max = horizontal ? "maxX" : "maxY";
    const near = horizontal ? "minY" : "minX",
      far = horizontal ? "maxY" : "maxX";
    const point = (v: number, p: number): Point => (horizontal ? { x: v, y: p } : { x: p, y: v });
    const position = (bounds: Bounds, anchor: (typeof all)[number]) =>
      anchor === "min"
        ? bounds[min]
        : anchor === "max"
          ? bounds[max]
          : (bounds[min] + bounds[max]) / 2;
    let distance = Infinity,
      rank = Infinity;
    const consider = (delta: number, priority: number, lines: () => GuideLine[]) => {
      const travel = options.travel?.[axis];
      const d = travel === undefined ? Math.abs(delta) : Math.abs(travel + delta);
      if (
        travel !== undefined &&
        (travel === 0 ||
          Math.sign(travel + delta) !== Math.sign(travel) ||
          Math.abs(travel + delta) > Math.abs(travel))
      )
        return;
      if (
        (travel === undefined && d > canvasMetrics.guideThreshold / zoom) ||
        d > distance ||
        (d === distance && priority >= rank)
      )
        return;
      distance = d;
      rank = priority;
      result[axis] = { delta, lines: lines() };
    };
    let before: Bounds | undefined, after: Bounds | undefined;
    for (const n of neighbours) {
      for (const a of options[axis] ?? all)
        for (const b of all) {
          const at = position(n, b);
          consider(at - position(box, a), Number(a === "center") + Number(b === "center"), () => [
            {
              from: point(at, Math.min(box[near], n[near])),
              to: point(at, Math.max(box[far], n[far])),
            },
          ]);
        }
      if (n[far] <= box[near] || n[near] >= box[far]) continue;
      if (n[max] <= box[min] && (!before || n[max] > before[max])) before = n;
      if (n[min] >= box[max] && (!after || n[min] < after[min])) after = n;
    }
    if (!options[axis] && before && after) {
      const left = before[max],
        right = after[min],
        gap = (right - left - (box[max] - box[min])) / 2;
      const middle = (box[near] + box[far]) / 2;
      consider(left + gap - box[min], 3, () => [
        { from: point(left, middle), to: point(left + gap, middle), gap },
        { from: point(right - gap, middle), to: point(right, middle), gap },
      ]);
    }
  }
  return result;
}
