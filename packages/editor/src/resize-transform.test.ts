import { expect, it } from "vitest";
import {
  hitTransformHandle,
  poseFromAnchor,
  resizePose,
  rotatePose,
  transformHandles,
  visibleHandleIds,
  worldTransformOfNode,
  type TransformMetrics,
} from "./select-transform";
import { applyTransform, poseCorners, poseToTransform } from "@blanco/geometry";
import type { Pose, Scene, SceneNode } from "@blanco/model";

const metrics: TransformMetrics = { handle: 8, mouseHit: 12, touchHit: 44, rotateGap: 24 };

const pose = (over: Partial<Pose> = {}): Pose => ({
  x: 100,
  y: 100,
  w: 200,
  h: 100,
  r: 0,
  ...over,
});
const close = (a: number, b: number): number => Math.abs(a - b);
const cornersNear = (actual: Pose, expected: Pose): boolean => {
  const a = poseCorners(actual);
  const b = poseCorners(expected);
  return a.every((point, i) => close(point.x, b[i]!.x) < 1e-9 && close(point.y, b[i]!.y) < 1e-9);
};

it("TASK-131: sections resize but never expose a rotate handle", () => {
  expect([...visibleHandleIds("core.section", pose(), 1)].sort()).toEqual(
    ["e", "n", "ne", "nw", "s", "se", "sw", "w"].sort(),
  );
  expect([...visibleHandleIds("core.section", { ...pose(), w: 20, h: 20 }, 1)]).toEqual(["se"]);
});

it("G-17: handle layout places corners, edge midpoints and a rotate handle above the top edge", () => {
  const handles = transformHandles(pose(), 1, metrics);
  const byId = new Map(handles.map((handle) => [handle.id, handle.at]));
  expect(byId.get("nw")).toEqual({ x: 100, y: 100 });
  expect(byId.get("ne")).toEqual({ x: 300, y: 100 });
  expect(byId.get("se")).toEqual({ x: 300, y: 200 });
  expect(byId.get("sw")).toEqual({ x: 100, y: 200 });
  expect(byId.get("n")).toEqual({ x: 200, y: 100 });
  expect(byId.get("e")).toEqual({ x: 300, y: 150 });
  expect(byId.get("s")).toEqual({ x: 200, y: 200 });
  expect(byId.get("w")).toEqual({ x: 100, y: 150 });
  expect(byId.get("rotate")).toEqual({ x: 200, y: 224 });
});

it("G-17: handle sizes and the rotate gap are fixed on screen, not in world units", () => {
  // At 50% zoom the same screen gap doubles in world units.
  const handles = transformHandles(pose(), 0.5, metrics);
  const rotate = handles.find((handle) => handle.id === "rotate")!.at;
  expect(rotate.y).toBeCloseTo(200 + 48, 9);
  // At 200% zoom it halves.
  const zoomed = transformHandles(pose(), 2, metrics);
  expect(zoomed.find((handle) => handle.id === "rotate")!.at.y).toBeCloseTo(200 + 12, 9);
});

it("G-17: handle hit tests use the pointer's screen radius divided by zoom", () => {
  const parent = worldTransformOfNode(sceneWith(rootNode(pose())), rootNode(pose()));
  // 12 px mouse hit at zoom 1 reaches 12 world units.
  expect(hitTransformHandle(pose(), parent, 1, metrics, { x: 308, y: 208 }, "mouse")).toBe("se");
  expect(hitTransformHandle(pose(), parent, 1, metrics, { x: 320, y: 220 }, "mouse")).toBeNull();
  // Touch targets are 44 px: a 21 world-unit offset is still a handle at zoom 1.
  expect(hitTransformHandle(pose(), parent, 1, metrics, { x: 315, y: 215 }, "touch")).toBe("se");
  expect(hitTransformHandle(pose(), parent, 1, metrics, { x: 320, y: 220 }, "touch")).toBeNull();
  // At 50% zoom the 12 px radius reaches 24 world units.
  expect(hitTransformHandle(pose(), parent, 0.5, metrics, { x: 314, y: 214 }, "mouse")).toBe("se");
  expect(hitTransformHandle(pose(), parent, 0.5, metrics, { x: 330, y: 230 }, "mouse")).toBeNull();
  // At 200% zoom it shrinks to 6.
  expect(hitTransformHandle(pose(), parent, 2, metrics, { x: 305, y: 205 }, "mouse")).toBeNull();
});

it("G-17: dragging the south-east corner keeps the north-west corner anchored", () => {
  const resized = resizePose(pose(), "se", { x: 360, y: 240 }, { shift: false });
  expect(resized).toEqual({ x: 100, y: 100, w: 260, h: 140, r: 0 });
  expect(cornersNear(resized, { x: 100, y: 100, w: 260, h: 140, r: 0 })).toBe(true);
});

it("G-17: dragging the north-west corner keeps the south-east corner anchored", () => {
  const resized = resizePose(pose(), "nw", { x: 40, y: 60 }, { shift: false });
  expect(resized.x).toBeCloseTo(40, 9);
  expect(resized.y).toBeCloseTo(60, 9);
  expect(resized.w).toBeCloseTo(260, 9);
  expect(resized.h).toBeCloseTo(140, 9);
  expect(cornersNear(resized, { x: 40, y: 60, w: 260, h: 140, r: 0 })).toBe(true);
});

