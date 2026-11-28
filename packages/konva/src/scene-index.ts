import RBush from "rbush";
import {
  applyTransform,
  pointsBounds,
  poseCorners,
  worldTransformOf,
  type Bounds as GBounds,
  type Transform,
} from "@blanco/geometry";
import {
  type Id,
  type Point,
  type Pose,
  type Scene,
  type SceneEdge,
  type SceneNode,
} from "@blanco/model";
import type { ShapeDefinition } from "@blanco/editor";

export interface IndexedItem {
  readonly id: Id;
  readonly kind: "node" | "edge";
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface NodeRecord {
  readonly kind: "node";
  readonly node: SceneNode;
  readonly world: Transform;
  readonly worldBounds: GBounds;
}

export interface EdgeRecord {
  readonly kind: "edge";
  readonly edge: SceneEdge;
  readonly worldBounds: GBounds;
  readonly a: Point;
  readonly b: Point;
}

export type SceneRecord = NodeRecord | EdgeRecord;

export interface SceneIndex {
  update(scene: Scene, affected?: readonly Id[]): void;
  query(worldRect: GBounds): readonly IndexedItem[];
  get(id: Id): SceneRecord | undefined;
  nodeIds(): readonly Id[];
  edgeIds(): readonly Id[];
  scene(): Scene | undefined;
  dispose(): void;
}

function toBounds(pose: Pose, world: Transform): GBounds {
  const corners = poseCorners(pose).map((p) => applyTransform(world, p));
  return (
    pointsBounds(corners) ?? {
      minX: pose.x,
      minY: pose.y,
      maxX: pose.x + pose.w,
      maxY: pose.y + pose.h,
    }
  );
}

function endpointPoint(
  end: SceneEdge["a"],
  nodesById: ReadonlyMap<Id, SceneNode>,
  worldById: ReadonlyMap<Id, Transform>,
  lookup: (type: string) => ShapeDefinition | undefined,
): Point {
  if (end.kind === "point") return { x: end.x, y: end.y };
  const target = nodesById.get(end.target);
  const world = worldById.get(end.target);
  if (target && world) {
    const port = lookup(target.type)
      ?.geometry.ports(target)
      .find((p) => p.id === end.portId);
    if (port) return applyTransform(world, port.at);
  }
  return { x: end.fallback.x, y: end.fallback.y };
}

function edgeBounds(a: Point, b: Point): GBounds {
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y),
  };
}

function placeholderBounds(node: SceneNode): Pose {
  return { x: 0, y: 0, w: node.pose.w, h: node.pose.h, r: 0 };
}

