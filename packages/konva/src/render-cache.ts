import type { Preview, ShapeDefinition, ShapePainter } from "@blanco/editor";
import { composeTransforms, poseToTransform, type Transform } from "@blanco/geometry";
import type { Id, Scene, SceneEdge, SceneNode } from "@blanco/model";
import { createSceneIndex, type SceneIndex } from "./scene-index";
import {
  buildRenderModel,
  mergePreview,
  renderPlanFromModel,
  type RenderItem,
  type RenderModel,
  type RenderView,
} from "./render-plan";

function overlayMap<K, V>(base: ReadonlyMap<K, V>, extra: ReadonlyMap<K, V>): ReadonlyMap<K, V> {
  if (extra.size === 0) return base;
  return {
    get size() {
      let count = base.size;
      for (const k of extra.keys()) if (!base.has(k)) count++;
      return count;
    },
    has: (k) => extra.has(k) || base.has(k),
    get: (k) => (extra.has(k) ? extra.get(k) : base.get(k)),
    forEach(cb, thisArg) {
      base.forEach((v, k) => {
        if (!extra.has(k)) cb.call(thisArg, v, k, this);
      });
      extra.forEach((v, k) => {
        cb.call(thisArg, v, k, this);
      });
    },
    *entries(): MapIterator<[K, V]> {
      for (const [k, v] of base) if (!extra.has(k)) yield [k, v];
      yield* extra.entries();
    },
    *keys(): MapIterator<K> {
      for (const k of base.keys()) if (!extra.has(k)) yield k;
      yield* extra.keys();
    },
    *values(): MapIterator<V> {
      for (const [k, v] of base) if (!extra.has(k)) yield v;
      yield* extra.values();
    },
    [Symbol.iterator]() {
      return this.entries();
    },
  };
}

export interface RenderCacheOptions {
  readonly lookup: (type: string) => ShapeDefinition | undefined;
  readonly painter: (type: string) => ShapePainter | undefined;
  /** Observability seam for tests and diagnostics; fires once per rebuild. [TASK-41] */
  readonly onBuild?: () => void;
}

/** Scene-derived work for one stage. Never module-level state. [arch p4, TASK-41] */
export interface RenderCache {
  readonly index: SceneIndex;
  prepare(scene: Scene, seq: number, preview: Preview | null): RenderModel;
  plan(view: RenderView): readonly RenderItem[];
  builds(): number;
  dispose(): void;
}

/**
 * Reuses the index, order and world transforms while the scene snapshot, revision, preview and
 * registered shapes and painters are unchanged. [TASK-41]
 */
