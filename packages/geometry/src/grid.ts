import type { Endpoint, Point, Pose } from "@blanco/model";
import { applyTransform, invertTransform } from "./transform";
import type { Transform } from "./types";

export type GridMode = "dots" | "lines" | "none";

export interface GridPreferences {
  readonly mode: GridMode;
  readonly snap: boolean;
  /** Enabled unless explicitly disabled, including legacy settings. */
  readonly guides?: boolean;
  readonly dimensions?: boolean;
  readonly wheel?: "trackpad" | "mouse";
  readonly minimap?: boolean;
}

export const defaultGrid = Object.freeze({ mode: "dots", snap: false } satisfies GridPreferences);
export const gridStep = 16;

export function nudgeStep(grid: GridPreferences | undefined, shift = false): number {
  return grid?.snap ? gridStep : shift ? 10 : 1;
}

/** Keep display thinning independent of the fixed world-space snapping interval. */
export function gridGap(zoom: number, spacing: number): number {
  let gap = zoom * spacing;
  if (!Number.isFinite(gap) || gap <= 0) return spacing;
  while (gap < 12) gap *= 2;
  return gap;
}

export function snapGridPoint(point: Point): Point {
  return {
    x: 0 + Math.round(point.x / gridStep) * gridStep,
    y: 0 + Math.round(point.y / gridStep) * gridStep,
  };
}

/** Snap the world pose's unrotated top-left, then recover its local position. */
export function snapGridPose(pose: Pose, parent?: Transform): Pose {
  if (!parent) return { ...pose, ...snapGridPoint(pose) };
  const inverse = invertTransform(parent);
  if (!inverse.ok) return pose;
  const dx = pose.w / 2;
  const dy = pose.h / 2;
  const center = applyTransform(parent, { x: pose.x + dx, y: pose.y + dy });
  const topLeft = snapGridPoint({ x: center.x - dx, y: center.y - dy });
  const local = applyTransform(inverse.value, { x: topLeft.x + dx, y: topLeft.y + dy });
  return { ...pose, x: local.x - dx, y: local.y - dy };
}

export function snapGridEndpoint(endpoint: Endpoint): Endpoint {
  return endpoint.kind === "bound" ? endpoint : { kind: "point", ...snapGridPoint(endpoint) };
}
