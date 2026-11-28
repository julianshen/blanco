import { describe, expect, it } from "vitest";
import { type Scene, type SceneNode } from "@blanco/model";
import type { ShapeDefinition } from "@blanco/editor";
import { createSceneIndex } from "./scene-index";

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
const lookup = (t: string) => (t === "test.rect" ? rectShape() : undefined);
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
function scene(nodes: SceneNode[]): Scene {
  return { format: "blanco", version: 1, id: "s", title: "", nodes, edges: [], assets: [] };
}

function seeded(n: number) {
  let x = n;
  return () => {
    x = (x * 1664525 + 1013904223) % 4294967296;
    return x / 4294967296;
  };
}

describe("scene-index invariants", () => {
  it("update with affected gives same index contents as full rebuild (200 seeded cases)", () => {
    for (let i = 0; i < 200; i++) {
      const rnd = seeded(i + 1);
      const nodes: SceneNode[] = [];
      for (let j = 0; j < 20; j++) {
        const parent = j > 0 && rnd() < 0.3 ? nodes[Math.floor(rnd() * j)] : undefined;
        nodes.push(
          node(`n${String(j)}`, {
            parentId: parent?.id ?? null,
            order: `o${String(j)}`,
            pose: {
              x: rnd() * 100,
              y: rnd() * 100,
              w: 5 + rnd() * 20,
              h: 5 + rnd() * 20,
              r: rnd() * 0.5,
            },
          }),
        );
      }
      const s1 = scene(nodes);
      const a = createSceneIndex(lookup);
      const b = createSceneIndex(lookup);
      a.update(s1);
      b.update(s1);
      const target = Math.floor(rnd() * nodes.length);
      const mutated = nodes.map((n, idx) =>
        idx === target ? { ...n, pose: { ...n.pose, x: n.pose.x + 7 } } : n,
      );
      const s2 = scene(mutated);
      const changed = mutated[target];
      if (changed) a.update(s2, [changed.id]);
      b.update(s2);
      for (const n of mutated) {
        const ra = a.get(n.id);
        const rb = b.get(n.id);
        expect(ra?.kind).toBe(rb?.kind);
        if (ra?.kind === "node" && rb?.kind === "node") {
          expect(ra.worldBounds.minX).toBeCloseTo(rb.worldBounds.minX, 6);
          expect(ra.worldBounds.minY).toBeCloseTo(rb.worldBounds.minY, 6);
          expect(ra.worldBounds.maxX).toBeCloseTo(rb.worldBounds.maxX, 6);
          expect(ra.worldBounds.maxY).toBeCloseTo(rb.worldBounds.maxY, 6);
        }
      }
    }
  });

  it("two indexes are independent; no module-level mutable state", () => {
    const a = createSceneIndex(lookup);
    const b = createSceneIndex(lookup);
    a.update(scene([node("a")]));
    b.update(scene([node("b")]));
    expect(a.get("a")).toBeDefined();
    expect(a.get("b")).toBeUndefined();
    expect(b.get("b")).toBeDefined();
  });
});
