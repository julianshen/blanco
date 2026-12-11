import { poseBounds } from "@blanco/geometry";
import type { Pose, SceneNode } from "@blanco/model";

export interface TidyMember {
  readonly node: SceneNode;
  readonly start: number;
  readonly end: number;
  readonly cross: number;
}
export interface TidyLine {
  readonly axis: "x" | "y";
  readonly members: readonly TidyMember[];
  readonly gap: number;
}

/** Siblings must share a perpendicular band and have disjoint intervals along the line. */
export function tidyLine(nodes: readonly SceneNode[]): TidyLine | null {
  if (nodes.length < 2 || nodes.some((n) => n.parentId !== nodes[0]?.parentId)) return null;
  const items = nodes.map((node) => ({ node, b: poseBounds(node.pose) }));
  for (const axis of ["x", "y"] as const) {
    const horizontal = axis === "x";
    const a = horizontal ? "minX" : "minY",
      z = horizontal ? "maxX" : "maxY";
    const ca = horizontal ? "minY" : "minX",
      cz = horizontal ? "maxY" : "maxX";
    if (Math.max(...items.map(({ b }) => b[ca])) >= Math.min(...items.map(({ b }) => b[cz])))
      continue;
    const members = items
      .map(({ node, b }) => ({ node, start: b[a], end: b[z], cross: (b[ca] + b[cz]) / 2 }))
      .sort((l, r) => l.start - r.start);
    let sum = 0;
    for (let i = 1; i < members.length; i++) {
      const curr = members[i],
        prev = members[i - 1];
      if (!curr || !prev) continue;
      const gap = curr.start - prev.end;
      if (gap < 0) return null;
      sum += gap;
    }
    return { axis, members, gap: sum / (members.length - 1) };
  }
  return null;
}

export function tidyPoses(
  line: TidyLine,
  gap: number,
  move?: { id: string; index: number },
): ReadonlyMap<string, Pose> {
  const members = [...line.members],
    poses = new Map<string, Pose>();
  let cursor = members[0]?.start ?? 0;
  if (move) {
    const from = members.findIndex((m) => m.node.id === move.id);
    const member = members[from];
    if (member) {
      members.splice(from, 1);
      members.splice(move.index, 0, member);
    }
  }
  for (const m of members) {
    poses.set(m.node.id, {
      ...m.node.pose,
      [line.axis]: m.node.pose[line.axis] + cursor - m.start,
    });
    cursor += m.end - m.start + gap;
  }
  return poses;
}
