import { expect, it, vi } from "vitest";
import type { SceneNode } from "@blanco/model";
import type { ToolContext, ToolPointer } from "@blanco/editor";
import { erasesStroke, eraserTool } from "./eraser-tool";
const ink: SceneNode = {
  id: "ink",
  type: "core.freehand",
  v: 1,
  order: "a0",
  parentId: null,
  pose: { x: 0, y: 0, w: 1, h: 1, r: 0 },
  props: { points: [0, 0, 100, 0], width: 4 },
  texts: {},
  assetIds: [],
};
function hit(n: SceneNode, from: number, to: number) {
  return erasesStroke(
    new Map([[n.id, n]]),
    n.id,
    { a: { x: 50, y: from }, b: { x: 50, y: to } },
    8,
  );
}
it("X-04: sweep crosses, grazes or misses the actual ink including its width", () => {
  expect(hit(ink, -50, 50)).toBe(true);
  expect(hit(ink, 10, 12)).toBe(true);
  expect(hit(ink, 11, 15)).toBe(false);
  expect(hit({ ...ink, props: { ...ink.props, highlighter: true, width: 20 } }, 15, 20)).toBe(true);
});
it("X-04: locked ink and other objects survive", () => {
  expect(hit({ ...ink, locked: true }, 0, 0)).toBe(false);
  expect(hit({ ...ink, type: "core.sticky" }, 0, 0)).toBe(false);
});

it("X-04: a sweep inside diagonal ink bounds can miss its painted path", () => {
  const diagonal = {
    ...ink,
    pose: { ...ink.pose, w: 100, h: 100 },
    props: { points: [0, 0, 100, 100], width: 4 },
  };
  expect(hit(diagonal, 5, 15)).toBe(false);
  expect(hit(diagonal, 45, 55)).toBe(true);
});
it("X-04: a locked ancestor protects an unlocked stroke", () => {
  const parent = { ...ink, id: "frame", type: "core.section", locked: true };
  const child = { ...ink, parentId: parent.id };
  expect(
    erasesStroke(
      new Map<string, SceneNode>([
        [parent.id, parent],
        [child.id, child],
      ]),
      child.id,
      { a: { x: 50, y: -10 }, b: { x: 50, y: 10 } },
      8,
    ),
  ).toBe(false);
});
it("X-04: release deletes only surviving hits still editable after a remote change", () => {
  const frame = { ...ink, id: "frame", type: "core.section" };
  const removed = { ...ink, id: "removed" };
  const child = { ...ink, id: "child", parentId: frame.id };
  let nodes: SceneNode[] = [frame, ink, removed, child];
  const ctx = {
    view: { camera: { zoom: 1 } },
    session: { snapshot: () => ({ scene: { nodes } }) },
    guideCandidates: () => [ink, removed, child],
    setPreview: vi.fn(),
  } as unknown as ToolContext;
  const pointer = { buttons: 1, world: { x: 50, y: 0 } } as ToolPointer;
  const execute = vi.fn();
  const tool = eraserTool(execute, () => true);
  tool.onPointerDown(ctx, pointer);
  nodes = [ink, child, { ...frame, locked: true }];
  tool.onPointerUp(ctx, pointer);
  expect(execute.mock.calls).toEqual([["core.node.delete", { ids: ["ink"] }, "toolbar"]]);
});
