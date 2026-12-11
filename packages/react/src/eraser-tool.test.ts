import { expect, it } from "vitest";
import type { SceneNode } from "@blanco/model";
import { erasesStroke } from "./eraser-tool";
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