it("G-17: dragging an edge handle moves one side and keeps the other", () => {
  const west = resizePose(pose(), "e", { x: 360, y: 150 }, { shift: false });
  expect(west).toEqual({ x: 100, y: 100, w: 260, h: 100, r: 0 });
  const east = resizePose(pose(), "w", { x: 40, y: 150 }, { shift: false });
  expect(east).toEqual({ x: 40, y: 100, w: 260, h: 100, r: 0 });
  const north = resizePose(pose(), "s", { x: 200, y: 240 }, { shift: false });
  expect(north).toEqual({ x: 100, y: 100, w: 200, h: 140, r: 0 });
  const south = resizePose(pose(), "n", { x: 200, y: 60 }, { shift: false });
  expect(south).toEqual({ x: 100, y: 60, w: 200, h: 140, r: 0 });
});

it("G-17: Shift keeps the start aspect ratio", () => {
  const resized = resizePose(pose(), "se", { x: 360, y: 240 }, { shift: true });
  expect(resized.w).toBeCloseTo(260, 9);
  expect(resized.h).toBeCloseTo(130, 9);
  const narrow = resizePose(pose(), "e", { x: 360, y: 150 }, { shift: true });
  expect(narrow.w).toBeCloseTo(260, 9);
  expect(narrow.h).toBeCloseTo(130, 9);
});

it("G-17: resizing never shrinks below the minimum", () => {
  const resized = resizePose(pose(), "se", { x: 90, y: 90 }, { shift: false });
  expect(resized.w).toBe(16);
  expect(resized.h).toBe(16);
});

it("G-17: resizing a rotated pose keeps the rotated opposite corner anchored", () => {
  const start = pose({ r: Math.PI / 4 });
  const anchor = poseCorners(start)[0];
  const resized = resizePose(start, "se", { x: 400, y: 400 }, { shift: false });
  const kept = poseCorners(resized)[0];
  expect(close(kept.x, anchor.x)).toBeLessThan(1e-9);
  expect(close(kept.y, anchor.y)).toBeLessThan(1e-9);
  expect(resized.r).toBeCloseTo(Math.PI / 4, 9);
});

it("G-17: the rotate handle turns the pose about its centre", () => {
  const start = pose();
  const rotated = rotatePose(start, { x: 200, y: 274 }, { x: 300, y: 150 });
  // Pointer moved from straight below the centre to due east: a quarter turn clockwise.
  expect(rotated.r).toBeCloseTo(-Math.PI / 2, 9);
  expect(rotated.x).toBe(start.x);
  expect(rotated.y).toBe(start.y);
  expect(rotated.w).toBe(start.w);
  expect(rotated.h).toBe(start.h);
});

it("G-17: poseFromAnchor lands the local anchor point on the parent anchor for rotated poses", () => {
  const anchor = { x: 37, y: -12 };
  for (const r of [0, Math.PI / 6, -Math.PI / 3]) {
    for (const local of [
      { x: 0, y: 0 },
      { x: 120, y: 0 },
      { x: 60, y: 40 },
    ]) {
      const result = poseFromAnchor(120, 40, r, local, anchor);
      const landed = applyTransform(poseToTransform(result), local);
      expect(close(landed.x, anchor.x)).toBeLessThan(1e-9);
      expect(close(landed.y, anchor.y)).toBeLessThan(1e-9);
    }
  }
});

const sceneWith = (node: Omit<SceneNode, "createdBy" | "locked">): Scene => ({
  format: "blanco",
  version: 1,
  id: "b",
  title: "b",
  nodes: [{ ...node, locked: false }],
  edges: [],
  assets: [],
});

const rootNode = (nodePose: Pose): Omit<SceneNode, "createdBy" | "locked"> => ({
  id: "n1",
  type: "core.rect",
  v: 1,
  order: "a0",
  parentId: null,
  assetIds: [],
  pose: nodePose,
  props: {},
  texts: {},
});

it("guideline v2 §3.5: stickies expose corners, and tiny selections only the bottom-right handle", () => {
  expect([...visibleHandleIds("core.sticky", pose(), 1)].sort()).toEqual(
    ["ne", "nw", "rotate", "se", "sw"].sort(),
  );
  expect([...visibleHandleIds("core.rect", pose(), 1)].sort()).toEqual(
    ["e", "n", "ne", "nw", "rotate", "s", "se", "sw", "w"].sort(),
  );
  expect([...visibleHandleIds("core.rect", { ...pose(), w: 20, h: 20 }, 1)]).toEqual(["se"]);
  expect([...visibleHandleIds("core.rect", { ...pose(), w: 30, h: 30 }, 1)]).toHaveLength(9);
  expect([...visibleHandleIds("core.rect", { ...pose(), w: 30, h: 30 }, 0.7)]).toEqual(["se"]);
  expect([...visibleHandleIds("core.rect", { ...pose(), w: 40, h: 40 }, 0.7)]).toHaveLength(9);
});
