import { it, expect } from "vitest";
import type { SceneNode } from "@blanco/model";
import { tidyLine, tidyPoses } from "./tidy";
function node(id: string, x: number, y: number): SceneNode {
  return {
    id,
    type: "core.rect",
    v: 1,
    parentId: null,
    order: id,
    assetIds: [],
    props: {},
    texts: {},
    pose: { x, y, w: 20, h: 20, r: 0 },
  };
}
it("X-13 detects a common band, redistributes columns and preserves perpendicular offsets on reorder", () => {
  const ns = [node("a", 0, 10), node("b", 5, 50), node("c", 2, 100)];
  const col = tidyLine(ns);
  if (!col) throw Error("Expected column");
  expect(col.axis).toBe("y");
  expect(col.gap).toBe(25);
  const poses = tidyPoses(col, 8, { id: "c", index: 0 });
  expect(ns.map((n) => poses.get(n.id)?.y)).toEqual([38, 66, 10]);
  expect(poses.get("c")?.x).toBe(2);
  expect(
    tidyLine(ns.map((n) => ({ ...n, pose: { ...n.pose, x: n.pose.y, y: n.pose.x } })))?.axis,
  ).toBe("x");
  expect(tidyLine([node("a", 0, 0), node("b", 100, 100)])).toBeNull();
  expect(tidyLine([node("a", 0, 0), { ...node("b", 100, 0), parentId: "frame" }])).toBeNull();
});

it("X-13: two touching siblings form a row only when their perpendicular intervals overlap", () => {
  const a = node("a", 0, 0);
  expect(tidyLine([a, node("b", 20, 19)])?.gap).toBe(0);
  expect(tidyLine([a, node("b", 20, 20)])).toBeNull();
});