export function createRenderCache(options: RenderCacheOptions): RenderCache {
  const index = createSceneIndex(options.lookup);
  let baseModel: RenderModel | null = null;
  let model: RenderModel | null = null;
  let scene: Scene | null = null;
  let seq: number | null = null;
  let preview: Preview | null | undefined;
  let types: readonly string[] = [];
  let shapes: readonly (ShapeDefinition | undefined)[] = [];
  let painters: readonly (ShapePainter | undefined)[] = [];
  let indexedOverrides: readonly Id[] = [];
  let buildCount = 0;
  let disposed = false;

  const registrationsChanged = (): boolean => {
    for (let i = 0; i < types.length; i++) {
      const type = types[i];
      if (type === undefined) continue;
      if (options.lookup(type) !== shapes[i] || options.painter(type) !== painters[i]) return true;
    }
    return false;
  };

  return {
    index,
    prepare(nextScene, nextSeq, nextPreview) {
      if (disposed) throw new Error("Render cache is disposed");
      const regsChanged = model !== null && registrationsChanged();
      const sceneChanged = model === null || nextScene !== scene || nextSeq !== seq || regsChanged;
      if (model !== null && !sceneChanged && nextPreview === preview) return model;
      if (sceneChanged || baseModel === null) {
        baseModel = buildRenderModel({ scene: nextScene, preview: null });
      }
      const nextOverrides: Id[] = [];
      const overrideNodes: SceneNode[] = [];
      const overrideEdges: SceneEdge[] = [];
      if (nextPreview) {
        for (const n of nextPreview.nodes) {
          if (baseModel.nodesById.has(n.id)) {
            nextOverrides.push(n.id);
            overrideNodes.push(n);
          }
        }
        for (const e of nextPreview.edges) {
          if (baseModel.edgesById.has(e.id)) {
            nextOverrides.push(e.id);
            overrideEdges.push(e);
          }
        }
      }
      let nextModel: RenderModel;
      if (!nextPreview) {
        nextModel = baseModel;
      } else if (nextOverrides.length === 0) {
        const extraNodes = new Map<Id, SceneNode>();
        const extraEdges = new Map<Id, SceneEdge>();
        const extraWorlds = new Map<Id, Transform>();
        const extraNodeRanks = new Map<Id, number>();
        const extraEdgeRanks = new Map<Id, number>();
        const previewNodeIds = new Set<Id>();
        const previewEdgeIds = new Set<Id>();
        const baseNodeCount = baseModel.orderedNodes.length;
        const baseEdgeCount = baseModel.orderedEdges.length;
        const base = baseModel;
        const previewById = new Map(nextPreview.nodes.map((n) => [n.id, n]));
        const visiting = new Set<Id>();
        const resolvePreviewWorld = (n: SceneNode): Transform => {
          const cached = extraWorlds.get(n.id);
          if (cached) return cached;
          const local = poseToTransform(n.pose);
          if (n.parentId === null || visiting.has(n.id)) {
            extraWorlds.set(n.id, local);
            return local;
          }
          visiting.add(n.id);
          const previewParent = previewById.get(n.parentId);
          const parentWorld = previewParent
            ? resolvePreviewWorld(previewParent)
            : base.worldById.get(n.parentId);
          visiting.delete(n.id);
          const world = parentWorld ? composeTransforms(parentWorld, local) : local;
          extraWorlds.set(n.id, world);
          return world;
        };
        for (let i = 0; i < nextPreview.nodes.length; i++) {
          const n = nextPreview.nodes[i];
          if (!n) continue;
          extraNodes.set(n.id, n);
          resolvePreviewWorld(n);
          extraNodeRanks.set(n.id, baseNodeCount + i);
          previewNodeIds.add(n.id);
        }
        for (let i = 0; i < nextPreview.edges.length; i++) {
          const e = nextPreview.edges[i];
          if (!e) continue;
          extraEdges.set(e.id, e);
          extraEdgeRanks.set(e.id, baseEdgeCount + i);
          previewEdgeIds.add(e.id);
        }
        nextModel = {
          scene: baseModel.scene,
          preview: nextPreview,
          nodesById: overlayMap(baseModel.nodesById, extraNodes),
          edgesById: overlayMap(baseModel.edgesById, extraEdges),
          orderedNodes: [...baseModel.orderedNodes, ...nextPreview.nodes],
          orderedEdges: [...baseModel.orderedEdges, ...nextPreview.edges],
          worldById: overlayMap(baseModel.worldById, extraWorlds),
          nodeRank: overlayMap(baseModel.nodeRank, extraNodeRanks),
          edgeRank: overlayMap(baseModel.edgeRank, extraEdgeRanks),
          previewNodeIds,
          previewEdgeIds,
          previewDirtyNodes: previewNodeIds,
          types: [...new Set([...baseModel.types, ...nextPreview.nodes.map((n) => n.type)])],
        };
      } else {
        nextModel = buildRenderModel({ scene: nextScene, preview: nextPreview });
      }
      const sceneToIndex =
        nextOverrides.length === 0
          ? nextScene
          : mergePreview(nextScene, { nodes: overrideNodes, edges: overrideEdges });
      if (sceneChanged) {
        index.update(sceneToIndex);
      } else {
        const affected = [...new Set([...indexedOverrides, ...nextOverrides])];
        if (affected.length > 0) index.update(sceneToIndex, affected);
      }
      indexedOverrides = nextOverrides;
      model = nextModel;
      scene = nextScene;
      seq = nextSeq;
      preview = nextPreview;
      types = nextModel.types;
      shapes = types.map((type) => options.lookup(type));
      painters = types.map((type) => options.painter(type));
      buildCount += 1;
      options.onBuild?.();
      return nextModel;
    },
    plan(view) {
      if (disposed || model === null) throw new Error("The render cache has no scene");
      return renderPlanFromModel(model, index, view);
    },
    builds: () => buildCount,
    dispose() {
      if (disposed) return;
      disposed = true;
      index.dispose();
      baseModel = null;
      model = null;
      scene = null;
      preview = undefined;
      types = [];
      shapes = [];
      painters = [];
    },
  };
}
