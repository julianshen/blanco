import { expect, it } from "vitest";
import { spatialNearest } from "./spatial-navigation";
it("X-05: closest sibling in a directional cone, stable ties, nearest viewport object without a selection", () => {
  const object = (id: string, x: number, y: number, parent: string | null = null) => ({
    id,
    point: { x, y },
    parent,
  });
  const all = [
    object("start", 0, 0),
    object("b", 30, 0),
    object("a", 30, 0),
    object("diagonal", 18, 10),
    object("outside", 4, 5),
    object("child", 1, 0, "b"),
  ];
  const find = (ids: string[]) =>
    spatialNearest(all, ids, { x: 3, y: 5 }, { x: 1, y: 0 }, null)?.id;
  expect(find(["start"])).toBe("a");
  expect(find([])).toBe("outside");
});
