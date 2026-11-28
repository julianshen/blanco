import { describe, expect, it } from "vitest";
import type { Scene, SceneNode } from "@blanco/model";
import type { ShapeDefinition } from "@blanco/editor";
import { createSceneIndex } from "./scene-index";
import { renderPlan } from "./render-plan";
import { hitTest } from "./hit-test";

function rectShape(type = "test.rect", hit = true): ShapeDefinition {
  return {
    type,
    v: 1,
    defaults: () => ({ pose: { x: 0, y: 0, w: 1, h: 1, r: 0 }, props: {}, texts: {} }),
    validate: () => [],
    migrateOne: (n) => ({ ok: true, value: n }),
    geometry: {
      bounds: (n) => ({ x: 0, y: 0, w: n.pose.w, h: n.pose.h, r: 0 }),
      hitTest: (n, local, tol) =>
        hit &&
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
const lookup = (t: string) =>
  t === "test.rect"
    ? rectShape("test.rect")
    : t === "core.group"
      ? rectShape("core.group", true)
      : undefined;

describe("TASK-12 review ruling fixes", () => {
  it("K12-01: incremental update after bound target deletion equals full rebuild", () => {
    const s1 = scene(
      [node("n1", { pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } })],
      [
        {
          id: "e1",
          type: "core.connector",
          v: 1,
          order: "e",
          props: {},
          texts: {},
          a: { kind: "bound", target: "n1", portId: "e", fallback: { x: 100, y: 100 } },
          b: { kind: "point", x: 50, y: 50 },
        },
      ],
    );
    const s2 = scene(
      [],
      [
        {
          ...s1.edges[0]!,
        },
      ],
    );
    const affected = createSceneIndex(lookup);
    const full = createSceneIndex(lookup);
    affected.update(s1);
    full.update(s1);
    affected.update(s2, ["n1"]);
    full.update(s2);
    expect(affected.get("e1")).toEqual(full.get("e1"));
  });

  it("K12-02: children of preview-moved parent are drawn at moved position", () => {
    const s = scene([
      node("p", { pose: { x: 0, y: 0, w: 20, h: 20, r: 0 } }),
      node("c", { parentId: "p", pose: { x: 5, y: 5, w: 10, h: 10, r: 0 } }),
    ]);
    const index = createSceneIndex(lookup);
    index.update(s);
    const plan = renderPlan({
      scene: s,
      preview: { nodes: [node("p", { pose: { x: 100, y: 0, w: 20, h: 20, r: 0 } })], edges: [] },
      camera: { zoom: 1, offsetX: 0, offsetY: 0 },
      viewport: { width: 300, height: 100 },
      index,
      editing: new Set(),
      captured: new Set(),
      lookup,
    });
    const child = plan.find((i) => i.id === "c");
    expect(child?.world[4]).toBe(105);
  });

  it("K12-03: group test shape with true hitTest is skipped; edge and locked node hit", () => {
    const s = scene(
      [
        node("g", { type: "core.group", pose: { x: 0, y: 0, w: 20, h: 20, r: 0 } }),
        node("c", { parentId: "g", pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } }),
        node("locked", { pose: { x: 100, y: 0, w: 10, h: 10, r: 0 }, locked: true }),
      ],
      [
        {
          id: "e1",
          type: "core.connector",
          v: 1,
          order: "z",
          props: {},
          texts: {},
          a: { kind: "point", x: 200, y: 0 },
          b: { kind: "point", x: 210, y: 0 },
        },
      ],
    );
    const index = createSceneIndex(lookup);
    index.update(s);
    const groupHits = hitTest({
      scene: s,
      index,
      lookup,
      world: { x: 5, y: 5 },
      toleranceCss: 0,
      zoom: 1,
    });
    expect(groupHits).toContain("c");
    expect(groupHits).not.toContain("g");

    const lockedHits = hitTest({
      scene: s,
      index,
      lookup,
      world: { x: 105, y: 5 },
      toleranceCss: 0,
      zoom: 1,
    });
    expect(lockedHits).toContain("locked");

    const edgeHits = hitTest({
      scene: s,
      index,
      lookup,
      world: { x: 205, y: 1 },
      toleranceCss: 2,
      zoom: 1,
    });
    expect(edgeHits[0]).toBe("e1");
  });
});
