import { describe, expect, it } from "vitest";
import type { Scene, SceneNode } from "@blanco/model";
import { collectRuleSet, type ShapeDefinition } from "@blanco/editor";
import { createSceneIndex } from "./scene-index";
import { hitTest, marqueeHits } from "./hit-test";

function rectShape(): ShapeDefinition {
  return {
    type: "test.rect",
    v: 1,
    defaults: () => ({ pose: { x: 0, y: 0, w: 1, h: 1, r: 0 }, props: {}, texts: {} }),
    validate: () => [],
    migrateOne: (n) => ({ ok: true, value: n }),
    geometry: {
      bounds: (n) => ({ x: 0, y: 0, w: n.pose.w, h: n.pose.h, r: 0 }),
      hitTest: (n, local, tol) =>
        local.x >= -tol &&
        local.x <= n.pose.w + tol &&
        local.y >= -tol &&
        local.y <= n.pose.h + tol,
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
const lookup = (t: string) =>
  t === "test.rect"
    ? rectShape()
    : t === "core.group"
      ? {
          ...rectShape(),
          type: "core.group",
          geometry: { ...rectShape().geometry, hitTest: () => false },
        }
      : undefined;

describe("hit-test", () => {
  it("arch p5: child of rotated translated parent is hit at true world position and not unrotated", () => {
    const idx = createSceneIndex(lookup);
    const s = scene([
      node("p", { pose: { x: 100, y: 50, w: 20, h: 20, r: Math.PI / 2 } }),
      node("c", { parentId: "p", pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } }),
    ]);
    idx.update(s);
    const hit = hitTest({
      scene: s,
      index: idx,
      lookup,
      world: { x: 115, y: 55 },
      toleranceCss: 0,
      zoom: 1,
    });
    expect(hit).toContain("c");
    const miss = hitTest({
      scene: s,
      index: idx,
      lookup,
      world: { x: 105, y: 55 },
      toleranceCss: 0,
      zoom: 1,
    });
    expect(miss).not.toContain("c");
  });

  it("arch p5: point 3 CSS px outside shape hit with tolerance 4 at zoom 0.5 and 4", () => {
    const idx = createSceneIndex(lookup);
    const s = scene([node("n", { pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } })]);
    idx.update(s);
    // 3 CSS px outside right edge at x=10 => world offset 3/zoom. at zoom 0.5, 3css = 6 world; at zoom 4, 3css=0.75 world. tolerance 4css => 8 world @0.5, 1 world @4
    for (const zoom of [0.5, 4]) {
      const worldX = 10 + 3 / zoom;
      const hits = hitTest({
        scene: s,
        index: idx,
        lookup,
        world: { x: worldX, y: 5 },
        toleranceCss: 4,
        zoom,
      });
      expect(hits).toContain("n");
    }
  });

  it("topmost first: later sibling first; child above parent", () => {
    const idx = createSceneIndex(lookup);
    const s = scene([
      node("p", { id: "p", order: "a", pose: { x: 0, y: 0, w: 20, h: 20, r: 0 } }),
      node("c", { id: "c", parentId: "p", order: "b", pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } }),
      node("s2", { id: "s2", order: "c", pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } }),
    ]);
    idx.update(s);
    const hits = hitTest({
      scene: s,
      index: idx,
      lookup,
      world: { x: 5, y: 5 },
      toleranceCss: 0,
      zoom: 1,
    });
    expect(hits.indexOf("c")).toBeLessThan(hits.indexOf("p"));
    expect(hits.indexOf("s2")).toBeLessThan(hits.indexOf("c"));
  });

  it("core.group never hits; children do", () => {
    const idx = createSceneIndex(lookup);
    const s = scene([
      node("g", { type: "core.group", pose: { x: 0, y: 0, w: 20, h: 20, r: 0 } }),
      node("c", { parentId: "g", pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } }),
    ]);
    idx.update(s);
    const hits = hitTest({
      scene: s,
      index: idx,
      lookup,
      world: { x: 5, y: 5 },
      toleranceCss: 0,
      zoom: 1,
    });
    expect(hits).toContain("c");
    expect(hits).not.toContain("g");
  });

  it("marqueeHits returns nodes fully inside rect", () => {
    const idx = createSceneIndex(lookup);
    const s = scene([
      node("in", { pose: { x: 5, y: 5, w: 10, h: 10, r: 0 } }),
      node("out", { pose: { x: 50, y: 50, w: 10, h: 10, r: 0 } }),
    ]);
    idx.update(s);
    expect(marqueeHits(idx, { minX: 0, minY: 0, maxX: 20, maxY: 20 })).toEqual(["in"]);
  });
});

describe("R-29 canvas hit bands", () => {
  const rules = collectRuleSet([]);
  if (!rules.ok) throw new Error(rules.problem.message);
  const shape = (type: string) => rules.value.shape(type);
  const board = scene(
    [
      node("frame", { type: "core.section", pose: { x: 0, y: 0, w: 150, h: 180, r: 0 } }),
      node("pen", {
        type: "core.freehand",
        pose: { x: 200, y: 100, w: 100, h: 2, r: 0 },
        props: { points: [0, 0, 100, 0], width: 2 },
      }),
    ],
    [
      {
        id: "edge",
        type: "core.connector",
        v: 1,
        order: "h",
        a: { kind: "point", x: 400, y: 100 },
        b: { kind: "point", x: 500, y: 100 },
        props: {},
        texts: {},
      },
    ],
  );
  const index = createSceneIndex(shape);
  index.update(board);
  for (const [pointerType, toleranceCss, range] of [
    ["mouse", 4, 12],
    ["touch", 12, 22],
  ] as const) {
    function targets(
      x: number,
      y: number,
      zoom = 1,
      selection: readonly string[] = [],
    ): readonly string[] {
      return hitTest({
        scene: board,
        index,
        lookup: shape,
        world: { x, y },
        pointerType,
        selection,
        toleranceCss,
        zoom,
      });
    }
    it(`keeps the ${pointerType} frame interior and outside title bands distinct`, () => {
      expect(targets(70, 10)).not.toContain("frame");
      expect(targets(0, 80)).not.toContain("frame");
      expect(targets(0, 80, 1, ["frame"])).toContain("frame");
      expect(targets(70, 33 + toleranceCss)).not.toContain("frame");
      expect(targets(70, -2 * range)).toContain("frame");
      expect(targets(70, -2 * range - 1)).not.toContain("frame");
    });
    it(`hits the connector within the ${pointerType} port radius`, () => {
      for (const zoom of [1, 2]) {
        expect(targets(450, 100 + range / zoom, zoom)).toContain("edge");
        expect(targets(450, 100 + (range + 1) / zoom, zoom)).not.toContain("edge");
      }
    });
    it(`hits the Pen stroke within the ${pointerType} port radius plus half its width`, () => {
      for (const zoom of [1, 2]) {
        expect(targets(250, 101 + range / zoom, zoom)).toContain("pen");
        expect(targets(250, 101 + (range + 1) / zoom, zoom)).not.toContain("pen");
      }
    });
  }
});
