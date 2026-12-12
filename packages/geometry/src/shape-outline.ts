import type { Point, Pose } from "@blanco/model";
import { distancePointToSegment } from "./hit";

export const outlineShapeTypes = [
  "core.triangle",
  "core.star",
  "core.callout",
  "core.blockArrow",
] as const;
export type OutlineShapeType = (typeof outlineShapeTypes)[number];

export function isOutlineShape(type: string): type is OutlineShapeType {
  return outlineShapeTypes.some((shape) => shape === type);
}

/** Ordered vertices in node-local space. The renderer closes the last edge. */
export function shapeOutline(type: OutlineShapeType, w: number, h: number): readonly Point[] {
  const point = (x: number, y: number) => ({ x: x * w, y: y * h });
  switch (type) {
    case "core.triangle":
      return [point(0.5, 0), point(1, 1), point(0, 1)];
    case "core.star":
      // A five-point star normalized to touch every side of the pose.
      return [
        point(0.5, 0),
        point(0.618, 0.382),
        point(1, 0.382),
        point(0.691, 0.618),
        point(0.809, 1),
        point(0.5, 0.764),
        point(0.191, 1),
        point(0.309, 0.618),
        point(0, 0.382),
        point(0.382, 0.382),
      ];
    case "core.blockArrow":
      return [
        point(0, 0.25),
        point(0.6, 0.25),
        point(0.6, 0),
        point(1, 0.5),
        point(0.6, 1),
        point(0.6, 0.75),
        point(0, 0.75),
      ];
    case "core.callout": {
      const bottom = 0.8 * h;
      const radius = 0.12 * Math.min(w, h);
      const corner = (cx: number, cy: number, quadrant: number): Point[] =>
        Array.from({ length: 9 }, (_, i) => {
          const angle = ((quadrant + i / 8) * Math.PI) / 2;
          return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
        });
      return [
        ...corner(radius, radius, 2),
        ...corner(w - radius, radius, 3),
        ...corner(w - radius, bottom - radius, 0),
        point(0.38, 0.8),
        point(0.14, 1),
        point(0.2, 0.8),
        ...corner(radius, bottom - radius, 1),
      ];
    }
  }
}

export function shapeOutlineContains(
  outline: readonly Point[],
  local: Point,
  tolerance = 0,
): boolean {
  let inside = false;
  let previous = outline.at(-1);
  if (!previous) return false;
  for (const current of outline) {
    if (distancePointToSegment(local, { a: previous, b: current }) <= Math.max(0, tolerance))
      return true;
    if (current.y > local.y !== previous.y > local.y) {
      const crossX =
        current.x + ((local.y - current.y) * (previous.x - current.x)) / (previous.y - current.y);
      if (local.x < crossX) inside = !inside;
    }
    previous = current;
  }
  return inside;
}

/** Inscribed rectangle for label layout, in node-local coordinates. */
export function shapeLabelBox(
  type: OutlineShapeType,
  w: number,
  h: number,
): Pick<Pose, "x" | "y" | "w" | "h"> {
  const box = (x: number, y: number, width: number, height: number) => ({
    x: x * w,
    y: y * h,
    w: width * w,
    h: height * h,
  });
  switch (type) {
    case "core.triangle":
      return box(0.25, 0.5, 0.5, 0.48);
    case "core.star":
      return box(0.31, 0.4, 0.38, 0.21);
    case "core.blockArrow":
      return box(0.02, 0.26, 0.77, 0.48);
    case "core.callout":
      return box(0.06, 0.06, 0.88, 0.68);
  }
}

export function shapeOutlinePorts(
  type: OutlineShapeType,
  w: number,
  h: number,
): readonly { id: string; at: Point }[] {
  const port = (id: string, x: number, y: number) => ({ id, at: { x: x * w, y: y * h } });
  switch (type) {
    case "core.triangle":
      return [port("n", 0.5, 0), port("e", 0.75, 0.5), port("s", 0.5, 1), port("w", 0.25, 0.5)];
    case "core.star":
      return [
        port("n", 0.5, 0),
        port("e", 1, 0.382),
        port("se", 0.809, 1),
        port("sw", 0.191, 1),
        port("w", 0, 0.382),
      ];
    case "core.blockArrow":
      return [port("n", 0.6, 0), port("e", 1, 0.5), port("s", 0.6, 1), port("w", 0, 0.5)];
    case "core.callout":
      return [
        port("n", 0.5, 0),
        port("e", 1, 0.4),
        port("s", 0.5, 0.8),
        port("w", 0, 0.4),
        port("tail", 0.14, 1),
      ];
  }
}
