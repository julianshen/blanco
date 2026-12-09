import { describe, expect, it } from "vitest";
import type { Scene, SceneNode } from "@blanco/model";
import type { ShapeDefinition } from "@blanco/editor";
import { createSceneIndex } from "./scene-index";
import { renderPlan } from "./render-plan";

function rectShape(): ShapeDefinition {
  return {
    type: "test.rect",
    v: 1,
    defaults: () => ({ pose: { x: 0, y: 0, w: 1, h: 1, r: 0 }, props: {}, texts: {} }),
    validate: () => [],
    migrateOne: (n) => ({ ok: true, value: n }),
    geometry: {
      bounds: (n) => ({ x: 0, y: 0, w: n.pose.w, h: n.pose.h, r: 0 }),
      hitTest: () => true,
      ports: () => [],
    },
    accessibleName: () => "rect",
    fieldAccess: () => "writable",
  };
}
function node(id: string, patch: Partial<SceneNode> = {}): SceneNode {
  return {
    id,
    type: "test.rect",
    v: 1,
    parentId: null,
    order: id,
    pose: { x: 0, y: 0, w: 10, h: 10, r: 0 },
    props: {},
    texts: {},
    assetIds: [],
    ...patch,
  };
}
function scene(nodes: SceneNode[], edges: Scene["edges"] = []): Scene {
  return { format: "blanco", version: 1, id: "s", title: "", nodes, edges, assets: [] };
}
const lookup = (t: string) => (t === "test.rect" ? rectShape() : undefined);

describe("render-plan", () => {
  it("arch p7: item outside viewport absent, except when editing or captured", () => {
    const s = scene([
      node("visible", { pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } }),
      node("far", { pose: { x: 5000, y: 5000, w: 10, h: 10, r: 0 } }),
    ]);
    const idx = createSceneIndex(lookup);
    idx.update(s);
    const base = {
      scene: s,
      preview: null,
      camera: { zoom: 1, offsetX: 0, offsetY: 0 },
      viewport: { width: 100, height: 100 },
      index: idx,
      editing: new Set<string>(),
      captured: new Set<string>(),
      lookup,
    };
    const ids = renderPlan(base).map((i) => i.id);
    expect(ids).toContain("visible");
    expect(ids).not.toContain("far");
    expect(renderPlan({ ...base, editing: new Set(["far"]) }).map((i) => i.id)).toContain("far");
    expect(renderPlan({ ...base, captured: new Set(["far"]) }).map((i) => i.id)).toContain("far");
  });

  it("hard rule 6: preview moving node changes plan and leaves scene deep-equal", () => {
    const s = scene([node("n", { pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } })]);
    const before = structuredClone(s);
    const idx = createSceneIndex(lookup);
    idx.update(s);
    const plan = renderPlan({
      scene: s,
      preview: { nodes: [node("n", { pose: { x: 100, y: 0, w: 10, h: 10, r: 0 } })], edges: [] },
      camera: { zoom: 1, offsetX: 0, offsetY: 0 },
      viewport: { width: 200, height: 200 },
      index: idx,
      editing: new Set(),
      captured: new Set(),
      lookup,
    });
    expect(plan.some((i) => i.id === "n")).toBe(true);
    expect(s).toEqual(before);
  });

  it("detail is summary below zoom 0.4 except editing; placeholder for unknown", () => {
    const s = scene([node("n"), node("u", { type: "unknown.type" })]);
    const idx = createSceneIndex(lookup);
    idx.update(s);
    const plan = renderPlan({
      scene: s,
      preview: null,
      camera: { zoom: 0.3, offsetX: 0, offsetY: 0 },
      viewport: { width: 100, height: 100 },
      index: idx,
      editing: new Set(["n"]),
      captured: new Set(),
      lookup,
    });
    expect(plan.find((i) => i.id === "n")?.detail).toBe("full");
    expect(plan.find((i) => i.id === "u")?.detail).toBe("placeholder");
  });
});

it.each([
  [0.24, "summary"],
  [0.25, "full"],
  [0.35, "full"],
] as const)(
  "M10: shape and sticky labels share projected readability at zoom %s",
  (zoom, expected) => {
    const s = scene(
      ["core.rect", "core.diamond", "core.ellipse", "core.sticky"].map((type, i) =>
        node(String(i), { type }),
      ),
    );
    const index = createSceneIndex(rectShape);
    index.update(s);
    const plan = renderPlan({
      scene: s,
      preview: null,
      camera: { zoom, offsetX: 0, offsetY: 0 },
      viewport: { width: 390, height: 844 },
      index,
      editing: new Set(),
      captured: new Set(),
      lookup: rectShape,
    });
    expect(plan.map((item) => item.detail)).toEqual(s.nodes.map(() => expected));
    index.dispose();
  },
);
