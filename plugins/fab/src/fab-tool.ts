import type { ToolContext, ToolDefinition } from "@blanco/editor";
import type { Point } from "@blanco/model";
import { fabCanvasView } from "./canvas-view";
import { EQUIPMENT, inspectPlacement, placementOps, snapValue } from "./fab-data";
import type { FabRulesOptions } from "./rules";

export const fabPlacementTool = "blanco.fab.placement";

export function createFabTool(options: FabRulesOptions): ToolDefinition {
  let start: { readonly id: string; readonly point: Point; readonly epoch: number } | undefined;

  function live(context: ToolContext) {
    const snapshot = context.session.snapshot();
    if (start?.epoch !== snapshot.epoch) return;
    const node = snapshot.scene.nodes.find((n) => n.id === start?.id);
    if (node?.type === EQUIPMENT && !node.locked) return { snapshot, node, point: start.point };
  }

  function displacement(context: ToolContext, point: Point, target: Point): Point {
    const snap = fabCanvasView(context.session)?.grid() ?? true;
    return { x: snapValue(target.x - point.x, snap), y: snapValue(target.y - point.y, snap) };
  }

  return {
    id: fabPlacementTool,
    onPointerDown(context, pointer) {
      const snapshot = context.session.snapshot();
      const node = snapshot.scene.nodes.find((n) => n.id === pointer.targets[0]);
      context.setView({ selection: node ? [node.id] : [] });
      start =
        node?.type === EQUIPMENT && !node.locked
          ? { id: node.id, point: pointer.world, epoch: snapshot.epoch }
          : undefined;
    },
    onPointerMove(context, pointer) {
      const active = live(context);
      if (!active) {
        context.setPreview(null);
        return;
      }
      const { node, point } = active;
      const delta = displacement(context, point, pointer.world);
      context.setPreview({
        nodes: [
          {
            ...node,
            pose: {
              ...node.pose,
              x: node.pose.x + delta.x,
              y: node.pose.y + delta.y,
            },
          },
        ],
        edges: [],
      });
    },
    onPointerUp(context, pointer) {
      const active = live(context);
      start = undefined;
      context.setPreview(null);
      if (!active) return;
      const delta = displacement(context, active.point, pointer.world);
      if (!delta.x && !delta.y) return;
      const { node, snapshot } = active;
      const pose = { ...node.pose, x: node.pose.x + delta.x, y: node.pose.y + delta.y };
      const review = inspectPlacement(snapshot.scene, node, pose, options);
      const view = fabCanvasView(context.session);
      if (review.problem || review.findings.length > 0) {
        view?.request({
          nodeId: node.id,
          snapshot,
          pose,
          ...(review.problem ? { problem: review.problem } : {}),
        });
        return;
      }
      const result = context.commit(placementOps(node, pose, options), "Place fab equipment");
      if (!result.ok) {
        view?.request({ nodeId: node.id, snapshot, pose, problem: result.problem.message });
      } else {
        void result.value.settled.then((settled) => {
          if (!settled.ok) {
            view?.request({
              nodeId: node.id,
              snapshot: context.session.snapshot(),
              pose,
              problem: settled.problem.message,
            });
          }
        });
      }
    },
    cancel(context) {
      start = undefined;
      context.setPreview(null);
    },
  };
}
