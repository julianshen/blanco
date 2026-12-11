import type { CommandSource, ToolDefinition, ToolContext } from "@blanco/editor";
import {
  inkCurves,
  flattenInk,
  applyTransform,
  invertTransform,
  worldTransformOf,
  distancePointToSegment,
  segmentIntersectsSegment,
  type Segment,
} from "@blanco/geometry";
import type { Id, JsonValue, Point, SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";

export const ERASER = "blanco.chrome.eraser";

function editableStrokePoses(nodes: ReadonlyMap<Id, SceneNode>, id: Id) {
  let node = nodes.get(id);
  if (node?.type !== "core.freehand" || node.v !== 1) return null;
  const poses = [];
  while (node && !node.locked && poses.length < nodes.size) {
    poses.push(node.pose);
    if (node.parentId === null) return poses;
    node = nodes.get(node.parentId);
  }
  return null;
}

export function erasesStroke(
  nodes: ReadonlyMap<Id, SceneNode>,
  id: Id,
  sweep: Segment,
  radius: number,
): boolean {
  const node = nodes.get(id);
  if (node?.type !== "core.freehand" || node.v !== 1) return false;
  const raw = node.props["points"],
    width = node.props["width"];
  if (!Array.isArray(raw) || typeof width !== "number") return false;
  const poses = editableStrokePoses(nodes, id);
  if (!poses) return false;
  const inv = invertTransform(worldTransformOf(poses.reverse()));
  if (!inv.ok) return false;
  const drag = { a: applyTransform(inv.value, sweep.a), b: applyTransform(inv.value, sweep.b) };
  const tolerance = radius + width / 2;
  for (const curve of inkCurves(raw as readonly number[])) {
    for (const segment of flattenInk(curve, radius / 32)) {
      if (
        segmentIntersectsSegment(drag, segment) ||
        distancePointToSegment(segment.a, drag) <= tolerance ||
        distancePointToSegment(segment.b, drag) <= tolerance ||
        distancePointToSegment(drag.a, segment) <= tolerance ||
        distancePointToSegment(drag.b, segment) <= tolerance
      )
        return true;
    }
  }
  return false;
}

export function eraserTool(
  execute: (id: string, input: JsonValue, source: CommandSource) => void,
  writable: () => boolean,
): ToolDefinition {
  let gesture: { last: Point; nodes: Map<Id, SceneNode>; hits: Set<Id> } | null = null;
  function sample(ctx: ToolContext, { world }: { world: Point }): void {
    if (!gesture) return;
    const { last, hits, nodes } = gesture,
      radius = size["eraser.radius"] / ctx.view.camera.zoom;
    const before = hits.size;
    for (const { id } of ctx.guideCandidates?.({
      minX: Math.min(last.x, world.x) - radius,
      minY: Math.min(last.y, world.y) - radius,
      maxX: Math.max(last.x, world.x) + radius,
      maxY: Math.max(last.y, world.y) + radius,
    }) ?? []) {
      if (!hits.has(id) && erasesStroke(nodes, id, { a: last, b: world }, radius)) hits.add(id);
    }
    gesture.last = world;
    if (before !== hits.size) ctx.setPreview({ nodes: [], edges: [], fadedInk: [...hits] });
  }
  return {
    id: ERASER,
    onPointerDown(ctx, pointer) {
      if (!(pointer.buttons & 1) || !writable()) return;
      gesture = {
        last: pointer.world,
        nodes: new Map(ctx.session.snapshot().scene.nodes.map((n) => [n.id, n])),
        hits: new Set(),
      };
      sample(ctx, pointer);
    },
    onPointerMove: sample,
    onPointerUp(ctx, pointer) {
      sample(ctx, pointer);
      const hits = gesture?.hits;
      gesture = null;
      ctx.setPreview(null);
      if (!hits?.size || !writable()) return;
      const nodes = new Map(ctx.session.snapshot().scene.nodes.map((node) => [node.id, node]));
      const ids = [...hits].filter((id) => editableStrokePoses(nodes, id) !== null);
      if (ids.length) execute("core.node.delete", { ids }, "toolbar");
    },
    cancel(ctx) {
      gesture = null;
      ctx.setPreview(null);
    },
  };
}
