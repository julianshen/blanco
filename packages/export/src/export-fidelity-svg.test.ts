import { describe, expect, it } from "vitest";
import type { ShapeDefinition } from "@blanco/editor";
import type { Scene, SceneNode } from "@blanco/model";
import { colorValue, size } from "@blanco/theme";
import { exportSvg } from "./svg";

function baseShape(type: string, exportSvgFn?: (node: SceneNode) => string): ShapeDefinition {
  return {
    type,
    v: 1,
    defaults: () => ({ pose: { x: 0, y: 0, w: 160, h: 96, r: 0 }, props: {}, texts: {} }),
    validate: () => [],
    migrateOne: (n) => ({ ok: true, value: n }),
    geometry: {
      bounds: (n) => ({ x: 0, y: 0, w: n.pose.w, h: n.pose.h, r: 0 }),
      hitTest: () => true,
      ports: () => [],
    },
    accessibleName: (n) => `${type}:${n.id}`,
    ...(exportSvgFn ? { exportSvg: exportSvgFn } : {}),
    fieldAccess: () => "writable",
  };
}

const shapes: Record<string, ShapeDefinition> = {
  "core.section": baseShape("core.section"),
  "core.text": baseShape("core.text"),
  "core.group": baseShape("core.group"),
  "core.sticky": baseShape(
    "core.sticky",
    (n) =>
      `<g><rect width="${String(n.pose.w)}" height="${String(n.pose.h)}" /><text>${n.texts["body"] ?? ""}</text></g>`,
  ),
  "core.rect": baseShape(
    "core.rect",
    (n) =>
      `<g><rect width="${String(n.pose.w)}" height="${String(n.pose.h)}" /><text x="${String(n.pose.w / 2)}" y="${String(n.pose.h / 2)}">${n.texts["label"] ?? ""}</text></g>`,
  ),
  "core.freehand": baseShape("core.freehand", (n) => {
    const pts = (n.props["points"] as number[] | undefined) ?? [];
    const pairs: string[] = [];
    for (let i = 0; i < pts.length; i += 2) {
      pairs.push(`${String(pts[i] ?? 0)},${String(pts[i + 1] ?? 0)}`);
    }
    const width = typeof n.props["width"] === "number" ? n.props["width"] : 2;
    return `<polyline fill="none" stroke-width="${String(width)}" points="${pairs.join(" ")}" />`;
  }),
};

const shapeLookup = (type: string) => shapes[type];

function makeNode(id: string, type: string, overrides: Partial<SceneNode> = {}): SceneNode {
  return {
    id,
    type,
    v: 1,
    parentId: null,
    order: "a",
    pose: { x: 0, y: 0, w: 160, h: 96, r: 0 },
    props: {},
    texts: {},
    assetIds: [],
    ...overrides,
  };
}

function makeScene(nodes: readonly SceneNode[]): Scene {
  return {
    format: "blanco",
    version: 1,
    id: "board-fidelity",
    title: "Fidelity",
    nodes,
    edges: [],
    assets: [],
  };
}

