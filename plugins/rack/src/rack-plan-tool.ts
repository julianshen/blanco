import type { ToolContext, ToolDefinition, ToolPointer } from "@blanco/editor";
import type { Id, Point } from "@blanco/model";
import { MOVE, RACK } from "./rack-data";

export const rackPlanTool = "blanco.rack.plan";

export function createRackPlanTool(): ToolDefinition {
  let start:
    | { readonly id: Id; readonly parent: Id | null; readonly point: Point; readonly epoch: number }
    | undefined;

  function placement(context: ToolContext, pointer: ToolPointer) {
    const snapshot = context.session.snapshot();
    if (start?.epoch !== snapshot.epoch) return;
    const nodes = new Map(snapshot.scene.nodes.map((node) => [node.id, node]));
    const node = nodes.get(start.id);
    if (node?.type !== RACK || node.locked || node.parentId !== start.parent) return;
    const dx = pointer.world.x - start.point.x;
    const dy = pointer.world.y - start.point.y;
    if (!dx && !dy) return;

    let rotation = 0;
    let parentId = node.parentId;
    while (parentId !== null) {
      const parent = nodes.get(parentId);
      if (!parent || parent.locked) return;
      rotation += parent.pose.r;
      parentId = parent.parentId;
    }
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const pose = {
      ...node.pose,
      x: node.pose.x + cos * dx + sin * dy,
      y: node.pose.y - sin * dx + cos * dy,
    };
    return { node, pose };
  }

  return {
    id: rackPlanTool,
    onPointerDown(context, pointer) {
      const snapshot = context.session.snapshot();
      const node = snapshot.scene.nodes.find((n) => n.id === pointer.targets[0]);
      context.setView({ selection: node ? [node.id] : [] });
      start =
        node?.type === RACK && !node.locked
          ? { id: node.id, parent: node.parentId, point: pointer.world, epoch: snapshot.epoch }
          : undefined;
    },
    onPointerMove(context, pointer) {
      const move = placement(context, pointer);
      context.setPreview(move ? { nodes: [{ ...move.node, pose: move.pose }], edges: [] } : null);
    },
    onPointerUp(context, pointer) {
      const move = placement(context, pointer);
      start = undefined;
      context.setPreview(null);
      if (!move) return;
      context.commit(
        [
          {
            op: "domain.run",
            command: MOVE,
            input: { rackId: move.node.id, x: move.pose.x, y: move.pose.y },
          },
        ],
        "Move rack on plan",
      );
    },
    cancel(context) {
      start = undefined;
      context.setPreview(null);
    },
  };
}
