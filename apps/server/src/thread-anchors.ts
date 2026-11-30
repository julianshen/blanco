import { applyTransform, worldTransformOf } from "@blanco/geometry";
import type { Point, Scene, ThreadAnchor, ThreadDescription } from "@blanco/model";
import type { RuleSet } from "@blanco/rules";

export type ThreadPosition = Pick<
  ThreadDescription,
  "id" | "anchor" | "lastWorld" | "targetMissing"
>;
export type ThreadPositionUpdate = Omit<ThreadPosition, "anchor">;

export function threadAnchorResolver(scene: Scene, rules: RuleSet) {
  const nodes = new Map(scene.nodes.map((node) => [node.id, node]));
  return (anchor: ThreadAnchor): Point | undefined => {
    if (anchor.kind === "point") return anchor.at;
    const node = nodes.get(anchor.nodeId);
    if (!node) return undefined;
    let at: Point = { x: node.pose.w / 2, y: node.pose.h / 2 };
    if (anchor.kind === "part") {
      const ports = rules.shape(node.type)?.geometry.ports(node);
      const part = ports?.filter(({ partId }) => partId === anchor.partId);
      if (!part?.length) return undefined;
      const sum = part.reduce(
        (value, port) => ({ x: value.x + port.at.x, y: value.y + port.at.y }),
        { x: 0, y: 0 },
      );
      at = { x: sum.x / part.length, y: sum.y / part.length };
    }
    const chain = [node.pose];
    let parentId = node.parentId;
    while (parentId !== null) {
      const parent = nodes.get(parentId);
      if (!parent) return undefined;
      chain.push(parent.pose);
      parentId = parent.parentId;
    }
    const world = applyTransform(worldTransformOf(chain.reverse()), at);
    return Number.isFinite(world.x) && Number.isFinite(world.y) ? world : undefined;
  };
}

export function projectThreadPositions(
  positions: readonly ThreadPosition[],
  scene: Scene,
  rules: RuleSet,
): ThreadPositionUpdate[] {
  if (positions.length === 0) return [];
  const resolve = threadAnchorResolver(scene, rules);
  return positions.flatMap(({ id, anchor, lastWorld, targetMissing }) => {
    const world = resolve(anchor);
    const missing = world === undefined;
    const next = world ?? lastWorld;
    return missing !== targetMissing || next.x !== lastWorld.x || next.y !== lastWorld.y
      ? [{ id, lastWorld: next, targetMissing: missing }]
      : [];
  });
}
