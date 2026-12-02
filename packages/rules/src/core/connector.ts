import { applyTransform, worldTransformOf } from "@blanco/geometry";
import type { Endpoint, Id, Point, Pose, SceneNode } from "@blanco/model";
import type { RuleSet } from "../rule-set";

export function connectorPortPosition(
  rules: RuleSet,
  byId: ReadonlyMap<Id, SceneNode>,
  end: Extract<Endpoint, { kind: "bound" }>,
): Point | undefined {
  const target = byId.get(end.target);
  if (!target) return undefined;
  const shape = rules.shape(target.type);
  if (shape?.v !== target.v) return undefined;
  const port = shape.geometry.ports(target).find(({ id }) => id === end.portId);
  if (!port) return undefined;
  const poses: Pose[] = [];
  const seen = new Set<string>();
  for (let node = target; !seen.has(node.id);) {
    seen.add(node.id);
    poses.push(node.pose);
    const parent = node.parentId === null ? undefined : byId.get(node.parentId);
    if (!parent) break;
    node = parent;
  }
  return applyTransform(worldTransformOf(poses.reverse()), port.at);
}
