import {
  compareOrder,
  comparePaintOrder,
  type Id,
  type Scene,
  type SceneEdge,
  type SceneNode,
} from "@blanco/model";
import type { Camera, Preview } from "@blanco/editor";
import {
  composeTransforms,
  isOutlineShape,
  poseToTransform,
  type Transform,
} from "@blanco/geometry";
import { type as typography } from "@blanco/theme";
import type { SceneIndex } from "./scene-index";

export type DetailLevel = "full" | "summary" | "placeholder";
export interface RenderItem {
  readonly id: Id;
  readonly kind: "node" | "edge";
  readonly world: Transform;
  readonly detail: DetailLevel;
}

/** Camera and view-dependent inputs for one plan. [arch p7] */
export interface RenderView {
  readonly camera: Camera;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly editing: ReadonlySet<Id>;
  readonly captured: ReadonlySet<Id>;
  readonly lookup: (type: string) => unknown;
}

/** Scene-derived values that do not depend on the camera. [TASK-41] */
export interface RenderModel {
  readonly scene: Scene;
  readonly preview: Preview | null;
  readonly nodesById: ReadonlyMap<Id, SceneNode>;
  readonly edgesById: ReadonlyMap<Id, SceneEdge>;
  readonly orderedNodes: readonly SceneNode[];
  readonly orderedEdges: readonly SceneEdge[];
  readonly worldById: ReadonlyMap<Id, Transform>;
  readonly nodeRank: ReadonlyMap<Id, number>;
  readonly edgeRank: ReadonlyMap<Id, number>;
  readonly previewNodeIds: ReadonlySet<Id>;
  readonly previewEdgeIds: ReadonlySet<Id>;
  readonly previewDirtyNodes: ReadonlySet<Id>;
  readonly types: readonly string[];
}

export interface RenderPlanInput extends RenderView {
  readonly scene: Scene;
  readonly preview: Preview | null;
  readonly index: SceneIndex;
}

/** Merge preview overrides without mutating the snapshot. [arch p7] */
export function mergePreview(scene: Scene, preview: Preview | null): Scene {
  if (!preview) return scene;
  const nodes = new Map(scene.nodes.map((n) => [n.id, n])),
    edges = new Map(scene.edges.map((e) => [e.id, e]));
  for (const n of preview.nodes) nodes.set(n.id, n);
  for (const e of preview.edges) edges.set(e.id, e);
  return { ...scene, nodes: [...nodes.values()], edges: [...edges.values()] };
}

function buildWorldById(nodesById: ReadonlyMap<Id, SceneNode>): Map<Id, Transform> {
  const worlds = new Map<Id, Transform>();
  for (const start of nodesById.values()) {
    if (worlds.has(start.id)) continue;
    const chain: SceneNode[] = [];
    const seen = new Set<Id>();
    let current: SceneNode | undefined = start;
    while (current && !worlds.has(current.id) && !seen.has(current.id)) {
      seen.add(current.id);
      chain.unshift(current);
      current = current.parentId === null ? undefined : nodesById.get(current.parentId);
    }
    let parent = current === undefined ? undefined : worlds.get(current.id);
    for (const node of chain) {
      const world = parent
        ? composeTransforms(parent, poseToTransform(node.pose))
        : poseToTransform(node.pose);
      worlds.set(node.id, world);
      parent = world;
    }
  }
  return worlds;
}