describe("TASK-128: export fidelity for all core shapes", () => {
  it("exports core.section, core.text, and core.group without reporting missing exporters", () => {
    const section = makeNode("sec-1", "core.section", {
      order: "b",
      pose: { x: 0, y: 0, w: 400, h: 300, r: 0 },
      texts: { title: "Planning" },
    });
    const text = makeNode("txt-1", "core.text", {
      order: "c",
      pose: { x: 24, y: 72, w: 180, h: 48, r: 0 },
      texts: { body: "Hello vector" },
    });
    const group = makeNode("grp-1", "core.group", {
      order: "d",
      pose: { x: 0, y: 0, w: 200, h: 200, r: 0 },
    });

    const result = exportSvg({
      scene: makeScene([section, text, group]),
      shape: shapeLookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.missing).toEqual([]);
    expect(result.value.svg).toContain('data-id="sec-1"');
    expect(result.value.svg).toContain("Planning");
    expect(result.value.svg).toContain(`fill="${colorValue("surface.panel")}"`);
    expect(result.value.svg).toContain('data-id="txt-1"');
    expect(result.value.svg).toContain("Hello vector");
    expect(result.value.svg).not.toContain("No vector exporter");
  });

  it("uses the same export bounds and title for missing and empty frame titles", () => {
    function render(texts: SceneNode["texts"]): string {
      const n = makeNode("section", "core.section", {
        pose: { x: 0, y: 0, w: 20, h: 40, r: 0.7 },
        texts,
      });
      const result = exportSvg({
        scene: makeScene([n]),
        shape: shapeLookup,
        scope: { kind: "board" },
        fallback: "placeholder",
      });
      if (!result.ok) throw new Error(result.problem.message);
      return result.value.svg;
    }
    expect(render({})).toBe(render({ title: "Untitled section" }));
    expect(render({})).toBe(render({ title: "" }));
  });

  it("draws sections behind unparented contents regardless of order key", () => {
    const sticky = makeNode("sticky-1", "core.sticky", {
      order: "a",
      pose: { x: 40, y: 60, w: 160, h: 160, r: 0 },
      texts: { body: "Inside section" },
    });
    const section = makeNode("sec-1", "core.section", {
      order: "z",
      pose: { x: 0, y: 0, w: 400, h: 300, r: 0 },
      texts: { title: "Frame" },
    });

    const result = exportSvg({
      scene: makeScene([sticky, section]),
      shape: shapeLookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const secIndex = result.value.svg.indexOf('data-id="sec-1"');
    const stickyIndex = result.value.svg.indexOf('data-id="sticky-1"');
    expect(secIndex).toBeGreaterThan(-1);
    expect(stickyIndex).toBeGreaterThan(secIndex);
  });

  it("renders transparent (null fill) rectangles with explicit fill='none' and visible label", () => {
    const rect = makeNode("rect-clear", "core.rect", {
      props: { fill: null, stroke: "border.strong" },
      texts: { label: "Clear box" },
    });
    const result = exportSvg({
      scene: makeScene([rect]),
      shape: shapeLookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const corners = `rx="${String(size.radius.shape)}" ry="${String(size.radius.shape)}"`;
    expect(result.value.svg).toContain(`<rect width="160" height="96" ${corners} fill="none"`);
    const solid = exportSvg({
      scene: makeScene([{ ...rect, props: { fill: "#008800" } }]),
      shape: shapeLookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    if (!solid.ok) throw new Error(solid.problem.message);
    expect(solid.value.svg).toContain(`<rect width="160" height="96" ${corners} fill="#008800"`);
    expect(solid.value.svg).toContain(`<rect width="160" height="96" ${corners} fill="none"`);
    expect(result.value.svg).toContain("Clear box");
    expect(result.value.svg).toContain(`fill="${colorValue("text.primary")}"`);
  });

  it("renders core.freehand with explicit stroke colour and round caps/joins", () => {
    const freehand = makeNode("pen-1", "core.freehand", {
      props: { points: [0, 0, 40, 20, 80, 10], width: 4 },
    });
    const result = exportSvg({
      scene: makeScene([freehand]),
      shape: shapeLookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.svg).toContain(`stroke="${colorValue("text.primary")}"`);
    expect(result.value.svg).toContain('stroke-linecap="round"');
    expect(result.value.svg).toContain('stroke-linejoin="round"');
  });

  it("TASK-137: exports core.freehand with custom stroke colour token", () => {
    const freehand = makeNode("pen-2", "core.freehand", {
      props: { points: [0, 0, 40, 20], width: 4, stroke: "accent.blue" },
    });
    const result = exportSvg({
      scene: makeScene([freehand]),
      shape: shapeLookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.svg).toContain(`stroke="${colorValue("accent.blue")}"`);
  });

  it("reports unknown plugin types as missing without exposing raw IDs in SVG output", () => {
    const unknown = makeNode("secret-uuid-1234", "outside.widget", {
      texts: { title: "Roadmap Card" },
    });
    const result = exportSvg({
      scene: makeScene([unknown]),
      shape: shapeLookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.missing).toEqual([
      { id: "secret-uuid-1234", type: "outside.widget", reason: "unknown-type" },
    ]);
    expect(result.value.svg).toContain(">outside.widget</text>");
  });
});

it.each(["core.rect", "core.text"])(
  "P9: a shallow shape exports only the visible label lines and a final ellipsis (%s)",
  (type) => {
    const node = makeNode("short", type, {
      pose: { x: 0, y: 0, w: 110, h: 54, r: 0 },
      texts: { [type === "core.text" ? "body" : "label"]: "A full line followed by hidden words" },
    });
    const result = exportSvg({
      scene: makeScene([node]),
      shape: shapeLookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    if (!result.ok) throw new Error(result.problem.message);
    expect(result.value.svg).toContain("…");
    expect(result.value.svg).not.toContain("hidden");
  },
);

it.each(["board", "canvas", "diagram", "object"])(
  "P9: a narrow fixture label retains its initial (%s)",
  (word) => {
    const node = makeNode("tiny", "core.rect", {
      pose: { x: 0, y: 0, w: 46, h: 58, r: 0 },
      texts: { label: word + " layout" },
    });
    const result = exportSvg({
      scene: makeScene([node]),
      shape: shapeLookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    if (!result.ok) throw new Error(result.problem.message);
    expect(result.value.svg).toContain(">" + word.charAt(0) + "</text>");
  },
);

it("X-04: a highlighter is one translucent group around the exported path", () => {
  const stroke = makeNode("marker", "core.freehand", {
    props: { width: 8, points: [0, 0, 40, 0, 10, 20], stroke: "marker.blue", highlighter: true },
  });
  const result = exportSvg({
    scene: makeScene([stroke]),
    shape: shapeLookup,
    scope: { kind: "board" },
    fallback: "placeholder",
  });
  expect(result.ok && result.value.svg).toContain('<g opacity="0.4"><polyline');
});

it("X-09: exports a URL around the whole node, escapes its href, and omits node links", () => {
  const href = "https://example.com/?x=\"yes\"&y=<tag>&z='ok'";
  const nodes = [
    makeNode("web", "core.rect", {
      props: { link: { kind: "url", href } },
      texts: { label: "Web" },
    }),
    makeNode("target", "core.section", { props: { link: { kind: "node", id: "web" } } }),
    makeNode("unsafe", "core.text", {
      props: { link: { kind: "url", href: "javascript:void(0)" } },
    }),
    makeNode("plugin", "outside.widget", { props: { link: { kind: "url", href } } }),
  ];
  const result = exportSvg({
    scene: makeScene(nodes),
    shape: shapeLookup,
    scope: { kind: "board" },
    fallback: "placeholder",
  });
  if (!result.ok) throw Error(result.problem.message);
  expect(result.value.svg).toContain(
    '<a href="https://example.com/?x=&quot;yes&quot;&amp;y=&lt;tag&gt;&amp;z=&apos;ok&apos;"><g data-id="web"',
  );
  expect(result.value.svg).toMatch(/>Web<\/text><\/g><\/g><\/a>/u);
  expect(result.value.svg.match(/<a href=/gu)).toHaveLength(1);
});
