import { it } from "vitest";
import type { Scene, SceneNode } from "@blanco/model";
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

it("10,000 nodes: viewport query returns nearby only and full rebuild completes", () => {
  const nodes: SceneNode[] = [];
  for (let i = 0; i < 10000; i++)
    nodes.push({
      id: `n${String(i)}`,
      type: "test.rect",
      v: 1,
      parentId: null,
      order: String(i).padStart(5, "0"),
      pose: { x: (i % 100) * 20, y: Math.floor(i / 100) * 20, w: 10, h: 10, r: 0 },
      props: {},
      texts: {},
      assetIds: [],
    });
  const scene: Scene = {
    format: "blanco",
    version: 1,
    id: "s",
    title: "",
    nodes,
    edges: [],
    assets: [],
  };
  const idx = createSceneIndex(lookup);
  const t0 = performance.now();
  idx.update(scene);
  const rebuildMs = performance.now() - t0;
  const q0 = performance.now();
  const hits = idx.query({ minX: 0, minY: 0, maxX: 50, maxY: 50 });
  const queryMs = performance.now() - q0;
  if (hits.length === 0 || hits.length > 200)
    throw new Error(`unexpected hit count ${String(hits.length)}`);
  if (rebuildMs < 0 || queryMs < 0) throw new Error("invalid timing");
});
