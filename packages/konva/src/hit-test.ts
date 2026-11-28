import {
  applyTransform,
  distancePointToSegment,
  invertTransform,
  type Bounds,
} from "@blanco/geometry";
import {
  compareOrder,
  type Id,
  type Point,
  type Scene,
  type SceneEdge,
  type SceneNode,
} from "@blanco/model";
import type { ShapeDefinition } from "@blanco/editor";
import type { SceneIndex } from "./scene-index";

export interface HitTestInput {
  readonly scene: Scene;
  readonly index: SceneIndex;
  readonly lookup: (type: string) => ShapeDefinition | undefined;
  readonly world: Point;
  readonly toleranceCss: number;
  readonly zoom: number;
}

function edgeHits(edge: SceneEdge, a: Point, b: Point, world: Point, tolerance: number): boolean {
  return distancePointToSegment(world, { a, b }) <= tolerance;
}

function nodeDepth(node: SceneNode, nodesById: ReadonlyMap<Id, SceneNode>): number {
  let d = 0;
  let cur: SceneNode | undefined = node;
  const seen = new Set<Id>();
  while (cur?.parentId && !seen.has(cur.id)) {
    seen.add(cur.id);
    d++;
    cur = nodesById.get(cur.parentId);
  }
  return d;
}

/** Topmost-first hit ids for ToolPointer.targets. [arch p5,p7] */
export function hitTest(input: HitTestInput): readonly Id[] {
  const { index, lookup, world, toleranceCss, zoom } = input;
  const tolWorld = toleranceCss / zoom;
  const rect = {
    minX: world.x - tolWorld,
    minY: world.y - tolWorld,
    maxX: world.x + tolWorld,
    maxY: world.y + tolWorld,
  };
  const candidates = index.query(rect);
  const scene = index.scene() ?? input.scene;
  const nodesById = new Map(scene.nodes.map((n) => [n.id, n]));

  const nodeHits: { id: Id; depth: number; order: string }[] = [];
  const edgeHitsList: { id: Id; order: string }[] = [];

  for (const item of candidates) {
    const rec = index.get(item.id);
    if (!rec) continue;
    if (rec.kind === "node") {
      const shape = lookup(rec.node.type);
      if (!shape) continue;
      if (rec.node.type === "core.group") continue;
      const inv = invertTransform(rec.world);
      if (!inv.ok) continue;
      const local = applyTransform(inv.value, world);
      if (shape.geometry.hitTest(rec.node, local, tolWorld)) {
        nodeHits.push({
          id: rec.node.id,
          depth: nodeDepth(rec.node, nodesById),
          order: rec.node.order,
        });
      }
    } else {
      if (edgeHits(rec.edge, rec.a, rec.b, world, tolWorld))
        edgeHitsList.push({ id: rec.edge.id, order: rec.edge.order });
    }
  }

  const paintOrder = new Map<Id, number>();
  const childrenByParent = new Map<Id | null, SceneNode[]>();
  for (const n of scene.nodes) {
    const k = n.parentId;
    const arr = childrenByParent.get(k) ?? [];
    arr.push(n);
    childrenByParent.set(k, arr);
  }
  for (const arr of childrenByParent.values()) arr.sort(compareOrder);
  let i = 0;
  const walk = (parentId: Id | null): void => {
    for (const n of childrenByParent.get(parentId) ?? []) {
      paintOrder.set(n.id, i++);
      walk(n.id);
    }
  };
  walk(null);
  for (const n of scene.nodes) if (!paintOrder.has(n.id)) paintOrder.set(n.id, i++);

  nodeHits.sort((a, b) => (paintOrder.get(b.id) ?? -1) - (paintOrder.get(a.id) ?? -1));
  edgeHitsList.sort(
    (a, b) => -compareOrder({ order: a.order, id: a.id }, { order: b.order, id: b.id }),
  );

  // edges drawn after nodes in plan => edges on top
  return [...edgeHitsList.map((e) => e.id), ...nodeHits.map((n) => n.id)];
}

/** Nodes whose world bounds lie fully inside rect. [draft] */
export function marqueeHits(index: SceneIndex, rect: Bounds): readonly Id[] {
  const candidates = index.query(rect);
  const ids: Id[] = [];
  for (const c of candidates) {
    if (c.kind !== "node") continue;
    const rec = index.get(c.id);
    if (rec?.kind !== "node") continue;
    const b = rec.worldBounds;
    if (b.minX >= rect.minX && b.minY >= rect.minY && b.maxX <= rect.maxX && b.maxY <= rect.maxY) {
      ids.push(c.id);
    }
  }
  return ids;
}
