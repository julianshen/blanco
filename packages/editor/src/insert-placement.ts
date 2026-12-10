/**
 * Placement for objects created from the dock or the empty state: start at the requested centre
 * and step aside by fixed offsets until the new bounds intersect no sibling, so a new object
 * never lands on top of existing content. Source: bug round 1 (G-17, guide p6).
 */

import { poseBounds, boundsIntersects, segmentIntersectsPose, type Bounds } from "@blanco/geometry";
import type { Point, Pose, Scene } from "@blanco/model";

export interface InsertSpot {
  /** Centre the shape should occupy, in parent space. */
  readonly centre: { readonly x: number; readonly y: number };
  /** Size of the shape, in parent units. */
  readonly size: { readonly w: number; readonly h: number };
  /** Only siblings in this group block the spot. */
  readonly parentId: string | null;
  /** Step between candidate spots, in parent units. */
  readonly step?: number;
  /** Copy placement can supply world-space obstacles and a preferred visible area. */
  readonly occupied?: readonly Bounds[];
  readonly visible?: Bounds;
  /** Keep at least this much space from every obstacle and connector. */
  readonly gap?: number;
  /** Connector paths the shape must not cross. */
  readonly avoid?: readonly { readonly a: Point; readonly b: Point }[];
}

const DEFAULT_STEP = 24;
const MAX_RINGS = 100;

/**
 * The first free pose centred on `spot.centre`: the centre pose when it overlaps nothing in the
 * group, otherwise the nearest spot offset in rings of `step` units that is clear of every
 * sibling. Falls back to the centre pose when no spot clears out.
 */
