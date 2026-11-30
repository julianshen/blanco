import { compareOrder, keyBetween } from "@blanco/model";
import type { Id, Op, Pose, Scene, SceneNode } from "@blanco/model";
import { participantsOf } from "./seq-data";

export type LifelineDirection = "left" | "right";

type PlacementOp = Extract<Op, { op: "node.place" }> & { readonly pose: Pose };
type Placement =
  | { readonly available: true; readonly ops: readonly PlacementOp[] }
  | { readonly available: false; readonly reason: string };

function rootLifelines(scene: Scene): readonly SceneNode[] {
  return participantsOf(scene).filter(({ parentId }) => parentId === null);
}

function place(node: SceneNode, x: number, order = node.order): PlacementOp {
  return {
    op: "node.place",
    id: node.id,
    parentId: node.parentId,
    order,
    pose: { ...node.pose, x },
  };
}

/** [draft] Reorders identities across the existing horizontal slots without changing the spacing. */
function reorder(
  lifelines: readonly SceneNode[],
  selected: SceneNode,
  from: number,
  to: number,
): Placement {
  if (selected.locked) return { available: false, reason: "A lifeline in the move is locked" };
  const reordered = [...lifelines];
  reordered.splice(from, 1);
  reordered.splice(to, 0, selected);

  const ops: PlacementOp[] = [];
  let previous: PlacementOp | undefined;
  for (const [index, node] of reordered.entries()) {
    const x = lifelines[index]?.pose.x ?? node.pose.x;
    let order = node.order;
    // Coincident slots still need to display in the requested order.
    if (previous?.pose.x === x && compareOrder(previous, node) >= 0) {
      const key = keyBetween(previous.order, null);
      if (!key.ok) return { available: false, reason: "Lifeline order is unavailable" };
      order = key.value;
    }
    const op = place(node, x, order);
    previous = op;
    if (x === node.pose.x && order === node.order) continue;
    if (node.locked) return { available: false, reason: "A lifeline in the move is locked" };
    ops.push(op);
  }
  return { available: true, ops };
}

export function stepLifeline(scene: Scene, id: Id, direction: LifelineDirection): Placement {
  const lifelines = rootLifelines(scene);
  const from = lifelines.findIndex((node) => node.id === id);
  const selected = lifelines[from];
  if (!selected) return { available: false, reason: "Lifeline is unavailable" };
  const to = from + (direction === "left" ? -1 : 1);
  if (!lifelines[to]) return { available: false, reason: `Already the ${direction}most lifeline` };
  return reorder(lifelines, selected, from, to);
}

export function dragLifeline(scene: Scene, id: Id, x: number): Placement {
  const lifelines = rootLifelines(scene);
  const from = lifelines.findIndex((node) => node.id === id);
  const selected = lifelines[from];
  if (!selected || !Number.isFinite(x))
    return { available: false, reason: "Lifeline is unavailable" };
  if (selected.locked) return { available: false, reason: "A lifeline in the move is locked" };
  if (selected.pose.x === x) return { available: true, ops: [] };

  const to = lifelines.filter(
    (node) =>
      node.id !== id &&
      (node.pose.x < x || (node.pose.x === x && compareOrder(node, selected) < 0)),
  ).length;
  return from === to
    ? { available: true, ops: [place(selected, x)] }
    : reorder(lifelines, selected, from, to);
}
