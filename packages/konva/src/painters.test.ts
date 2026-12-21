import { expect, it } from "vitest";
import type { Scene, SceneNode } from "@blanco/model";
import type { ShapeDefinition } from "@blanco/editor";
import { color, font, size, type as typography } from "@blanco/theme";
import { nodePaint, edgePaint, paintItemToPaint } from "./painters";
import { createRenderCache } from "./render-cache";
const node: SceneNode = {
  id: "n",
  type: "core.sticky",
  v: 1,
  parentId: null,
  order: "h",
  pose: { x: 0, y: 0, w: 200, h: 200, r: 0 },
  props: { color: "yellow" },
  texts: { body: "hello <world>" },
  assetIds: [],
};
it("arch p7: sticky painters use document text and theme colour; summaries omit text", () => {
  const full = nodePaint(node, "full");
  expect(full.find((p) => p.kind === "Rect")?.attrs["fill"]).toBe(color["sticky.yellow"]);
  expect(full.find((p) => p.kind === "Text")?.attrs["text"]).toBe("hello <world>");
  expect(nodePaint(node, "summary").some((p) => p.kind === "Text")).toBe(false);
});
it("arch p6: unknown shapes use a dashed named placeholder", () => {
  const paints = nodePaint({ ...node, type: "unknown.shape" }, "placeholder");
  expect(paints.find((p) => p.kind === "Rect")?.attrs["dash"]).toEqual([4, 4]);
  expect(paints.find((p) => p.kind === "Text")?.attrs["text"]).toBe("unknown.shape");
});
it("E-04: declared core connector arrows are open strokes at both endpoints", () => {
  const paints = edgePaint(
    {
      id: "e",
      type: "core.connector",
      v: 1,
      order: "h",
      a: { kind: "point", x: 0, y: 0 },
      b: { kind: "point", x: 20, y: 30 },
      props: { startArrow: "arrow", endArrow: "arrow" },
      texts: { label: "edge" },
    },
    { x: 0, y: 0 },
    { x: 20, y: 30 },
    "full",
  );
  const [stroke, start, end, label] = paints;
  expect(stroke).toMatchObject({ kind: "Line", attrs: { points: [0, 0, 20, 30], strokeWidth: 2 } });
  for (const [arrow, tip] of [
    [start, [0, 0]],
    [end, [20, 30]],
  ] as const) {
    expect(arrow).toMatchObject({ kind: "Line", attrs: { strokeWidth: 2 } });
    expect(arrow?.attrs).not.toHaveProperty("closed");
    const points = arrow?.attrs["points"];
    expect(points).toHaveLength(6);
    expect(Array.isArray(points) && points.slice(2, 4)).toEqual(tip);
  }
  expect(label?.kind).toBe("Text");
});
it("TASK-35: paintItemToPaint resolves theme tokens and falls back to text.primary and body", () => {
  const rect = paintItemToPaint({
    kind: "rect",
    x: 4,
    y: 6,
    w: 100,
    h: 50,
    fill: "surface.panel",
    stroke: "unknown.color",
    radius: 6,
  });
  expect(rect.kind).toBe("Rect");
  expect(rect.attrs).toMatchObject({
    fill: color["surface.panel"],
    stroke: color["text.primary"],
    cornerRadius: 6,
  });

  const text = paintItemToPaint({
    kind: "text",
    x: 8,
    y: 10,
    w: 80,
    h: 24,
    text: "Org Node",
    size: "unknown.size",
    color: "unknown.color",
  });
  expect(text.kind).toBe("Text");
  expect(text.attrs).toMatchObject({
    text: "Org Node",
    fontSize: typography.body.size,
    fill: color["text.primary"],
  });
});

it("TASK-135: Text paints for core.text, core.rect, core.sticky, and paintItemToPaint use font.ui", () => {
  const nodes: SceneNode[] = [
    { ...node, id: "t1", type: "core.text", props: {}, texts: { body: "Text" } },
    { ...node, id: "r1", type: "core.rect", props: {}, texts: { label: "Rect" } },
    { ...node, id: "k1", type: "core.sticky", props: { color: "yellow" }, texts: { body: "Note" } },
  ];
  for (const n of nodes) {
    const texts = nodePaint(n, "full").filter((p) => p.kind === "Text");
    expect(texts.length).toBeGreaterThan(0);
    for (const t of texts) {
      expect(t.attrs["fontFamily"]).toBe(font.ui);
    }
  }
  const itemText = paintItemToPaint({
    kind: "text",
    x: 0,
    y: 0,
    w: 100,
    h: 24,
    text: "Item",
  });
  expect(itemText.kind).toBe("Text");
  expect(itemText.attrs["fontFamily"]).toBe(font.ui);
});

it("guideline v2 §3.3: a frame paints one panel rect with a 1 px strong border and no inner title", () => {
  const paints = nodePaint(
    { ...node, id: "sec", type: "core.section", props: {}, texts: { title: "Planning" } },
    "full",
  );
  expect(paints).toHaveLength(1);
  expect(paints[0]?.kind).toBe("Rect");
  expect(paints[0]?.attrs).toMatchObject({
    fill: color["surface.panel"],
    stroke: color["border.strong"],
    strokeWidth: 1,
    strokeScaleEnabled: false,
    cornerRadius: size.radius.frame,
  });
});

