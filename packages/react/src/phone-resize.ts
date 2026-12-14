import type { Camera } from "@blanco/editor";
import { applyTransform, poseCorners, worldToScreen } from "@blanco/geometry";
import type { Point, SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";
import { nodeTransform } from "./phone-geometry";

export const phoneHandleSize = size["target.min"];
export const phoneLinkClearance = phoneHandleSize + size["objectLink.handleGap"];
export const phoneMetrics = {
  handle: size["selection.handle"],
  mouseHit: size["selection.handleHit"] / 2,
  touchHit: phoneHandleSize,
  rotateGap: size["handle.rotateGap"],
};

interface Corner extends Point {
  readonly id: "nw" | "ne" | "se" | "sw";
  readonly world: Point;
}

export function phoneCorners(
  nodes: readonly SceneNode[],
  node: SceneNode,
  camera: Camera,
): readonly Corner[] {
  if (node.type === "core.freehand") return [];
  const parent = nodeTransform(nodes, node.parentId);
  const names = ["nw", "ne", "se", "sw"] as const;
  const compact = Math.min(node.pose.w, node.pose.h) * camera.zoom < phoneHandleSize * 2;
  return poseCorners(node.pose).flatMap((p, i) => {
    const id = names[i];
    if (!id || (compact && id !== "se")) return [];
    const world = applyTransform(parent, p),
      at = worldToScreen(camera, world);
    // Leave the centre available to move even when the whole object is smaller than a target.
    const offset = compact ? phoneHandleSize / 2 : 0;
    return [{ id, world, x: at.x + offset, y: at.y + offset }];
  });
}
