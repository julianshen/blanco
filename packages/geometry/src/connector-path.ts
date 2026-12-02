import type { Point } from "@blanco/model";

/** The rendered and selectable connector path, in board coordinates. */
export function connectorPath(a: Point, b: Point, elbow: boolean): readonly Point[] {
  if (!elbow) return [a, b];
  const x = (a.x + b.x) / 2;
  return [a, { x, y: a.y }, { x, y: b.y }, b];
}
