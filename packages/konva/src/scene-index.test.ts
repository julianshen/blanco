import { describe, expect, it } from "vitest";
import type { Scene, SceneNode } from "@blanco/model";
import type { ShapeDefinition } from "@blanco/editor";
import { createSceneIndex } from "./scene-index";

function rectShape(type: string): ShapeDefinition {
  return {
    type,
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
      ports: (n) => [{ id: "e", at: { x: n.pose.w, y: n.pose.h / 2 }, accepts: "both" }],
    },
    accessibleName: () => type,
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

const lookup = (t: string) => (t === "test.rect" ? rectShape("test.rect") : undefined);

describe("scene-index", () => {
  it("arch p5: child of rotated translated parent has world bounds at true position", () => {
    const idx = createSceneIndex(lookup);
    const parent = node("p", { pose: { x: 100, y: 50, w: 20, h: 20, r: Math.PI / 2 } });
    const child = node("c", { parentId: "p", pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } });
    idx.update(scene([parent, child]));
    const rec = idx.get("c");
    expect(rec?.kind).toBe("node");
    if (rec?.kind !== "node") return;
    // parent center (110,60), child local (0,0)-(10,10) rotated 90deg around parent center: (0,0)->(120,50),(10,0)->(120,60),(10,10)->(110,60),(0,10)->(110,50)
    expect(rec.worldBounds.minX).toBeCloseTo(110, 5);
    expect(rec.worldBounds.minY).toBeCloseTo(50, 5);
    expect(rec.worldBounds.maxX).toBeCloseTo(120, 5);
    expect(rec.worldBounds.maxY).toBeCloseTo(60, 5);
  });

  it("hard rule 11: unknown type gets placeholder pose bounds", () => {
    const idx = createSceneIndex(lookup);
    idx.update(
      scene([node("u", { type: "unknown.type", pose: { x: 5, y: 6, w: 7, h: 8, r: 0 } })]),
    );
    const rec = idx.get("u");
    expect(rec?.kind).toBe("node");
    if (rec?.kind !== "node") return;
    expect(rec.worldBounds).toEqual({ minX: 5, minY: 6, maxX: 12, maxY: 14 });
  });

  it("affected update gives same contents as full rebuild", () => {
    const idxA = createSceneIndex(lookup);
    const idxB = createSceneIndex(lookup);
    let s = scene([
      node("a", { pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } }),
      node("b", { pose: { x: 20, y: 0, w: 10, h: 10, r: 0 } }),
    ]);
    idxA.update(s);
    idxB.update(s);
    s = { ...s, nodes: [s.nodes[0]!, node("b", { pose: { x: 30, y: 0, w: 10, h: 10, r: 0 } })] };
    idxA.update(s, ["b"]);
    idxB.update(s);
    for (const id of ["a", "b"]) {
      expect(idxA.get(id)).toEqual(idxB.get(id));
    }
  });
});

it("hard rule 5: reordering a shape's ports preserves its bound edge ID and endpoint", () => {
  const west = { id: "west", at: { x: 0, y: 3 }, accepts: "both" } as const;
  const east = { id: "east", at: { x: 10, y: 7 }, accepts: "both" } as const;
  const base = rectShape("test.rect");
  let ports: readonly [typeof west, typeof east] | readonly [typeof east, typeof west] = [
    west,
    east,
  ];
  const index = createSceneIndex(() => ({
    ...base,
    geometry: { ...base.geometry, ports: () => ports },
  }));
  const target = node("target", { pose: { x: 20, y: 30, w: 10, h: 10, r: 0 } });
  const edge: Scene["edges"][number] = {
    id: "relationship",
    type: "core.connector",
    v: 1,
    order: "h",
    a: { kind: "bound", target: target.id, portId: east.id, fallback: { x: -1, y: -1 } },
    b: { kind: "point", x: 80, y: 50 },
    props: {},
    texts: {},
  };
  const board = scene([target], [edge]);
  index.update(board);
  const before = index.get(edge.id);
  expect(before).toMatchObject({ kind: "edge", edge, a: { x: 30, y: 37 }, b: { x: 80, y: 50 } });

  ports = [east, west];
  index.update(board, [target.id]);
  expect(index.edgeIds()).toEqual([edge.id]);
  expect(index.get(edge.id)).toEqual(before);
});
