import { compareOrder, type Id, type Scene, type SceneNode } from "@blanco/model";
import type { Camera, Preview } from "@blanco/editor";
import type { Transform } from "@blanco/geometry";
import type { SceneIndex } from "./scene-index";

export type DetailLevel = "full" | "summary" | "placeholder";
export interface RenderItem {
  readonly id: Id;
  readonly kind: "node" | "edge";
  readonly world: Transform;
  readonly detail: DetailLevel;
}

export interface RenderPlanInput {
  readonly scene: Scene;
  readonly preview: Preview | null;
  readonly camera: Camera;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly index: SceneIndex;
  readonly editing: ReadonlySet<Id>;
  readonly captured: ReadonlySet<Id>;
  readonly lookup: (type: string) => unknown;
}

/** Ordered draw list from spatial index and preview. Pure, no DOM/Konva. [arch p7, hard rule 6] */
export function renderPlan(input: RenderPlanInput): readonly RenderItem[] {
  const { scene, preview, camera, viewport, index, editing, captured } = input;
  // world rect for viewport + one viewport margin
  const invZ = 1 / camera.zoom;
  const left = -camera.offsetX * invZ;
  const top = -camera.offsetY * invZ;
  const w = viewport.width * invZ;
  const h = viewport.height * invZ;
  const worldRect = { minX: left - w, minY: top - h, maxX: left + 2 * w, maxY: top + 2 * h };
  const queried = new Set(index.query(worldRect).map((i) => i.id));
  for (const id of editing) queried.add(id);
  for (const id of captured) queried.add(id);

  const previewNodeIds = new Set(preview?.nodes.map((n) => n.id) ?? []);
  const previewEdgeIds = new Set(preview?.edges.map((e) => e.id) ?? []);

  const nodesById = new Map(scene.nodes.map((n) => [n.id, n]));
  const edgesById = new Map(scene.edges.map((e) => [e.id, e]));
  if (preview) {
    for (const n of preview.nodes) nodesById.set(n.id, n);
    for (const e of preview.edges) edgesById.set(e.id, e);
  }

  const previewDirtyNodes = new Set<Id>();
  for (const id of previewNodeIds) {
    previewDirtyNodes.add(id);
    const queue = [id];
    while (queue.length) {
      const cur = queue.pop();
      if (!cur) continue;
      for (const n of nodesById.values()) {
        if (n.parentId === cur && !previewDirtyNodes.has(n.id)) {
          previewDirtyNodes.add(n.id);
          queue.push(n.id);
        }
      }
    }
  }

  const worldForNode = (node: SceneNode): Transform => {
    const rec = index.get(node.id);
    if (rec?.kind === "node" && rec.node === node && !previewDirtyNodes.has(node.id))
      return rec.world;
    const poses = [];
    let cur: SceneNode | undefined = node;
    const seen = new Set<Id>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      poses.unshift(cur.pose);
      cur = cur.parentId ? nodesById.get(cur.parentId) : undefined;
    }
    let a = 1,
      b = 0,
      c = 0,
      d = 1,
      tx = 0,
      ty = 0;
    for (const p of poses) {
      const cos = Math.cos(p.r),
        sin = Math.sin(p.r),
        hw = p.w / 2,
        hh = p.h / 2;
      const cx = p.x + hw,
        cy = p.y + hh;
      const la = cos,
        lb = sin,
        lc = -sin,
        ld = cos,
        ltx = cx - cos * hw + sin * hh,
        lty = cy - sin * hw - cos * hh;
      const na = a * la + c * lb,
        nb = b * la + d * lb,
        nc = a * lc + c * ld,
        nd = b * lc + d * ld;
      const ntx = a * ltx + c * lty + tx,
        nty = b * ltx + d * lty + ty;
      a = na;
      b = nb;
      c = nc;
      d = nd;
      tx = ntx;
      ty = nty;
    }
    return [a, b, c, d, tx, ty];
  };

  const detailFor = (id: Id, type: string): DetailLevel => {
    if (!input.lookup(type)) return "placeholder";
    if (camera.zoom < 0.4 && !editing.has(id)) return "summary";
    return "full";
  };

  // Build node order: parents before children, siblings by compareOrder
  const childrenByParent = new Map<Id | null, SceneNode[]>();
  for (const n of nodesById.values()) {
    const key = n.parentId;
    const arr = childrenByParent.get(key) ?? [];
    arr.push(n);
    childrenByParent.set(key, arr);
  }
  for (const arr of childrenByParent.values()) arr.sort(compareOrder);

  const orderedNodes: SceneNode[] = [];
  const walk = (parentId: Id | null): void => {
    for (const n of childrenByParent.get(parentId) ?? []) {
      orderedNodes.push(n);
      walk(n.id);
    }
  };
  walk(null);
  // nodes whose parent is missing also included
  for (const n of nodesById.values()) if (!orderedNodes.includes(n)) orderedNodes.push(n);

  const items: RenderItem[] = [];
  for (const node of orderedNodes) {
    if (!queried.has(node.id) && !previewNodeIds.has(node.id) && !previewDirtyNodes.has(node.id))
      continue;
    items.push({
      id: node.id,
      kind: "node",
      world: worldForNode(node),
      detail: detailFor(node.id, node.type),
    });
  }

  const edges = [...edgesById.values()].sort(compareOrder);
  for (const edge of edges) {
    if (!queried.has(edge.id) && !previewEdgeIds.has(edge.id)) continue;
    items.push({
      id: edge.id,
      kind: "edge",
      world: [1, 0, 0, 1, 0, 0],
      detail: detailFor(edge.id, edge.type),
    });
  }
  return items;
}