/** Build the scene-derived half of a plan. Pure; the camera is not an input. [TASK-41] */
export function buildRenderModel(input: {
  readonly scene: Scene;
  readonly preview: Preview | null;
}): RenderModel {
  const scene = mergePreview(input.scene, input.preview);
  const nodesById = new Map(scene.nodes.map((n) => [n.id, n]));
  const edgesById = new Map(scene.edges.map((e) => [e.id, e]));
  const previewNodeIds = new Set(input.preview?.nodes.map((n) => n.id) ?? []);
  const previewEdgeIds = new Set(input.preview?.edges.map((e) => e.id) ?? []);

  const childrenById = new Map<Id, Id[]>();
  for (const node of nodesById.values()) {
    if (node.parentId === null) continue;
    const children = childrenById.get(node.parentId) ?? [];
    children.push(node.id);
    childrenById.set(node.parentId, children);
  }

  const previewDirtyNodes = new Set<Id>();
  const queue: Id[] = [...previewNodeIds];
  for (const id of queue) {
    if (previewDirtyNodes.has(id)) continue;
    previewDirtyNodes.add(id);
    for (const child of childrenById.get(id) ?? []) queue.push(child);
  }

  const childrenByParent = new Map<Id | null, SceneNode[]>();
  for (const node of nodesById.values()) {
    const siblings = childrenByParent.get(node.parentId) ?? [];
    siblings.push(node);
    childrenByParent.set(node.parentId, siblings);
  }
  for (const siblings of childrenByParent.values()) siblings.sort(comparePaintOrder);

  const orderedNodes: SceneNode[] = [];
  const walk = (parentId: Id | null): void => {
    for (const node of childrenByParent.get(parentId) ?? []) {
      orderedNodes.push(node);
      walk(node.id);
    }
  };
  walk(null);
  const orderedIds = new Set(orderedNodes.map((node) => node.id));
  for (const node of nodesById.values()) if (!orderedIds.has(node.id)) orderedNodes.push(node);

  const orderedEdges = [...edgesById.values()].sort(compareOrder);
  const worldById = buildWorldById(nodesById);
  const nodeRank = new Map(orderedNodes.map((node, index) => [node.id, index]));
  const edgeRank = new Map(orderedEdges.map((edge, index) => [edge.id, index]));
  const types = [
    ...new Set([
      ...[...nodesById.values()].map((node) => node.type),
      ...[...edgesById.values()].map((edge) => edge.type),
    ]),
  ];
  return {
    scene,
    preview: input.preview,
    nodesById,
    edgesById,
    orderedNodes,
    orderedEdges,
    worldById,
    nodeRank,
    edgeRank,
    previewNodeIds,
    previewEdgeIds,
    previewDirtyNodes,
    types,
  };
}

function detailFor(
  lookup: RenderView["lookup"],
  camera: Camera,
  editing: ReadonlySet<Id>,
  id: Id,
  type: string,
): DetailLevel {
  if (!lookup(type)) return "placeholder";
  // Canvas text switches detail at the same projected font size across core shapes.
  const glyphSize =
    type === "core.text"
      ? typography.body.size
      : type === "core.sticky"
        ? typography.note.size
        : isOutlineShape(type) ||
            type === "core.rect" ||
            type === "core.ellipse" ||
            type === "core.diamond"
          ? typography["canvas.m"].size
          : undefined;
  const summarize = glyphSize === undefined ? camera.zoom < 0.4 : camera.zoom * glyphSize < 4;
  if (summarize && !editing.has(id)) return "summary";
  return "full";
}

/** Plan from cached scene work. Only the viewport query and detail depend on the camera. [TASK-41] */
export function renderPlanFromModel(
  model: RenderModel,
  index: SceneIndex,
  view: RenderView,
): readonly RenderItem[] {
  const { camera, viewport, editing, captured } = view;
  const invZ = 1 / camera.zoom;
  const left = -camera.offsetX * invZ;
  const top = -camera.offsetY * invZ;
  const w = viewport.width * invZ;
  const h = viewport.height * invZ;
  const worldRect = { minX: left - w, minY: top - h, maxX: left + 2 * w, maxY: top + 2 * h };
  const queried = new Set(index.query(worldRect).map((item) => item.id));
  for (const id of editing) queried.add(id);
  for (const id of captured) queried.add(id);

  const nodeCandidates = new Set<Id>(queried);
  for (const id of model.previewNodeIds) nodeCandidates.add(id);
  for (const id of model.previewDirtyNodes) nodeCandidates.add(id);
  const nodes = [...nodeCandidates]
    .filter((id) => model.nodeRank.has(id))
    .sort((a, b) => (model.nodeRank.get(a) ?? 0) - (model.nodeRank.get(b) ?? 0));

  const items: RenderItem[] = [];
  for (const id of nodes) {
    const node = model.nodesById.get(id);
    const world = model.worldById.get(id);
    if (!node || !world) continue;
    items.push({
      id,
      kind: "node",
      world,
      detail: detailFor(view.lookup, camera, editing, id, node.type),
    });
  }

  const edgeCandidates = new Set<Id>(queried);
  for (const id of model.previewEdgeIds) edgeCandidates.add(id);
  const edges = [...edgeCandidates]
    .filter((id) => model.edgeRank.has(id))
    .sort((a, b) => (model.edgeRank.get(a) ?? 0) - (model.edgeRank.get(b) ?? 0));
  for (const id of edges) {
    const edge = model.edgesById.get(id);
    if (!edge) continue;
    items.push({
      id,
      kind: "edge",
      world: [1, 0, 0, 1, 0, 0],
      detail: detailFor(view.lookup, camera, editing, id, edge.type),
    });
  }
  return items;
}

/** Compatibility entry point: build and plan without a cache. [arch p7, hard rule 6] */
export function renderPlan(input: RenderPlanInput): readonly RenderItem[] {
  const model = buildRenderModel({ scene: input.scene, preview: input.preview });
  return renderPlanFromModel(model, input.index, input);
}
