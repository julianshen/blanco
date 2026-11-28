import { useCallback, useSyncExternalStore } from "react";
import type { Editor } from "@blanco/editor";
import type { Id, Scene, SceneEdge, SceneNode } from "@blanco/model";

export function useBoundScene(editor: Pick<Editor, "session">): Scene {
  const { session } = editor;
  return useSyncExternalStore(
    useCallback((listener) => session.subscribe(listener), [session]),
    useCallback(() => session.snapshot().scene, [session]),
  );
}

export function sceneObject(
  scene: Scene,
  id: Id,
  target: "node" | "edge",
): SceneNode | SceneEdge | undefined {
  return (target === "node" ? scene.nodes : scene.edges).find((object) => object.id === id);
}

/** [draft] Resolve the chosen endpoint by exact ID and kind. An absent endpoint stays absent. */
export function resolveBoundTarget(
  scene: Scene,
  id: Id,
  accepts: (node: SceneNode) => boolean = () => true,
): SceneNode | undefined {
  return scene.nodes.find((node) => node.id === id && accepts(node));
}

export function revision(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : item,
  );
}
