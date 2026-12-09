import {
  applyTransform,
  connectorPath,
  distancePointToSegment,
  invertTransform,
  type Bounds,
} from "@blanco/geometry";
import {
  compareOrder,
  comparePaintOrder,
  type Id,
  type Point,
  type Scene,
  type SceneNode,
} from "@blanco/model";
import type { ShapeDefinition } from "@blanco/editor";
import { size } from "@blanco/theme";
import type { EdgeRecord, SceneIndex } from "./scene-index";

export interface HitTestInput {
  readonly scene: Scene;
  readonly index: SceneIndex;
  readonly lookup: (type: string) => ShapeDefinition | undefined;
  readonly world: Point;
  readonly toleranceCss: number;
  readonly zoom: number;
  readonly selection?: readonly Id[];
  readonly pointerType?: "mouse" | "touch" | "pen";
}

function edgeHits(record: EdgeRecord, world: Point, tolerance: number): boolean {
  const { edge, a, b } = record;
  const path = connectorPath(
    a,
    b,
    edge.type === "core.connector" && edge.props["route"] === "elbow",
  );
  return path.slice(1).some((b, i) => {
    const a = path[i];
    return a !== undefined && distancePointToSegment(world, { a, b }) <= tolerance;
  });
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
  const portTolerance =
    (input.pointerType === "touch" ? size["port.hitTouch"] : size["port.hit"]) / 2 / zoom;
  const titleTolerance =
    (input.pointerType === "touch" ? size["port.hitTouch"] : size["port.hit"]) / zoom;
  const queryTolerance = Math.max(tolWorld, portTolerance, titleTolerance);
  const rect = {
    minX: world.x - queryTolerance,
    minY: world.y - queryTolerance,
    maxX: world.x + queryTolerance,
    maxY: world.y + queryTolerance,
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
      const localTolerance =
        rec.node.type === "core.freehand"
          ? portTolerance
          : rec.node.type === "core.section" && local.y < 0
            ? titleTolerance
            : tolWorld;
      const { w, h } = rec.node.pose;
      const selectedBorder =
        rec.node.type === "core.section" &&
        input.selection?.includes(rec.node.id) &&
        local.x >= -tolWorld &&
        local.x <= w + tolWorld &&
        local.y >= -tolWorld &&
        local.y <= h + tolWorld &&
        Math.min(local.x, w - local.x, local.y, h - local.y) <= tolWorld;
      if (selectedBorder || shape.geometry.hitTest(rec.node, local, localTolerance)) {
        nodeHits.push({
          id: rec.node.id,
          depth: nodeDepth(rec.node, nodesById),
          order: rec.node.order,
        });
      }
    } else {
      const tolerance = rec.edge.type === "core.connector" ? portTolerance : tolWorld;
      if (edgeHits(rec, world, tolerance))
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
  for (const arr of childrenByParent.values()) arr.sort(comparePaintOrder);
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