export function freeInsertPose(scene: Scene, spot: InsertSpot): Pose {
  const step = spot.step ?? DEFAULT_STEP;
  const base: Pose = {
    x: spot.centre.x - spot.size.w / 2,
    y: spot.centre.y - spot.size.h / 2,
    w: spot.size.w,
    h: spot.size.h,
    r: 0,
  };
  const occupied =
    spot.occupied ??
    scene.nodes.filter((n) => n.parentId === spot.parentId).map((n) => poseBounds(n.pose));
  const gap = spot.gap ?? 0;
  const avoid = spot.avoid ?? [];
  const clear = (pose: Pose): boolean => {
    const bounds = poseBounds(pose);
    const inflated: Bounds = {
      minX: bounds.minX - gap,
      minY: bounds.minY - gap,
      maxX: bounds.maxX + gap,
      maxY: bounds.maxY + gap,
    };
    const expanded: Pose = {
      x: inflated.minX,
      y: inflated.minY,
      w: inflated.maxX - inflated.minX,
      h: inflated.maxY - inflated.minY,
      r: 0,
    };
    return (
      !occupied.some((b) => boundsIntersects(inflated, b)) &&
      !avoid.some((segment) => segmentIntersectsPose(segment, expanded))
    );
  };
  const visible = (p: Pose): boolean =>
    !spot.visible ||
    (p.x >= spot.visible.minX &&
      p.y >= spot.visible.minY &&
      p.x + p.w <= spot.visible.maxX &&
      p.y + p.h <= spot.visible.maxY);
  let firstClear: Pose | undefined;
  if (clear(base)) {
    if (visible(base)) return base;
    firstClear = base;
  }
  for (let ring = 1; ring <= MAX_RINGS; ring += 1) {
    const offsets: readonly (readonly [number, number])[] = [
      [ring * step, 0],
      [-ring * step, 0],
      [0, ring * step],
      [0, -ring * step],
      [ring * step, ring * step],
      [-ring * step, ring * step],
      [ring * step, -ring * step],
      [-ring * step, -ring * step],
    ];
    for (const [dx, dy] of offsets) {
      const pose: Pose = { ...base, x: base.x + dx, y: base.y + dy };
      if (clear(pose)) {
        if (visible(pose)) return pose;
        firstClear ??= pose;
      }
    }
  }
  // The rings sample only eight directions. Check the gaps between obstacles
  // before panning away from a viewport that can already contain the copy.
  const view = spot.visible;
  if (view && base.w <= view.maxX - view.minX && base.h <= view.maxY - view.minY) {
    const obstacles = occupied
      .filter((b) => boundsIntersects(b, view))
      .sort((a, b) => a.minX - b.minX);
    const align = (v: number) => (spot.step === undefined ? v : Math.ceil(v / step) * step);
    const rows = new Set([align(view.minY), ...obstacles.map((b) => align(b.maxY + 1))]);
    for (const y of rows) {
      if (y + base.h > view.maxY) continue;
      let x = align(view.minX);
      for (const b of obstacles) {
        if (b.maxY < y || b.minY > y + base.h || b.maxX < x) continue;
        if (x + base.w < b.minX) break;
        x = align(b.maxX + 1);
      }
      if (x + base.w <= view.maxX) return { ...base, x, y };
    }
  }
  if (firstClear) return firstClear;
  if (occupied.length > 0 || avoid.length > 0) {
    const allBounds: Bounds[] = [
      ...occupied,
      ...avoid.map(({ a, b }) => ({
        minX: Math.min(a.x, b.x),
        minY: Math.min(a.y, b.y),
        maxX: Math.max(a.x, b.x),
        maxY: Math.max(a.y, b.y),
      })),
    ];
    const maxX = allBounds.reduce((max, b) => Math.max(max, b.maxX), base.x);
    const maxY = allBounds.reduce((max, b) => Math.max(max, b.maxY), base.y);
    const minX = allBounds.reduce((min, b) => Math.min(min, b.minX), base.x);
    const minY = allBounds.reduce((min, b) => Math.min(min, b.minY), base.y);
    const snap = (v: number, up: boolean) =>
      spot.step === undefined ? v : up ? Math.ceil(v / step) * step : Math.floor(v / step) * step;
    const fallbacks: Pose[] = [
      { ...base, x: snap(maxX + gap + 1, true) },
      { ...base, y: snap(maxY + gap + 1, true) },
      { ...base, x: snap(minX - gap - 1 - base.w, false) },
      { ...base, y: snap(minY - gap - 1 - base.h, false) },
    ];
    for (const candidate of fallbacks) {
      if (clear(candidate)) return candidate;
    }
    return fallbacks[0] ?? base;
  }
  return base;
}

/** Place in section-local space. When nothing fits, overlap at the requested centre. */
export function sectionInsertPose(
  desired: Pose,
  frame: Pose,
  occupied: readonly Bounds[],
  fallback = desired,
): Pose {
  const bounds = poseBounds(desired);
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const maxX = frame.w - width;
  const maxY = frame.h - height;
  const x = Math.max(0, Math.min(bounds.minX, maxX));
  const y = Math.max(0, Math.min(bounds.minY, maxY));
  const place = (left: number, top: number): Pose => ({
    ...desired,
    x: desired.x + left - bounds.minX,
    y: desired.y + top - bounds.minY,
  });
  if (!occupied.some((b) => x < b.maxX && x + width > b.minX && y < b.maxY && y + height > b.minY))
    return place(x, y);
  // A free rectangle can slide up until it meets the frame or a sibling.
  // Scan those rows from left to right, skipping each blocked interval.
  const sorted = [...occupied].sort((a, b) => a.minX - b.minX);
  const rows = new Set([y, 0, ...sorted.map((b) => b.maxY)]);
  for (const top of rows) {
    if (top < 0 || top > maxY) continue;
    let left = 0;
    for (const b of sorted) {
      if (top >= b.maxY || top + height <= b.minY || left >= b.maxX) continue;
      if (left + width <= b.minX) break;
      left = b.maxX;
    }
    if (left <= maxX) return place(left, top);
  }
  const centre = poseBounds(fallback);
  return place(Math.max(0, Math.min(centre.minX, maxX)), Math.max(0, Math.min(centre.minY, maxY)));
}
