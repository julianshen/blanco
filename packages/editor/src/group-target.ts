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
