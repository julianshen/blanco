import type { ToolContext, ToolDefinition, ToolPointer } from "@blanco/editor";
import type { Point, SceneNode } from "@blanco/model";
import { EVENT, PARTICIPANT, REORDER, reorderInput, timelineChildren } from "./seq-data";

export const sequenceTimelineTool = "blanco.sequence.timeline";

export function createTimelineTool(): ToolDefinition {
  let gesture: { readonly node: SceneNode; readonly point: Point } | null = null;

  function current(context: ToolContext) {
    const start = gesture;
    if (!start) return;
    const { session } = context;
    if (
      session.role === "viewer" ||
      session.role === "commenter" ||
      ["opening", "closed", "read-only"].includes(session.status().kind)
    )
      return;
    const scene = session.snapshot().scene;
    const byId = new Map(scene.nodes.map((node) => [node.id, node]));
    const node = byId.get(start.node.id);
    if (node?.type !== start.node.type || node.parentId !== start.node.parentId) return;
    let ancestor: SceneNode | undefined = node;
    while (ancestor) {
      if (ancestor.locked) return;
      ancestor = ancestor.parentId === null ? undefined : byId.get(ancestor.parentId);
    }
    return { node, point: start.point, scene };
  }

  function preview(context: ToolContext, pointer: ToolPointer): void {
    const live = current(context);
    if (!live) {
      context.setPreview(null);
      return;
    }
    const { node, point } = live;
    const dx = node.type === PARTICIPANT ? pointer.world.x - point.x : 0;
    const dy = node.type === EVENT ? pointer.world.y - point.y : 0;
    context.setPreview(
      dx || dy
        ? {
            nodes: [{ ...node, pose: { ...node.pose, x: node.pose.x + dx, y: node.pose.y + dy } }],
            edges: [],
          }
        : null,
    );
  }

  return {
    id: sequenceTimelineTool,
    onPointerDown(context, pointer) {
      const scene = context.session.snapshot().scene;
      const node = scene.nodes.find((item) => item.id === pointer.targets[0]);
      context.setView({ selection: node ? [node.id] : [] });
      gesture =
        node && (node.type === EVENT || (node.type === PARTICIPANT && node.parentId === null))
          ? { node, point: pointer.world }
          : null;
    },
    onPointerMove: preview,
    onPointerUp(context, pointer) {
      const live = current(context);
      gesture = null;
      context.setPreview(null);
      if (!live) return;
      const { node, point, scene } = live;
      if (node.type === PARTICIPANT) {
        const dx = pointer.world.x - point.x;
        if (dx) {
          context.commit(
            [
              {
                op: "node.place",
                id: node.id,
                parentId: node.parentId,
                order: node.order,
                pose: { ...node.pose, x: node.pose.x + dx },
              },
            ],
            "Move participant",
          );
        }
        return;
      }

      const dy = pointer.world.y - point.y;
      if (!dy) return;
      const siblings = timelineChildren(scene).get(node.parentId) ?? [];
      const oldIndex = siblings.findIndex((item) => item.id === node.id);
      const others = siblings.filter((item) => item.id !== node.id);
      const center = node.pose.y + node.pose.h / 2 + dy;
      const beforeIndex = others.findIndex((item) => center < item.pose.y + item.pose.h / 2);
      const newIndex = beforeIndex === -1 ? others.length : beforeIndex;
      if (newIndex === oldIndex) return;
      const before = others[newIndex];
      context.commit(
        [
          {
            op: "domain.run",
            command: REORDER,
            input: reorderInput(
              node.id,
              node.parentId,
              before ? { at: "before", id: before.id } : { at: "last" },
            ),
          },
        ],
        "Reorder sequence event",
      );
    },
    cancel(context) {
      gesture = null;
      context.setPreview(null);
    },
  };
}