/** Per-view spatial index. No module-level mutable state. [arch p4,p5,p7, hard rule 11] */
export function createSceneIndex(
  lookup: (type: string) => ShapeDefinition | undefined,
): SceneIndex {
  const tree = new RBush<IndexedItem>();
  const items = new Map<Id, IndexedItem>();
  const records = new Map<Id, SceneRecord>();
  let currentScene: Scene | undefined;
  let nodeOrder: Id[] = [];
  let edgeOrder: Id[] = [];

  const remove = (id: Id): void => {
    const item = items.get(id);
    if (item) {
      tree.remove(item);
      items.delete(id);
    }
    records.delete(id);
  };

  const insert = (id: Id, record: SceneRecord): void => {
    remove(id);
    const b = record.worldBounds;
    const item: IndexedItem = {
      id,
      kind: record.kind,
      minX: b.minX,
      minY: b.minY,
      maxX: b.maxX,
      maxY: b.maxY,
    };
    items.set(id, item);
    records.set(id, record);
    tree.insert(item);
  };

  const computeWorld = (
    node: SceneNode,
    nodesById: ReadonlyMap<Id, SceneNode>,
    worldById: Map<Id, Transform>,
    stack: Set<Id>,
  ): Transform | undefined => {
    const cached = worldById.get(node.id);
    if (cached) return cached;
    if (stack.has(node.id)) return worldTransformOf([node.pose]);
    stack.add(node.id);
    const chain: Pose[] = [];
    let cur: SceneNode | undefined = node;
    const seen = new Set<Id>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.unshift(cur.pose);
      cur = cur.parentId ? nodesById.get(cur.parentId) : undefined;
    }
    const world = worldTransformOf(chain);
    worldById.set(node.id, world);
    stack.delete(node.id);
    return world;
  };

  const computeNodeRecord = (
    node: SceneNode,
    nodesById: ReadonlyMap<Id, SceneNode>,
    worldById: Map<Id, Transform>,
    stack: Set<Id>,
  ): NodeRecord => {
    const world = computeWorld(node, nodesById, worldById, stack) ?? worldTransformOf([node.pose]);
    const shape = lookup(node.type);
    const local = shape ? shape.geometry.bounds(node) : placeholderBounds(node);
    return { kind: "node", node, world, worldBounds: toBounds(local, world) };
  };

  const rebuildAll = (scene: Scene): void => {
    tree.clear();
    items.clear();
    records.clear();
    nodeOrder = scene.nodes.map((n) => n.id);
    edgeOrder = scene.edges.map((e) => e.id);
    const nodesById = new Map(scene.nodes.map((n) => [n.id, n]));
    const worldById = new Map<Id, Transform>();
    const stack = new Set<Id>();
    for (const node of scene.nodes)
      insert(node.id, computeNodeRecord(node, nodesById, worldById, stack));
    for (const edge of scene.edges) {
      const a = endpointPoint(edge.a, nodesById, worldById, lookup);
      const b = endpointPoint(edge.b, nodesById, worldById, lookup);
      insert(edge.id, { kind: "edge", edge, worldBounds: edgeBounds(a, b), a, b });
    }
  };

  const collectDescendants = (root: Id, childrenByParent: ReadonlyMap<Id, Id[]>): Set<Id> => {
    const out = new Set<Id>();
    const queue = [root];
    while (queue.length) {
      const id = queue.pop();
      if (!id || out.has(id)) continue;
      out.add(id);
      for (const c of childrenByParent.get(id) ?? []) queue.push(c);
    }
    return out;
  };

  return {
    update(scene, affected) {
      currentScene = scene;
      if (!affected) {
        rebuildAll(scene);
        return;
      }
      const nodesById = new Map(scene.nodes.map((n) => [n.id, n]));
      const childrenByParent = new Map<Id, Id[]>();
      for (const n of scene.nodes) {
        if (n.parentId) {
          const arr = childrenByParent.get(n.parentId) ?? [];
          arr.push(n.id);
          childrenByParent.set(n.parentId, arr);
        }
      }
      const dirty = new Set<Id>();
      for (const id of affected)
        for (const d of collectDescendants(id, childrenByParent)) dirty.add(d);
      // also if affected id not in nodes (deleted) just ignore - full removal handled by diff below

      // remove deleted
      for (const id of [...records.keys()]) {
        if (!nodesById.has(id) && !scene.edges.some((e) => e.id === id)) remove(id);
      }

      nodeOrder = scene.nodes.map((n) => n.id);
      edgeOrder = scene.edges.map((e) => e.id);
      const worldById = new Map<Id, Transform>();
      // seed worldById from existing non-dirty node records
      for (const [id, rec] of records) {
        if (rec.kind === "node" && !dirty.has(id) && nodesById.has(id))
          worldById.set(id, rec.world);
      }
      const stack = new Set<Id>();
      for (const node of scene.nodes) {
        if (dirty.has(node.id) || !records.has(node.id)) {
          worldById.delete(node.id);
          insert(node.id, computeNodeRecord(node, nodesById, worldById, stack));
        } else {
          const rec = records.get(node.id);
          if (rec?.kind === "node") worldById.set(node.id, rec.world);
        }
      }
      // recompute edges affected, missing, or with endpoint target dirty/deleted/changed
      for (const edge of scene.edges) {
        const prev = records.get(edge.id);
        const endpointAffected =
          dirty.has(edge.id) ||
          prev?.kind !== "edge" ||
          (edge.a.kind === "bound" && dirty.has(edge.a.target)) ||
          (edge.b.kind === "bound" && dirty.has(edge.b.target));
        const a = endpointPoint(edge.a, nodesById, worldById, lookup);
        const b = endpointPoint(edge.b, nodesById, worldById, lookup);
        const moved =
          prev?.kind === "edge" &&
          (prev.a.x !== a.x || prev.a.y !== a.y || prev.b.x !== b.x || prev.b.y !== b.y);
        if (endpointAffected || moved) {
          insert(edge.id, { kind: "edge", edge, worldBounds: edgeBounds(a, b), a, b });
        }
      }
      // remove records for ids no longer in scene
      const live = new Set<Id>([...nodeOrder, ...edgeOrder]);
      for (const id of [...records.keys()]) if (!live.has(id)) remove(id);
    },
    query(worldRect) {
      return tree.search(worldRect);
    },
    get: (id) => records.get(id),
    nodeIds: () => nodeOrder,
    edgeIds: () => edgeOrder,
    scene: () => currentScene,
    dispose() {
      tree.clear();
      items.clear();
      records.clear();
      currentScene = undefined;
      nodeOrder = [];
      edgeOrder = [];
    },
  };
}
