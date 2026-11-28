import type { Scene, SceneAsset, SceneEdge, SceneNode } from "./scene";

export function node(id: string, patch: Partial<SceneNode> = {}): SceneNode {
  return {
    id,
    type: "blanco.kanban.card",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 12, y: 120, w: 216, h: 64, r: 0 },
    props: { taskId: id },
    texts: { title: "Walking time" },
    assetIds: [],
    ...patch,
  };
}

export function edge(id: string, patch: Partial<SceneEdge> = {}): SceneEdge {
  return {
    id,
    type: "core.connector",
    v: 1,
    order: "h",
    props: {},
    texts: {},
    a: { kind: "point", x: 0, y: 0 },
    b: { kind: "point", x: 1, y: 1 },
    ...patch,
  };
}

export function asset(id: string): SceneAsset {
  return {
    id,
    name: "map.png",
    sha256: "a".repeat(64),
    mediaType: "image/png",
    size: 1,
    width: 1,
    height: 1,
  };
}

export function scene(patch: Partial<Scene> = {}): Scene {
  return {
    format: "blanco",
    version: 1,
    id: "b",
    title: "",
    nodes: [],
    edges: [],
    assets: [],
    ...patch,
  };
}
