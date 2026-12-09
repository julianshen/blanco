import { describe, expect, it } from "vitest";
import type { Preview, ShapePainter } from "@blanco/editor";
import type { ShapeDefinition } from "@blanco/editor";
import type { Pose, Scene, SceneNode } from "@blanco/model";
import { createRenderCache } from "./render-cache";
import type { RenderCache } from "./render-cache";
import { hitTest } from "./hit-test";
import type { RenderModel, RenderView } from "./render-plan";

function shape(
  type: string,
  bounds: (node: SceneNode) => { readonly w: number; readonly h: number } = (node) => ({
    w: node.pose.w,
    h: node.pose.h,
  }),
): ShapeDefinition {
  return {
    type,
    v: 1,
    defaults: () => ({ pose: { x: 0, y: 0, w: 1, h: 1, r: 0 }, props: {}, texts: {} }),
    validate: () => [],
    migrateOne: (n) => ({ ok: true, value: n }),
    geometry: {
      bounds: (node) => ({ x: 0, y: 0, ...bounds(node), r: 0 }),
      hitTest: (node, local, tolerance) =>
        local.x >= -tolerance &&
        local.x <= node.pose.w + tolerance &&
        local.y >= -tolerance &&
        local.y <= node.pose.h + tolerance,
      ports: () => [],
    },
    accessibleName: (node) => node.id,
    fieldAccess: () => "writable",
  };
}

