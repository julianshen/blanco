import { frameMetrics } from "./frame-metrics.generated";
import {
  applyTransform,
  pointsBounds,
  poseCorners,
  transformToPose,
  GEOMETRY_MAX_MAGNITUDE,
  poseToTransform,
  type Bounds,
} from "@blanco/geometry";
import type { JsonValue, Pose, SceneNode } from "@blanco/model";
import type { CommandContext, CommandDefinition } from "./contracts";
import {
  CommandError,
  convertPose,
  failed,
  key,
  locked,
  nodesFor,
  record,
  siblings,
  string,
  world,
} from "./object-command-data";

function footprint(context: CommandContext, node: SceneNode, pose: Pose): Bounds {
  const shape = context.shape(node.type);
  const local = shape?.v === node.v ? shape.geometry.bounds(node) : { ...pose, x: 0, y: 0, r: 0 };
  const transform = poseToTransform(pose);
  const bounds = pointsBounds(poseCorners(local).map((point) => applyTransform(transform, point)));
  if (!bounds) throw new CommandError("Object has no bounds");
  return bounds;
}

const overlaps = (a: Bounds, b: Bounds, gap = 0): boolean =>
  a.minX < b.maxX + gap && b.minX - gap < a.maxX && a.minY < b.maxY + gap && b.minY - gap < a.maxY;

function place(
  subject: Bounds,
  frame: Pose,
  occupied: readonly Bounds[],
): { x: number; y: number; height?: number } {
  const width = subject.maxX - subject.minX;
  const height = subject.maxY - subject.minY;
  const { inset, gap } = frameMetrics;
  const content = {
    minX: inset,
    minY: inset,
    maxX: frame.w - inset,
    maxY: frame.h - inset,
  };
  // A converted position that already sits clear in the content area is kept; otherwise the
  // object would land on the title band or on top of existing content. [N7, M4]
  if (
    subject.minX >= content.minX &&
    subject.minY >= content.minY &&
    subject.maxX <= content.maxX &&
    subject.maxY <= content.maxY &&
    !occupied.some((other) => overlaps(subject, other, gap))
  )
    return { x: 0, y: 0 };

  // Scan the earliest viable row of the content area, stepping clear of members with the gap.
  const memberRows = occupied.map(({ minY }) => Math.max(content.minY, minY)).sort((a, b) => a - b);
  const freeRows = occupied
    .map(({ maxY }) => Math.max(content.minY, maxY + gap))
    .sort((a, b) => a - b);
  const rows = [...new Set([...memberRows, content.minY, ...freeRows])].sort((a, b) => a - b);
  const ordered = [...occupied].sort((a, b) => a.minX - b.minX);
  for (const y of rows) {
    if (y + height > content.maxY) continue;
    let x = content.minX;
    for (const other of ordered) {
      if (other.maxY + gap <= y || other.minY - gap >= y + height || other.maxX + gap <= x)
        continue;
      if (x + width <= other.minX - gap) break;
      x = other.maxX + gap;
    }
    if (x + width <= content.maxX) return { x: x - subject.minX, y: y - subject.minY };
  }
  if (width > content.maxX - content.minX)
    throw new CommandError("The object is wider than this frame", "RULE_VIOLATION");
  const y = freeRows.at(-1) ?? content.minY;
  return { x: content.minX - subject.minX, y: y - subject.minY, height: y + height + inset };
}

function destination(context: CommandContext, input: JsonValue) {
  const { scene } = context.session.snapshot();
  const value = record(input);
  const [node] = nodesFor(scene, [string(value["id"])]);
  const [frame] = nodesFor(scene, [string(value["parent"])]);
  if (!node || frame?.type !== "core.section" || frame.v !== 1)
    throw new CommandError("Choose a frame");
  if (locked(scene, node) || locked(scene, frame))
    throw new CommandError("The object or frame is locked", "RULE_VIOLATION");
  if (node.parentId === frame.id) throw new CommandError("The object is already in this frame");
  let ancestor: SceneNode | undefined = frame;
  while (ancestor) {
    if (ancestor.id === node.id) throw new CommandError("A frame cannot contain itself");
    ancestor = scene.nodes.find(({ id }) => id === ancestor?.parentId);
  }
  const target = convertPose(world(scene, node.id), world(scene, frame.id), node.pose);
  const children = siblings(scene, frame.id);
  const delta = place(
    footprint(context, node, target),
    frame.pose,
    children.map((child) => footprint(context, child, child.pose)),
  );
  const height = delta.height;
  if (height !== undefined && (!Number.isFinite(height) || height > GEOMETRY_MAX_MAGNITUDE))
    throw new CommandError("The frame would exceed the size limit", "RULE_VIOLATION");
  // Rotation is about the centre. Keep the top edge, and therefore every existing
  // member, in place when extending the section's local bottom edge.
  const grown =
    height === undefined
      ? undefined
      : transformToPose(poseToTransform(frame.pose), { w: frame.pose.w, h: height });
  if (grown && !grown.ok) throw new CommandError("The frame cannot grow", "RULE_VIOLATION");
  return {
    node,
    frame,
    grownPose: grown?.value,
    pose: { ...target, x: target.x + delta.x, y: target.y + delta.y },
    after: children.at(-1),
  };
}

export const moveToFrameCommand: CommandDefinition = {
  id: "core.node.moveToFrame",
  describe: () => "Move to frame",
  availability(context, input) {
    try {
      destination(context, input);
      return { available: true };
    } catch (error) {
      if (!(error instanceof CommandError)) throw error;
      return { available: false, reason: error.message };
    }
  },
  run(context, input) {
    try {
      const { node, frame, pose, after, grownPose } = destination(context, input);
      const result = context.session.submit(
        [
          ...(grownPose === undefined
            ? []
            : [
                {
                  op: "node.place" as const,
                  id: frame.id,
                  parentId: frame.parentId,
                  order: frame.order,
                  pose: grownPose,
                },
              ]),
          {
            op: "node.place",
            id: node.id,
            parentId: frame.id,
            order: key(after?.order ?? null),
            pose,
            between: { after: after?.id ?? null, before: null },
          },
        ],
        { description: "Move to frame" },
      );
      return result.ok
        ? { ok: true, value: { affected: result.value.affected, receipt: result.value } }
        : result;
    } catch (error) {
      return failed(error);
    }
  },
};
