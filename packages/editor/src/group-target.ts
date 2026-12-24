import type { Id, SceneEdge, SceneNode } from "@blanco/model";

/** A closed group is selected as a unit. Sections alone do not mask their children. */
export function groupTarget(nodes: readonly SceneNode[], hit: Id, entered: readonly Id[]): Id {
  let node = nodes.find((n) => n.id === hit);
  let target = hit;
  while (node?.parentId) {
    if (entered.includes(node.parentId)) break;
    const parentId = node.parentId;
    node = nodes.find((n) => n.id === parentId);
    if (node?.type === "core.group") target = node.id;
  }
  return target;
}

/** A section is transparent to pointer selection. Enter its group with the full ancestry. */
export function enterPath(
  nodes: readonly SceneNode[],
  id: Id,
  entered: readonly Id[],
): readonly Id[] | undefined {
  const target = nodes.find((n) => n.id === id);
  if (!target) return;
  if (target.parentId === (entered.at(-1) ?? null)) return [...entered, id];
  if (target.type !== "core.group") return;
  const path = [id];
  let parentId = target.parentId;
  while (parentId) {
    const parent = nodes.find((n) => n.id === parentId);
    if (!parent || (parent.type !== "core.section" && !entered.includes(parent.id))) return;
    path.push(parent.id);
    parentId = parent.parentId;
  }
  return path.reverse();
}

function trimTrailingSections(nodes: readonly SceneNode[], path: readonly Id[]): readonly Id[] {
  let end = path.length;
  while (end > 0 && nodes.find((n) => n.id === path[end - 1])?.type === "core.section") {
    end--;
  }
  return end === path.length ? path : path.slice(0, end);
}

/** Return to the deepest entered container enclosing `hit` (empty canvas returns root `[]`). */
export function exitPath(
  nodes: readonly SceneNode[],
  edges: readonly SceneEdge[],
  hit: Id | undefined,
  entered: readonly Id[],
): readonly Id[] {
  if (entered.length === 0) return entered;
  if (hit === undefined) return [];
  function enclosingPath(node: SceneNode | undefined): readonly Id[] {
    const ancestors = new Set<Id>();
    while (node) {
      ancestors.add(node.id);
      const parentId = node.parentId;
      node = parentId ? nodes.find((item) => item.id === parentId) : undefined;
    }
    const outside = entered.findIndex((id) => !ancestors.has(id));
    return outside < 0 ? entered : entered.slice(0, outside);
  }

  const hitNode = nodes.find((node) => node.id === hit);
  if (hitNode) {
    const path = enclosingPath(nodes.find((node) => node.id === hitNode.parentId));
    return path === entered ? entered : trimTrailingSections(nodes, path);
  }
  const edge = edges.find((item) => item.id === hit);
  if (edge?.a.kind !== "bound" || edge.b.kind !== "bound") return [];
  const { a, b } = edge;
  const first = enclosingPath(nodes.find((node) => node.id === a.target));
  const second = enclosingPath(nodes.find((node) => node.id === b.target));
  return first.length <= second.length ? first : second;
}

/** Leave one entered group level; sections crossed by `enterPath` do not count as levels. */
export function exitGroupPath(nodes: readonly SceneNode[], entered: readonly Id[]): readonly Id[] {
  if (entered.length === 0) return entered;
  const parent = entered.slice(0, -1);
  return nodes.find((node) => node.id === entered.at(-1))?.type === "core.group"
    ? trimTrailingSections(nodes, parent)
    : parent;
}
