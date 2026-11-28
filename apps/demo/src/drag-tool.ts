import type { Plugin, ToolDefinition } from "@blanco/editor";
import type { Point, SceneNode } from "@blanco/model";
/** [draft] Minimal single-root-node drag for the demo until the full selection tool lands. */
export function demoDragTool(): ToolDefinition {
  let start: { node: SceneNode; point: Point } | null = null;
  return {
    id: "demo.drag",
    onPointerDown(context, pointer) {
      start = null;
      const node = context.session.snapshot().scene.nodes.find((n) => n.id === pointer.targets[0]);
      context.setView({ selection: node ? [node.id] : [] });
      if (node?.parentId === null && !node.locked) start = { node, point: pointer.world };
    },
    onPointerMove(context, pointer) {
      if (!start) return;
      context.setPreview({
        nodes: [
          {
            ...start.node,
            pose: {
              ...start.node.pose,
              x: start.node.pose.x + pointer.world.x - start.point.x,
              y: start.node.pose.y + pointer.world.y - start.point.y,
            },
          },
        ],
        edges: [],
      });
    },
    onPointerUp(context, pointer) {
      const saved = start;
      start = null;
      context.setPreview(null);
      if (!saved) return;
      const dx = pointer.world.x - saved.point.x,
        dy = pointer.world.y - saved.point.y;
      const current = context.session.snapshot().scene.nodes.find((n) => n.id === saved.node.id);
      if (current?.parentId !== saved.node.parentId || current.locked || (!dx && !dy)) return;
      context.commit(
        [
          {
            op: "node.place",
            id: current.id,
            parentId: current.parentId,
            order: current.order,
            pose: { ...current.pose, x: current.pose.x + dx, y: current.pose.y + dy },
          },
        ],
        "Move object",
      );
    },
    cancel(context) {
      start = null;
      context.setPreview(null);
    },
  };
}
export function demoPlugin(): Plugin {
  return {
    manifest: {
      id: "demo",
      version: "0.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: [],
      requires: [],
      optional: [],
    },
    activate(registry) {
      return registry.registerTool(demoDragTool());
    },
  };
}
