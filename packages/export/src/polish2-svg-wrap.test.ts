import { expect, it } from "vitest";
import type { ShapeDefinition } from "@blanco/editor";
import type { Scene, SceneNode } from "@blanco/model";
import { exportSvg } from "./svg";

const shape: ShapeDefinition = {
  type: "test.card",
  v: 1,
  defaults: () => ({ pose: { x: 0, y: 0, w: 100, h: 160, r: 0 }, props: {}, texts: {} }),
  validate: () => [],
  migrateOne: (node) => ({ ok: true, value: node }),
  geometry: {
    bounds: (node) => ({ x: 0, y: 0, w: node.pose.w, h: node.pose.h, r: 0 }),
    hitTest: () => true,
    ports: () => [],
  },
  accessibleName: () => "Card",
  exportSvg: (node) => `<text x="12" y="24">${node.texts["body"] ?? ""}</text>`,
  fieldAccess: () => "writable",
};

function scene(body: string, w = 100): Scene {
  const node: SceneNode = {
    id: "sticky",
    type: "test.card",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w, h: 160, r: 0 },
    props: { color: "yellow" },
    texts: { body },
    assetIds: [],
  };
  return {
    format: "blanco",
    version: 1,
    id: "board",
    title: "Test",
    nodes: [node],
    edges: [],
    assets: [],
  };
}

function svg(body: string, w = 100): string {
  const result = exportSvg({
    scene: scene(body, w),
    shape: () => shape,
    scope: { kind: "board" },
    fallback: "placeholder",
  });
  if (!result.ok) throw new Error(result.problem.message);
  return result.value.svg;
}

it("R-28 G-09: SVG wraps a two-word sticky between words", () => {
  const output = svg("Alpha beta");
  expect(output).toContain('<tspan x="12" dy="0">Alpha</tspan>');
  expect(output).toContain('<tspan x="12" dy="18.2">beta</tspan>');
});

it("R-28 G-09: SVG still breaks a single word wider than the line", () => {
  const output = svg("Extraordinary");
  expect(output.match(/<tspan/gu)?.length ?? 0).toBeGreaterThan(1);
  expect(output).not.toContain(">Extraordinary<");
});

it("R-28 G-09: SVG wraps Chinese text per character", () => {
  const output = svg("中文文字", 50);
  expect(output.match(/<tspan/gu)).toHaveLength(4);
});
