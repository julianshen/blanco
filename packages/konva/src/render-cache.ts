import type { Preview, ShapeDefinition, ShapePainter } from "@blanco/editor";
import type { Id, Scene } from "@blanco/model";
import { createSceneIndex, type SceneIndex } from "./scene-index";
import {
  buildRenderModel,
  mergePreview,
  renderPlanFromModel,
  type RenderItem,
  type RenderModel,
  type RenderView,
} from "./render-plan";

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
      const nextModel = buildRenderModel({ scene: nextScene, preview: nextPreview });
      const sceneNodeIds = new Set(nextScene.nodes.map((n) => n.id));
      const sceneEdgeIds = new Set(nextScene.edges.map((e) => e.id));
      const overrideNodes = nextPreview
        ? nextPreview.nodes.filter((n) => sceneNodeIds.has(n.id))
        : [];
      const overrideEdges = nextPreview
        ? nextPreview.edges.filter((e) => sceneEdgeIds.has(e.id))
        : [];
      const nextOverrides: Id[] = [
        ...overrideNodes.map((n) => n.id),
        ...overrideEdges.map((e) => e.id),
      ];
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
      model = null;
      scene = null;
      preview = undefined;
      types = [];
      shapes = [];
      painters = [];
    },
  };
}
