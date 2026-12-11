import type { SceneNode } from "@blanco/model";
import { expect, it } from "vitest";
import { adjacentPlacement } from "./adjacent-placement";
function node(id: string, x: number, y: number, parentId: string | null = "frame"): SceneNode {
  return {
    id,
    type: "core.rect",
    v: 1,
    order: "a0",
    parentId,
    props: {},
    texts: {},
    assetIds: [],
    pose: { x, y, w: 80, h: 60, r: 0 },
  };
}
it("X-11 skips occupied sibling intervals only along the chosen ray", () => {
  const source = node("source", 0, 0);
  const nodes = [
    source,
    node("one", 96, 0),
    node("two", 192, 0),
    node("other frame", 288, 0, null),
    node("off row", 288, 70),
  ];
  expect(adjacentPlacement(nodes, source, "right")).toMatchObject({
    immediate: false,
    pose: { x: 288, y: 0 },
  });
  expect(adjacentPlacement(nodes, source, "left").pose.x).toBe(-96);
  expect(adjacentPlacement(nodes, source, "above").pose.y).toBe(-76);
  expect(adjacentPlacement(nodes, source, "below")).toMatchObject({
    immediate: true,
    pose: { x: 0, y: 76 },
  });
});
