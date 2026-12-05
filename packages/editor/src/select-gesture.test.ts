import { expect, it } from "vitest";
import { poseBounds, poseCorners, type Bounds } from "@blanco/geometry";
import type { Point, Scene, SceneNode } from "@blanco/model";
import { adoptionTarget, marqueeSelection, worldTransformOfParent } from "./select-transform";

const pose = (over: Partial<SceneNode["pose"]>): SceneNode["pose"] => ({
  x: 0,
  y: 0,
  w: 100,
  h: 80,
  r: 0,
  ...over,
});

let counter = 0;
const node = (over: Partial<SceneNode> & { readonly id?: string }): SceneNode => ({
  id: over.id ?? `n${String((counter += 1))}`,
  type: "core.rect",
  v: 1,
  order: `a${String(counter).padStart(2, "0")}`,
  parentId: null,
  locked: false,
  assetIds: [],
  pose: pose({}),
  props: {},
  texts: {},
  ...over,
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

/** World corners of the pose; the stub geometry the gesture helpers rely on. */
const cornersOf = (n: SceneNode): readonly Point[] => poseCorners(n.pose);
const boundsOf = (node: SceneNode): Bounds => poseBounds(node.pose);

it("N2: the marquee selects non-section objects it touches", () => {
  const a = node({ id: "a", pose: pose({ x: 300, y: 300 }) });
  const b = node({ id: "b", pose: pose({ x: 500, y: 300 }) });
  const hits = marqueeSelection(
    scene(a, b),
    { minX: 250, minY: 250, maxX: 340, maxY: 420 },
    cornersOf,
  );
  expect(hits).toEqual(["a"]);
});

it("N2: the marquee selects a section only when the marquee fully encloses it", () => {
  const section = node({
    id: "s",
    type: "core.section",
    pose: pose({ x: 400, y: 200, w: 350, h: 250 }),
  });
  const touched = marqueeSelection(
    scene(section),
    { minX: 380, minY: 180, maxX: 500, maxY: 300 },
    cornersOf,
  );
  expect(touched).toEqual([]);
  const enclosed = marqueeSelection(
    scene(section),
    { minX: 380, minY: 180, maxX: 780, maxY: 480 },
    cornersOf,
  );
  expect(enclosed).toEqual(["s"]);
});

it("N6: the adoption target is the topmost unlocked section containing the drop point", () => {
  const inner = node({
    id: "inner",
    type: "core.section",
    order: "b",
    pose: pose({ x: 200, y: 200, w: 300, h: 200 }),
  });
  const outer = node({
    id: "outer",
    type: "core.section",
    order: "a",
    pose: pose({ x: 100, y: 100, w: 500, h: 400 }),
  });
  expect(adoptionTarget(scene(outer, inner), { x: 300, y: 300 }, "mover", boundsOf)?.id).toBe(
    "inner",
  );
  expect(adoptionTarget(scene(outer, inner), { x: 150, y: 150 }, "mover", boundsOf)?.id).toBe(
    "outer",
  );
});

it("N6: adoption skips locked sections and the dragged subtree", () => {
  const locked = node({
    id: "locked",
    type: "core.section",
    locked: true,
    pose: pose({ x: 200, y: 200, w: 300, h: 200 }),
  });
  expect(adoptionTarget(scene(locked), { x: 300, y: 300 }, "mover", boundsOf)).toBeUndefined();
  const dragged = node({
    id: "dragged",
    type: "core.section",
    pose: pose({ x: 200, y: 200, w: 300, h: 200 }),
  });
  expect(adoptionTarget(scene(dragged), { x: 300, y: 300 }, "dragged", boundsOf)).toBeUndefined();
});

it("N6: the parent-chain transform maps a member pose into board space", () => {
  const section = node({
    id: "s",
    type: "core.section",
    pose: pose({ x: 100, y: 100, w: 300, h: 200 }),
  });
  const member = node({ id: "m", parentId: "s", pose: pose({ x: 10, y: 20 }) });
  const board = worldTransformOfParent(scene(section, member), null);
  const local = worldTransformOfParent(scene(section, member), "s");
  // The member's board position is its section origin plus the local offset.
  expect(board[4]).toBe(0);
  expect(local[4]).toBe(100);
  expect(local[5]).toBe(100);
});
