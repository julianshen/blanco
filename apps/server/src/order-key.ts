import { compareOrder, keyBetween } from "@blanco/model";
import type { Id, Op, Scene, SceneNode } from "@blanco/model";

const MAX_ORDER_LENGTH = 32;

type Placement = Extract<Op, { op: "node.add" | "node.place" }>;

function withOrder(op: Placement, order: string): Placement {
  return op.op === "node.add" ? { ...op, node: { ...op.node, order } } : { ...op, order };
}

function firstGreater(siblings: readonly SceneNode[], target: Pick<SceneNode, "id" | "order">) {
  const index = siblings.findIndex((sibling) => compareOrder(sibling, target) > 0);
  return index < 0 ? siblings.length : index;
}

function freeKey(
  siblings: readonly SceneNode[],
  lower: string | null,
  upper: string | null,
): string | undefined {
  let best: string | undefined;
  let previous = lower;
  const consider = (next: string | null): void => {
    const candidate = keyBetween(previous, next);
    if (candidate.ok && (best === undefined || candidate.value.length < best.length))
      best = candidate.value;
    previous = next;
  };
  for (const { order } of siblings) {
    if (previous !== null && order <= previous) continue;
    if (upper !== null && order >= upper) break;
    consider(order);
  }
  consider(upper);
  return best;
}

/** Space the keys in a balanced traversal so repeated inserts do not crowd one end. */
function rebalance(
  siblings: readonly SceneNode[],
  index: number,
  placement: Placement,
): readonly Op[] {
  const ordered = [...siblings.slice(0, index), undefined, ...siblings.slice(index)];
  const ops: Op[] = [];
  const spread = (from: number, to: number, lower: string | null, upper: string | null): void => {
    if (from >= to) return;
    const middle = Math.floor((from + to) / 2);
    const candidate = keyBetween(lower, upper);
    if (!candidate.ok) throw new Error("Could not rebalance order keys");
    const key = candidate.value;
    const sibling = ordered[middle];
    spread(from, middle, lower, key);
    if (!sibling) {
      ops.push(withOrder(placement, key));
    } else if (sibling.order !== key) {
      // The housekeeping changes only the key. Preserve the lock in the same atomic commit.
      if (sibling.locked) ops.push({ op: "node.lock", id: sibling.id, locked: false });
      ops.push({ op: "node.place", id: sibling.id, parentId: sibling.parentId, order: key });
      if (sibling.locked) ops.push({ op: "node.lock", id: sibling.id, locked: true });
    }
    spread(middle + 1, to, key, upper);
  };
  spread(0, ordered.length, null, null);
  return ops;
}

function resolvePlacement(nodes: ReadonlyMap<Id, SceneNode>, op: Placement): readonly Op[] {
  const target = op.op === "node.add" ? op.node : op;
  const between = op.op === "node.place" ? op.between : undefined;
  const previous = nodes.get(target.id);
  if (
    !between &&
    target.order.length <= MAX_ORDER_LENGTH &&
    (op.op === "node.add" ||
      (previous?.parentId === target.parentId && previous.order === target.order))
  )
    return [op];

  const siblings = [...nodes.values()]
    .filter((node) => node.id !== target.id && node.parentId === target.parentId)
    .sort(compareOrder);
  const occupied = siblings.some((node) => node.order === target.order);
  let index = firstGreater(siblings, target);
  let lower = siblings[index - 1]?.order ?? null;
  let upper = siblings[index]?.order ?? null;
  let proposed = !occupied;
  if (between) {
    const after = siblings.findIndex(({ id }) => id === between.after);
    const before = siblings.findIndex(({ id }) => id === between.before);
    if ((between.after !== null && after < 0) || (between.before !== null && before < 0)) {
      index = siblings.length;
      lower = siblings.at(-1)?.order ?? null;
      upper = null;
      proposed = false;
    } else {
      index = after + 1;
      lower = siblings[after]?.order ?? null;
      upper = siblings[before]?.order ?? null;
      proposed &&=
        (lower === null || target.order > lower) && (upper === null || target.order < upper);
    }
  }
  const chosen = proposed ? target.order : freeKey(siblings, lower, upper);
  if (chosen === undefined || chosen.length > MAX_ORDER_LENGTH)
    return rebalance(siblings, index, op);
  return [chosen === target.order ? op : withOrder(op, chosen)];
}

/** R-11. Resolve placements against the preceding operations of the same transaction. */
export function normalizeOrderKeys(scene: Scene, source: readonly Op[]): readonly Op[] {
  if (!source.some(({ op }) => op === "node.add" || op === "node.place")) return source;
  const nodes = new Map(scene.nodes.map((node) => [node.id, node]));
  const normalized: Op[] = [];
  let changed = false;
  for (const op of source) {
    const resolved =
      op.op === "node.add" || op.op === "node.place" ? resolvePlacement(nodes, op) : [op];
    changed ||= resolved.length !== 1 || resolved[0] !== op;
    for (const entry of resolved) {
      if (entry.op === "node.add") {
        nodes.set(entry.node.id, entry.node);
      } else if (entry.op === "node.place" || entry.op === "node.lock") {
        const node = nodes.get(entry.id);
        if (node) {
          nodes.set(
            entry.id,
            entry.op === "node.place"
              ? { ...node, parentId: entry.parentId, order: entry.order }
              : { ...node, locked: entry.locked },
          );
        }
      } else if (entry.op === "node.remove") nodes.delete(entry.id);
      normalized.push(entry);
    }
  }
  return changed ? normalized : source;
}