it("TASK-137: freehand paints a single-point dot as a Circle and uses stroke colour", () => {
  const dot = nodePaint(
    {
      ...node,
      id: "dot",
      type: "core.freehand",
      props: { points: [10, 20], width: 4, stroke: "accent.blue" },
    },
    "full",
  );
  expect(dot).toHaveLength(1);
  expect(dot[0]?.kind).toBe("Ellipse");
  expect(dot[0]?.attrs).toMatchObject({
    x: 10,
    y: 20,
    radiusX: 2,
    radiusY: 2,
    fill: color["accent.blue"],
    strokeEnabled: false,
  });

  const line = nodePaint(
    {
      ...node,
      id: "line",
      type: "core.freehand",
      props: { points: [0, 0, 20, 20], width: 4, stroke: "accent.purple" },
    },
    "full",
  );
  expect(line[0]?.kind).toBe("Line");
  expect(line[0]?.attrs["stroke"]).toBe(color["accent.purple"]);

  const hexLine = nodePaint(
    {
      ...node,
      id: "hex-line",
      type: "core.freehand",
      props: { points: [0, 0, 20, 20], width: 4, stroke: "#ff0000" },
    },
    "full",
  );
  expect(hexLine[0]?.attrs["stroke"]).toBe("#ff0000");
});

it("TASK-137 fix1 (5): nodePaint processes growing freehand points in O(1) amortised per move", () => {
  const backing: number[] = [];
  let reads = 0;
  const proxy = new Proxy(backing, {
    get(target, prop, receiver) {
      if (typeof prop === "string" && /^\d+$/u.test(prop)) {
        reads++;
      }
      return Reflect.get(target, prop, receiver) as unknown;
    },
  });
  const freehand: SceneNode = {
    ...node,
    id: "grow",
    type: "core.freehand",
    props: { points: proxy, width: 2 },
  };
  for (let i = 0; i < 200; i++) {
    backing.push(i * 2, i);
    nodePaint(freehand, "full");
  }
  // 400 numbers appended; O(n) reads should be well under 2,000 (vs ~80,000 for O(n^2)).
  expect(reads).toBeLessThan(2000);
});

it("TASK-137 fix2 (5): renderCache prepare + plan + nodePaint on 2000-move preview stroke is linear, not quadratic", () => {
  const backing: number[] = [];
  let reads = 0;
  const proxy = new Proxy(backing, {
    get(target, prop, receiver) {
      if (typeof prop === "string" && /^\d+$/u.test(prop)) {
        reads++;
      }
      return Reflect.get(target, prop, receiver) as unknown;
    },
  });
  const baseScene: Scene = {
    format: "blanco",
    version: 1,
    id: "board",
    title: "Test",
    nodes: [],
    edges: [],
    assets: [],
  };
  const freehandShape = {
    type: "core.freehand",
    v: 1,
    geometry: {
      bounds: (n: SceneNode) => {
        const raw = n.props["points"];
        if (Array.isArray(raw)) {
          let sum = 0;
          for (const item of raw) {
            if (typeof item === "number") sum += item;
          }
          return { x: 0, y: 0, w: Math.max(1, sum * 0 + 100), h: 100, r: 0 };
        }
        return { x: 0, y: 0, w: 100, h: 100, r: 0 };
      },
      ports: () => [],
      hit: () => false,
    },
    defaults: () => ({ pose: { x: 0, y: 0, w: 1, h: 1, r: 0 }, props: {}, texts: {} }),
    validate: () => ({ ok: true, value: undefined }),
  } as unknown as ShapeDefinition;
  const lookup = (type: string): ShapeDefinition | undefined =>
    type === "core.freehand" ? freehandShape : undefined;
  const cache = createRenderCache({ lookup, painter: () => undefined });
  try {
    cache.prepare(baseScene, 1, null);
    for (let i = 0; i < 2000; i++) {
      backing.push(i * 2, i);
      const previewNode: SceneNode = {
        ...node,
        id: "__pen_preview__",
        type: "core.freehand",
        props: { points: proxy, width: 2 },
      };
      cache.prepare(baseScene, 1, { nodes: [previewNode], edges: [] });
      cache.plan({
        camera: { offsetX: 0, offsetY: 0, zoom: 1 },
        viewport: { width: 1200, height: 800 },
        editing: new Set(),
        captured: new Set(),
        lookup,
      });
      nodePaint(previewNode, "full");
    }
    // 4,000 numbers appended over 2,000 moves: quadratic would be ~4,000,000 reads; linear stays < 10,000.
    expect(reads).toBeLessThan(10_000);
  } finally {
    cache.dispose();
  }
});
it.each([
  ["thin", "solid", undefined],
  ["medium", "dotted", [2, 4]],
  ["thick", "dashed", [12, 8]],
] as const)("B08: paint %s %s and scale both arrowheads", (width, dash, pattern) => {
  const paints = edgePaint(
    {
      id: "line",
      v: 1,
      type: "core.connector",
      order: "h",
      a: { kind: "point", x: 0, y: 0 },
      b: { kind: "point", x: 80, y: 0 },
      props: {
        stroke: "accent.blue",
        strokeWidth: width,
        dash,
        startArrow: "arrow",
        endArrow: "arrow",
      },
      texts: {},
    },
    { x: 0, y: 0 },
    { x: 80, y: 0 },
    "full",
  );
  expect(paints).toHaveLength(3);
  for (const part of paints)
    expect(part.attrs).toMatchObject({
      stroke: color["accent.blue"],
      strokeWidth: size[`pen.width.${width}`],
    });
  expect(paints[0]?.attrs["dash"]).toEqual(pattern);
  const wing = paints[1]?.attrs["points"];
  expect(Array.isArray(wing) && Math.hypot(Number(wing[0]), Number(wing[1]))).toBeCloseTo(
    (size.space["3"] * size[`pen.width.${width}`]) / size["pen.width.medium"],
  );
});
