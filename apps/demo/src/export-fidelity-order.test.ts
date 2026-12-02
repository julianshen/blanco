import { describe, expect, it } from "vitest";
import type { ShapeDefinition } from "@blanco/editor";
import { exportSvg } from "@blanco/export";
import { buildRenderModel, createSceneIndex, hitTest } from "@blanco/konva";
import type { Scene, SceneNode } from "@blanco/model";

function makeShape(type: string, isSection = false): ShapeDefinition {
  return {
    type,
    v: 1,
    defaults: () => ({ pose: { x: 0, y: 0, w: 160, h: 160, r: 0 }, props: {}, texts: {} }),
    validate: () => [],
    migrateOne: (n) => ({ ok: true, value: n }),
    geometry: {
      bounds: (n) => ({ x: 0, y: 0, w: n.pose.w, h: n.pose.h, r: 0 }),
      hitTest: (_n, local, tol) =>
        isSection
          ? local.x >= -tol && local.x <= 400 + tol && local.y >= -tol && local.y <= 48 + tol
          : local.x >= -tol && local.x <= 160 + tol && local.y >= -tol && local.y <= 160 + tol,
      ports: () => [],
    },
    accessibleName: () => type,
    ...(isSection
      ? {}
      : {
          exportSvg: (n) =>
            `<g><rect width="${String(n.pose.w)}" height="${String(n.pose.h)}" /></g>`,
        }),
    fieldAccess: () => "writable",
  };
}

const shapes: Record<string, ShapeDefinition> = {
  "core.sticky": makeShape("core.sticky"),
  "core.section": makeShape("core.section", true),
};
const shapeLookup = (type: string) => shapes[type];

describe("TASK-128: canvas paint order, hit-test order, and SVG export order agree", () => {
  it("orders a section created after a loose sticky behind the sticky in render-plan, exportSvg, and hitTest", () => {
    const sticky: SceneNode = {
      id: "sticky-early",
      type: "core.sticky",
      v: 1,
      parentId: null,
      order: "a",
      pose: { x: 20, y: 12, w: 160, h: 160, r: 0 },
      props: {},
      texts: { body: "On top" },
      assetIds: [],
    };
    const section: SceneNode = {
      id: "section-late",
      type: "core.section",
      v: 1,
      parentId: null,
      order: "z",
      pose: { x: 0, y: 0, w: 400, h: 300, r: 0 },
      props: {},
      texts: { title: "Later section" },
      assetIds: [],
    };
    const scene: Scene = {
      format: "blanco",
      version: 1,
      id: "order-board",
      title: "Order",
      nodes: [sticky, section],
      edges: [],
      assets: [],
    };

    const plan = buildRenderModel({ scene, preview: null });
    expect(plan.orderedNodes.map((n) => n.id)).toEqual(["section-late", "sticky-early"]);

    const exported = exportSvg({
      scene,
      shape: shapeLookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    const idsInSvg = [...exported.value.svg.matchAll(/data-id="([^"]+)"/g)].map((m) => m[1]);
    expect(idsInSvg).toEqual(plan.orderedNodes.map((n) => n.id));

    const index = createSceneIndex(shapeLookup);
    index.update(scene);
    // Point inside both the section's title strip (y <= 48) and the sticky (x=40, y=24)
    const hits = hitTest({
      scene,
      index,
      lookup: shapeLookup,
      world: { x: 40, y: 24 },
      toleranceCss: 4,
      zoom: 1,
    });
    expect(hits).toEqual(["sticky-early", "section-late"]);
  });
});
