import type { Plugin, ToolDefinition, ToolPointer } from "@blanco/editor";
import { snapGridPose } from "@blanco/editor";
import type { Point, Pose, SceneNode } from "@blanco/model";
/** [draft] Minimal single-root-node drag for the demo until the full selection tool lands. */
type ObservePointer = (phase: string, pointer: ToolPointer) => void;

function dragPose(node: SceneNode, dx: number, dy: number, snap: boolean): Pose {
  const target = { ...node.pose, x: node.pose.x + dx, y: node.pose.y + dy };
  return snap && node.type !== "core.freehand" ? snapGridPose(target) : target;
}

export function demoDragTool(observe?: ObservePointer): ToolDefinition {
  let lastPointer: ToolPointer | null = null;
  let start: { node: SceneNode; point: Point } | null = null;
  return {
    id: "demo.drag",
    onPointerDown(context, pointer) {
      lastPointer = pointer;
      observe?.("down", pointer);
      start = null;
      const node = context.session.snapshot().scene.nodes.find((n) => n.id === pointer.targets[0]);
      context.setView({ selection: node ? [node.id] : [] });
      if (node?.parentId === null && !node.locked) start = { node, point: pointer.world };
    },
    onPointerMove(context, pointer) {
      lastPointer = pointer;
      observe?.("move", pointer);
      if (!start) return;
      context.setPreview({
        nodes: [
          {
            ...start.node,
            pose: dragPose(
              start.node,
              pointer.world.x - start.point.x,
              pointer.world.y - start.point.y,
              context.view.grid?.snap ?? false,
            ),
          },
        ],
        edges: [],
      });
    },
    onPointerUp(context, pointer) {
      lastPointer = null;
      observe?.("up", pointer);
      const saved = start;
      start = null;
      context.setPreview(null);
      if (!saved) return;
      const dx = pointer.world.x - saved.point.x,
        dy = pointer.world.y - saved.point.y;
      const current = context.session.snapshot().scene.nodes.find((n) => n.id === saved.node.id);
      if (current?.parentId !== saved.node.parentId || current.locked || (!dx && !dy)) return;
      const pose = dragPose(current, dx, dy, context.view.grid?.snap ?? false);
      if (pose.x === current.pose.x && pose.y === current.pose.y) return;
      context.commit(
        [
          {
            op: "node.place",
            id: current.id,
            parentId: current.parentId,
            order: current.order,
            pose,
          },
        ],
        "Move object",
      );
    },
    cancel(context) {
      if (lastPointer) observe?.("cancel", lastPointer);
      lastPointer = null;
      start = null;
      context.setPreview(null);
    },
  };
}
export function demoPlugin(observe?: ObservePointer): Plugin {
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
      return registry.registerTool(demoDragTool(observe));
    },
  };
}
