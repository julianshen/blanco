import { gridStep, poseBounds } from "@blanco/geometry";
import type { Pose, SceneNode } from "@blanco/model";

export const adjacentDirections = ["right", "left", "above", "below"] as const;
export type AdjacentDirection = (typeof adjacentDirections)[number];
export function quickAddName(type: string): string | undefined {
  switch (type) {
    case "core.rect":
      return "rectangle";
    case "core.sticky":
      return "sticky";
    case "core.ellipse":
      return "ellipse";
    case "core.diamond":
      return "diamond";
    case "core.triangle":
      return "triangle";
    case "core.star":
      return "star";
    case "core.callout":
      return "callout";
    case "core.blockArrow":
      return "block arrow";
    default:
      return undefined;
  }
}

/** Find the first free interval along the chosen ray in the source's parent space. */
export function adjacentPlacement(
  nodes: readonly SceneNode[],
  source: SceneNode,
  direction: AdjacentDirection,
): { pose: Pose; immediate: boolean } {
  const horizontal = direction === "left" || direction === "right";
  const sign = direction === "left" || direction === "above" ? -1 : 1;
  const lo = horizontal ? "minX" : "minY",
    hi = horizontal ? "maxX" : "maxY";
  const crossLo = horizontal ? "minY" : "minX",
    crossHi = horizontal ? "maxY" : "maxX";
  const bounds = poseBounds(source.pose);
  const width = bounds[hi] - bounds[lo];
  const start = sign > 0 ? bounds[lo] : -bounds[hi];
  const first = start + width + gridStep;
  let position = first;
  const intervals = nodes
    .filter((n) => n.id !== source.id && n.parentId === source.parentId)
    .map((n) => poseBounds(n.pose))
    .filter((b) => b[crossLo] < bounds[crossHi] && b[crossHi] > bounds[crossLo])
    .map((b) => (sign > 0 ? { start: b[lo], end: b[hi] } : { start: -b[hi], end: -b[lo] }))
    .sort((a, b) => a.start - b.start);
  for (const interval of intervals) {
    if (interval.start >= position + width) break;
    if (interval.end > position) position = interval.end + gridStep;
  }
  const axis = horizontal ? "x" : "y";
  return {
    pose: { ...source.pose, [axis]: source.pose[axis] + sign * (position - start) },
    immediate: position === first,
  };
}
