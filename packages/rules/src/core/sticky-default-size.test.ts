import { expect, it } from "vitest";
import type { SceneNode } from "@blanco/model";
import { coreShapes } from "./shapes";
import { CORE_SHAPE_DEFAULTS } from "./defaults";

it("R-28 G-14: new sticky defaults to a 160 × 160 square", () => {
  expect(CORE_SHAPE_DEFAULTS["core.sticky"]().pose).toMatchObject({ w: 160, h: 160 });
});

it("R-28 G-14: wrapped edits grow the sticky below its saved pose with the same width and fill", () => {
  const shape = coreShapes.find(({ type }) => type === "core.sticky");
  if (!shape) throw new Error("Missing sticky shape");
  const defaults = shape.defaults();
  const sticky: SceneNode = {
    ...defaults,
    id: "sticky",
    type: "core.sticky",
    v: 1,
    parentId: null,
    order: "h",
    props: { color: "green" },
    assetIds: [],
    createdBy: "ian",
  };
  const edited = {
    ...sticky,
    texts: { body: "Review the current proposal and write down the team's questions. ".repeat(5) },
  };
  const start = shape.geometry.bounds(sticky);
  const grown = shape.geometry.bounds(edited);
  expect(grown).toMatchObject({ x: start.x, y: start.y, w: start.w });
  expect(grown.h).toBeGreaterThan(start.h);
  expect(shape.geometry.hitTest(edited, { x: 8, y: grown.h - 1 }, 0)).toBe(true);
  expect(edited.pose).toEqual(sticky.pose);
  expect(edited.props).toEqual({ color: "green" });
});
