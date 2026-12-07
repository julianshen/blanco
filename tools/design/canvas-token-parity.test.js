import { expect, it, vi } from "vitest";
import { coreShapes } from "../../packages/rules/src/core/shapes.ts";
import { nodePaint, textBoxSize } from "../../packages/konva/src/painters.ts";
import { exportSvg } from "../../packages/export/src/svg.ts";

import { visibleHandleIds } from "../../packages/editor/src/select-transform.ts";
vi.mock("@blanco/model", async (load) => {
  const model = await load();
  return {
    ...model,
    canvasMetrics: { ...model.canvasMetrics, penTension: 0.5, smallSelectionThreshold: 48 },
  };
});

vi.mock("@blanco/theme", async (load) => {
  const theme = await load();
  return {
    ...theme,
    MIN_STICKY_BORDER_CONTRAST: 10,
    size: {
      ...theme.size,
      "pen.tension": 0.5,
      radius: { ...theme.size.radius, sticky: 17 },
      "shape.labelInset": 23,
    },
    type: { ...theme.type, note: { ...theme.type.note, size: 20, lineHeight: 2 } },
  };
});

const base = {
  id: "shape",
  v: 1,
  parentId: null,
  order: "h",
  pose: { x: 0, y: 0, w: 160, h: 120, r: 0 },
  props: {},
  texts: {},
  assetIds: [],
};
function svg(node) {
  const result = exportSvg({
    scene: {
      format: "blanco",
      version: 1,
      id: "board",
      title: "",
      nodes: [node],
      edges: [],
      assets: [],
    },
    shape: (type) => coreShapes.find((shape) => shape.type === type),
    scope: { kind: "board" },
    fallback: "placeholder",
  });
  if (!result.ok) throw new Error(result.problem.message);
  return result.value.svg;
}

it("R-29: sticky corners use the sticky radius on canvas and in SVG", () => {
  const node = { ...base, type: "core.sticky" };
  expect(nodePaint(node, "full")[0].attrs.cornerRadius).toBe(17);
  expect(svg(node)).toContain('rx="17"');
});

it("R-29: both label backings follow note size and line height", () => {
  const node = {
    ...base,
    type: "core.rect",
    props: { fillPattern: "hatch" },
    texts: { label: "A" },
  };
  const backing = nodePaint(node, "full").find(
    (part) => part.kind === "Rect" && part.attrs.height === 48,
  );
  expect(backing).toBeDefined();
  expect(svg(node)).toContain('height="48"');
});

it("R-29: text sizing, painting and SVG use the text inset", () => {
  const node = { ...base, type: "core.text", texts: { body: "T" } };
  expect(nodePaint(node, "full")[0].attrs.padding).toBe(23);
  expect(textBoxSize("T", 160).h).toBe(70);
  expect(svg(node)).toContain('<text x="23"');
});

it("R-29: a theme border contrast change applies to sticky paint and export", () => {
  const node = { ...base, type: "core.sticky", props: { color: "#808080" } };
  expect(nodePaint(node, "full")[0].attrs.strokeEnabled).toBe(true);
  expect(svg(node)).toMatch(/<rect[^>]*stroke-width="1"/u);
});
it("R-29: the painter and exported Pen curve use the configured tension", () => {
  const node = {
    ...base,
    type: "core.freehand",
    props: { width: 2, points: [0, 0, 10, 10, 20, 0] },
  };
  expect(nodePaint(node, "full")[0].attrs.tension).toBe(0.5);
  expect(svg(node)).toContain("M 0 0 Q 5 10 10 10 Q 15 10 20 0");
});
it("R-29: the small selection cutoff is measured at the current zoom", () => {
  const pose = { ...base.pose, w: 30, h: 30 };
  expect([...visibleHandleIds("core.rect", pose, 1)]).toEqual(["se"]);
  expect(visibleHandleIds("core.rect", pose, 2).has("nw")).toBe(true);
});
