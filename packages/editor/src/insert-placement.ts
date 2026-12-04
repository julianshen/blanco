/**
 * Placement for objects created from the dock or the empty state: start at the requested centre
 * and step aside by fixed offsets until the new bounds intersect no sibling, so a new object
 * never lands on top of existing content. Source: bug round 1 (G-17, guide p6).
 */

import { poseBounds, boundsIntersects } from "@blanco/geometry";
import type { Pose, Scene } from "@blanco/model";

export interface InsertSpot {
  /** Centre the shape should occupy, in parent space. */
  readonly centre: { readonly x: number; readonly y: number };
  /** Size of the shape, in parent units. */
  readonly size: { readonly w: number; readonly h: number };
  /** Only siblings in this group block the spot. */
  readonly parentId: string | null;
  /** Step between candidate spots, in parent units. */
  readonly step?: number;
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
  const siblings = scene.nodes.filter((node) => node.parentId === spot.parentId);
  if (siblings.length === 0) return base;
  const target = poseBounds(base);
  if (!siblings.some((sibling) => boundsIntersects(target, poseBounds(sibling.pose)))) return base;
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
      const bounds = poseBounds(pose);
      if (!siblings.some((sibling) => boundsIntersects(bounds, poseBounds(sibling.pose))))
        return pose;
    }
  }
  return base;
}
