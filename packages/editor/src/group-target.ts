import type { Id, SceneNode } from "@blanco/model";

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
  hit: Id | undefined,
  entered: readonly Id[],
): readonly Id[] {
  if (entered.length === 0) return entered;
  if (hit === undefined) return [];
  const ancestors = new Set<Id>();
  let node = nodes.find((n) => n.id === hit);
  while (node?.parentId) {
    ancestors.add(node.parentId);
    const parentId = node.parentId;
    node = nodes.find((n) => n.id === parentId);
  }
  let end = 0;
  while (end < entered.length) {
    const entry = entered[end];
    if (entry === undefined || !ancestors.has(entry)) break;
    end++;
  }
  return end === entered.length ? entered : trimTrailingSections(nodes, entered.slice(0, end));
}

/** Leave one entered group level; sections crossed by `enterPath` do not count as levels. */
export function exitGroupPath(nodes: readonly SceneNode[], entered: readonly Id[]): readonly Id[] {
  if (entered.length === 0) return entered;
  const parent = entered.slice(0, -1);
  return nodes.find((node) => node.id === entered.at(-1))?.type === "core.group"
    ? trimTrailingSections(nodes, parent)
    : parent;
}
