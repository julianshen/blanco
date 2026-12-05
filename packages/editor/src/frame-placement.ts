import {
  applyTransform,
  pointsBounds,
  poseCorners,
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

function place(
  subject: Bounds,
  frame: Pose,
  occupied: readonly Bounds[],
): { x: number; y: number } {
  const width = subject.maxX - subject.minX;
  const height = subject.maxY - subject.minY;
  // A converted position that already fits the frame is kept only when it covers no member,
  // otherwise the object would land on top of existing content. [N7]
  if (
    subject.minX >= 0 &&
    subject.minY >= 0 &&
    subject.maxX <= frame.w &&
    subject.maxY <= frame.h &&
    !occupied.some(
      (other) =>
        subject.minX < other.maxX &&
        other.minX < subject.maxX &&
        subject.minY < other.maxY &&
        other.minY < subject.maxY,
    )
  )
    return { x: 0, y: 0 };

  // Scan the earliest viable row, using object edges as candidate starts.
  const heading = height + 32 <= frame.h ? 32 : 0;
  const rows = [...new Set([heading, ...occupied.map(({ maxY }) => Math.max(heading, maxY))])].sort(
    (a, b) => a - b,
  );
  const ordered = [...occupied].sort((a, b) => a.minX - b.minX);
  for (const y of rows) {
    if (y + height > frame.h) break;
    let x = 0;
    for (const other of ordered) {
      if (other.maxY <= y || other.minY >= y + height || other.maxX <= x) continue;
      if (x + width <= other.minX) break;
      x = other.maxX;
    }
    if (x + width <= frame.w) return { x: x - subject.minX, y: y - subject.minY };
  }
  throw new CommandError("No free space inside this frame", "RULE_VIOLATION");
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
  return {
    node,
    frame,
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
      const { node, frame, pose, after } = destination(context, input);
      const result = context.session.submit(
        [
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
