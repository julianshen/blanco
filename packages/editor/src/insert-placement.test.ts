import { expect, it } from "vitest";
import { freeInsertPose } from "./insert-placement";
import type { Pose, Scene, SceneNode } from "@blanco/model";

const pose = (over: Partial<Pose>): Pose => ({ x: 0, y: 0, w: 160, h: 160, r: 0, ...over });
const node = (id: string, nodePose: Pose): SceneNode => ({
  id,
  type: "core.sticky",
  v: 1,
  order: "a0",
  parentId: null,
  locked: false,
  assetIds: [],
  pose: nodePose,
  props: {},
  texts: {},
});
const scene = (...nodes: readonly SceneNode[]): Scene => ({
  format: "blanco",
  version: 1,
  id: "b",
  title: "b",
  nodes: [...nodes],
  edges: [],
  assets: [],
});

const spot = {
  centre: { x: 550, y: 380 },
  size: { w: 160, h: 160 },
  parentId: null,
} as const;

it("G-17: an insert lands centred on the view when the spot is free", () => {
  const placed = freeInsertPose(scene(), spot);
  expect(placed).toEqual({ x: 550 - 80, y: 380 - 80, w: 160, h: 160, r: 0 });
});

it("G-17: an insert steps aside to the first spot that intersects no sibling", () => {
  const busy = scene(node("a", pose({ x: 470, y: 300 })));
  const placed = freeInsertPose(busy, spot);
  const base = { x: 550 - 80, y: 380 - 80 };
  // The centre is taken, so the first clear spot in the 24-unit ring search wins.
  expect(placed).not.toEqual({ ...base, w: 160, h: 160, r: 0 });
  const sibling = pose({ x: 470, y: 300 });
  const overlaps = (candidate: Pose): boolean =>
    candidate.x < sibling.x + sibling.w &&
    sibling.x < candidate.x + candidate.w &&
    candidate.y < sibling.y + sibling.h &&
    sibling.y < candidate.y + candidate.h;
  expect(overlaps(placed)).toBe(false);
  // It is the closest clear ring: nothing at a smaller offset ring is free.
  for (let ring = 1; ring * 24 < Math.hypot(placed.x - base.x, placed.y - base.y); ring += 1) {
    const candidate = { ...base, x: base.x + ring * 24, y: base.y, w: 160, h: 160, r: 0 };
    expect(overlaps(candidate)).toBe(true);
  }
});

it("G-17: inserts in a group only avoid that group's siblings", () => {
  const inside = scene(
    { ...node("root-child", pose({ x: 470, y: 300 })), parentId: "section" },
    node("root-other", pose({ x: 2000, y: 2000 })),
  );
  const placed = freeInsertPose(inside, spot);
  expect(placed).toEqual({ x: 550 - 80, y: 380 - 80, w: 160, h: 160, r: 0 });
});

it("G-17: a busy board falls back to the centre after the ring search runs out", () => {
  const nodes = Array.from({ length: 120 }, (_, i) =>
    node(`n${String(i)}`, pose({ x: -2000 + (i % 40) * 130, y: -2000 + Math.floor(i / 40) * 130 })),
  );
  const placed = freeInsertPose(scene(...nodes), spot);
  expect(placed).toEqual({ x: 550 - 80, y: 380 - 80, w: 160, h: 160, r: 0 });
});