function node(id: string, patch: Partial<SceneNode> = {}): SceneNode {
  return {
    id,
    type: "test.box",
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

function scene(nodes: readonly SceneNode[]): Scene {
  return { format: "blanco", version: 1, id: "s", title: "", nodes, edges: [], assets: [] };
}

function camera(): { zoom: number; offsetX: number; offsetY: number } {
  return { zoom: 1, offsetX: 0, offsetY: 0 };
}

function view(
  lookup: (type: string) => ShapeDefinition | undefined,
  overrides: Partial<RenderView> = {},
): RenderView {
  return {
    camera: camera(),
    viewport: { width: 1000, height: 1000 },
    editing: new Set(),
    captured: new Set(),
    lookup,
    ...overrides,
  };
}

function boundsOf(
  record:
    | { readonly worldBounds: { minX: number; minY: number; maxX: number; maxY: number } }
    | undefined,
): { readonly w: number; readonly h: number } {
  if (!record) throw new Error("missing record");
  return {
    w: record.worldBounds.maxX - record.worldBounds.minX,
    h: record.worldBounds.maxY - record.worldBounds.minY,
  };
}

describe("TASK-41 render cache", () => {
  it("TASK-41: camera-only frames reuse the index, order and plan", () => {
    const shapes = new Map<string, ShapeDefinition>([["test.box", shape("test.box")]]);
    const lookup = (type: string): ShapeDefinition | undefined => shapes.get(type);
    const cache = createRenderCache({ lookup, painter: () => undefined });
    const s = scene([node("a"), node("b", { pose: { x: 40, y: 0, w: 10, h: 10, r: 0 } })]);
    try {
      cache.prepare(s, 1, null);
      expect(cache.builds()).toBe(1);
      const first = cache.plan(view(lookup));
      const panned = cache.plan(view(lookup, { camera: { zoom: 1, offsetX: 10_000, offsetY: 0 } }));
      expect(cache.builds()).toBe(1);
      expect(cache.prepare(s, 1, null).orderedNodes.map((n) => n.id)).toEqual(["a", "b"]);
      expect(cache.builds()).toBe(1);
      expect(panned).not.toEqual(first);
    } finally {
      cache.dispose();
    }
  });

  it("TASK-41: a new scene snapshot or revision rebuilds", () => {
    const box = shape("test.box");
    const lookup = (type: string): ShapeDefinition | undefined =>
      type === "test.box" ? box : undefined;
    const cache = createRenderCache({ lookup, painter: () => undefined });
    const s = scene([node("a")]);
    try {
      cache.prepare(s, 1, null);
      expect(cache.builds()).toBe(1);
      cache.prepare({ ...s }, 1, null);
      expect(cache.builds()).toBe(2);
      cache.prepare(s, 2, null);
      expect(cache.builds()).toBe(3);
    } finally {
      cache.dispose();
    }
  });

  it("TASK-41: the revision guard rebuilds with the same scene reference", () => {
    const box = shape("test.box");
    const lookup = (type: string): ShapeDefinition | undefined =>
      type === "test.box" ? box : undefined;
    const cache = createRenderCache({ lookup, painter: () => undefined });
    const s = scene([node("a")]);
    try {
      cache.prepare(s, 1, null);
      expect(cache.builds()).toBe(1);
      expect(cache.prepare(s, 2, null).scene).toBe(s);
      expect(cache.builds()).toBe(2);
      expect(cache.prepare(s, 2, null).scene).toBe(s);
      expect(cache.builds()).toBe(2);
    } finally {
      cache.dispose();
    }
  });

  it("TASK-41: edited text that changes a shape's bounds rebuilds the index", () => {
    const textShape = shape("test.text", (n) => ({
      w: n.pose.w,
      h: Math.max(1, n.texts["body"]?.length ?? 0),
    }));
    const lookup = (type: string): ShapeDefinition | undefined =>
      type === "test.text" ? textShape : undefined;
    const cache = createRenderCache({ lookup, painter: () => undefined });
    const short = scene([
      node("t", { type: "test.text", texts: { body: "a" }, pose: { ...node("t").pose } }),
    ]);
    const long = scene([
      node("t", { type: "test.text", texts: { body: "aaaa" }, pose: { ...node("t").pose } }),
    ]);
    try {
      cache.prepare(short, 1, null);
      expect(boundsOf(cache.index.get("t"))).toEqual({ w: 10, h: 1 });
      cache.prepare(long, 2, null);
      expect(cache.builds()).toBe(2);
      expect(boundsOf(cache.index.get("t"))).toEqual({ w: 10, h: 4 });
    } finally {
      cache.dispose();
    }
  });

  it("TASK-41: preview start and end rebuild the index and restore the scene", () => {
    const box = shape("test.box");
    const lookup = (type: string): ShapeDefinition | undefined =>
      type === "test.box" ? box : undefined;
    const cache = createRenderCache({ lookup, painter: () => undefined });
    const pose = (x: number, y: number): Pose => ({ x, y, w: 20, h: 20, r: 0 });
    const s = scene([
      node("p", { pose: pose(0, 0) }),
      node("c", { parentId: "p", pose: pose(5, 5) }),
    ]);
    const preview: Preview = { nodes: [node("p", { pose: pose(100, 0) })], edges: [] };
    try {
      cache.prepare(s, 1, null);
      expect(cache.builds()).toBe(1);
      expect(cache.index.get("c")?.worldBounds).toMatchObject({ minX: 5, minY: 5 });

      const during = cache.prepare(s, 1, preview);
      expect(cache.builds()).toBe(2);
      expect(during.orderedNodes.map((n) => n.id)).toEqual(["p", "c"]);
      expect([...during.previewDirtyNodes]).toEqual(["p", "c"]);
      expect([...during.previewEdgeIds]).toEqual([]);
      expect(cache.index.get("c")?.worldBounds).toMatchObject({ minX: 105, minY: 5 });
      expect(during.worldById.get("c")?.[4]).toBe(105);

      const after = cache.prepare(s, 1, null);
      expect(cache.builds()).toBe(3);
      expect(after.orderedNodes.map((n) => n.id)).toEqual(["p", "c"]);
      expect(cache.index.get("c")?.worldBounds).toMatchObject({ minX: 5, minY: 5 });
    } finally {
      cache.dispose();
    }
  });

  it("TASK-41: shape and painter registration and cleanup rebuild", () => {
    const shapes = new Map<string, ShapeDefinition>();
    const painters = new Map<string, ShapePainter>();
    const lookup = (type: string): ShapeDefinition | undefined => shapes.get(type);
    const painter = (type: string): ShapePainter | undefined => painters.get(type);
    const cache = createRenderCache({ lookup, painter });
    const s = scene([node("n", { pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } })]);
    try {
      cache.prepare(s, 1, null);
      expect(cache.builds()).toBe(1);
      expect(boundsOf(cache.index.get("n"))).toEqual({ w: 10, h: 10 });

      shapes.set(
        "test.box",
        shape("test.box", () => ({ w: 20, h: 10 })),
      );
      cache.prepare(s, 1, null);
      expect(cache.builds()).toBe(2);
      expect(boundsOf(cache.index.get("n"))).toEqual({ w: 20, h: 10 });

      shapes.set(
        "test.box",
        shape("test.box", () => ({ w: 30, h: 10 })),
      );
      cache.prepare(s, 1, null);
      expect(cache.builds()).toBe(3);
      expect(boundsOf(cache.index.get("n"))).toEqual({ w: 30, h: 10 });

      painters.set("test.box", () => []);
      cache.prepare(s, 1, null);
      expect(cache.builds()).toBe(4);

      painters.delete("test.box");
      cache.prepare(s, 1, null);
      expect(cache.builds()).toBe(5);

      shapes.delete("test.box");
      cache.prepare(s, 1, null);
      expect(cache.builds()).toBe(6);
      expect(boundsOf(cache.index.get("n"))).toEqual({ w: 10, h: 10 });
    } finally {
      cache.dispose();
    }
  });

  it("TASK-41: reparent and preview match a fresh cache for order and hit results", () => {
    const box = shape("test.box");
    const lookup = (type: string): ShapeDefinition | undefined =>
      type === "test.box" ? box : undefined;
    const right = { x: 1000, y: 0, w: 20, h: 20, r: 0 } as const;
    const base = scene([
      node("p1", { pose: { x: 0, y: 0, w: 20, h: 20, r: 0 } }),
      node("p2", { pose: right }),
      node("c", { parentId: "p1", pose: { x: 5, y: 5, w: 10, h: 10, r: 0 } }),
    ]);
    const reparented = scene([
      base.nodes[0] ?? node("p1"),
      base.nodes[1] ?? node("p2"),
      node("c", { parentId: "p2", pose: { x: 5, y: 5, w: 10, h: 10, r: 0 } }),
    ]);
    const previewed: Preview = {
      nodes: [node("p1", { pose: right })],
      edges: [],
    };
    const cache = createRenderCache({ lookup, painter: () => undefined });
    const fresh = createRenderCache({ lookup, painter: () => undefined });
    const v = view(lookup, { viewport: { width: 100, height: 100 } });
    try {
      cache.prepare(base, 1, null);
      expect(cache.plan(v).map((i) => i.id)).toContain("c");

      const reparentModel = cache.prepare(reparented, 2, null);
      const freshReparent = fresh.prepare(reparented, 2, null);
      expect(cache.plan(v).map((i) => i.id)).toEqual(fresh.plan(v).map((i) => i.id));
      expect(hits(reparentModel, cache, lookup, { x: 7, y: 7 })).toEqual(
        hits(freshReparent, fresh, lookup, { x: 7, y: 7 }),
      );

      const previewModel = cache.prepare(base, 3, previewed);
      const freshPreview = fresh.prepare(base, 3, previewed);
      expect(cache.plan(v).map((i) => i.id)).toEqual(fresh.plan(v).map((i) => i.id));
      expect(hits(previewModel, cache, lookup, { x: 7, y: 7 })).toEqual(
        hits(freshPreview, fresh, lookup, { x: 7, y: 7 }),
      );
    } finally {
      cache.dispose();
      fresh.dispose();
    }
  });

  it("TASK-41: two caches stay independent and dispose safely", () => {
    const box = shape("test.box");
    const lookup = (type: string): ShapeDefinition | undefined =>
      type === "test.box" ? box : undefined;
    const a = createRenderCache({ lookup, painter: () => undefined });
    const b = createRenderCache({ lookup, painter: () => undefined });
    const sa = scene([node("a")]);
    const sb = scene([node("b")]);
    a.prepare(sa, 1, null);
    b.prepare(sb, 1, null);
    expect(a.index.get("a")).toBeDefined();
    expect(a.index.get("b")).toBeUndefined();
    expect(b.index.get("b")).toBeDefined();
    expect(a.builds()).toBe(1);
    expect(b.builds()).toBe(1);
    a.dispose();
    a.dispose();
    expect(b.prepare(sb, 1, null).scene.id).toBe("s");
    expect(b.builds()).toBe(1);
    b.dispose();
  });

  it("TASK-140 R2 (2): preview-only child composes rotated and translated parent world transform", () => {
    const box = shape("test.box");
    const cache = createRenderCache({
      lookup: (type) => (type === "test.box" ? box : undefined),
      painter: () => undefined,
    });
    const s = scene([node("p", { pose: { x: 100, y: 200, w: 300, h: 200, r: Math.PI / 2 } })]);
    const preview: Preview = {
      nodes: [
        node("ghost", {
          parentId: "p",
          pose: { x: 20, y: 10, w: 40, h: 40, r: 0 },
        }),
      ],
      edges: [],
    };
    try {
      const model = cache.prepare(s, 1, preview);
      const world = model.worldById.get("ghost");
      expect(world).toBeDefined();
      expect(world![4]).toBeCloseTo(340, 4);
      expect(world![5]).toBeCloseTo(170, 4);
    } finally {
      cache.dispose();
    }
  });
});

function hits(
  model: RenderModel,
  cache: RenderCache,
  lookup: (type: string) => ShapeDefinition | undefined,
  world: { readonly x: number; readonly y: number },
): readonly string[] {
  return hitTest({
    scene: model.scene,
    index: cache.index,
    lookup,
    world,
    toleranceCss: 0,
    zoom: 1,
  });
}
