import { applyTransform } from "@blanco/geometry";
import {
  compareOrder,
  type Id,
  type Point,
  type Scene,
  type SceneEdge,
  type SceneNode,
} from "@blanco/model";
import type { PresentationCursor } from "./contracts";
import { CommandError, world } from "./object-command-data";

export interface SectionGroup {
  readonly section: SceneNode | null;
  readonly objects: readonly (SceneNode | SceneEdge)[];
}

export function sectionPosition(scene: Scene, node: SceneNode): Point {
  try {
    return applyTransform(world(scene, node.id), { x: 0, y: 0 });
  } catch (error) {
    if (error instanceof CommandError) return { x: node.pose.x, y: node.pose.y };
    throw error;
  }
}

export function orderedSections(scene: Scene): readonly SceneNode[] {
  return scene.nodes
    .filter((node) => node.type === "core.section" && node.v === 1)
    .map((node) => ({ node, position: sectionPosition(scene, node) }))
    .sort(
      (a, b) =>
        a.position.y - b.position.y ||
        a.position.x - b.position.x ||
        (a.node.id < b.node.id ? -1 : Number(a.node.id > b.node.id)),
    )
    .map(({ node }) => node);
}

/** Section membership follows the nearest section ancestor. Links can span sections. */
export function sectionGroups(scene: Scene): readonly SectionGroup[] {
  const sections = orderedSections(scene);
  const buckets = new Map<Id | null, (SceneNode | SceneEdge)[]>(sections.map(({ id }) => [id, []]));
  const outside: (SceneNode | SceneEdge)[] = [];
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  const nearest = (start: Id | null): Id | null => {
    const seen = new Set<Id>();
    let id = start;
    while (id !== null && !seen.has(id)) {
      if (buckets.has(id)) return id;
      seen.add(id);
      id = byId.get(id)?.parentId ?? null;
    }
    return null;
  };
  const add = (object: SceneNode | SceneEdge, id: Id | null): void => {
    (buckets.get(id) ?? outside).push(object);
  };
  for (const node of scene.nodes) {
    if (!buckets.has(node.id)) add(node, nearest(node.parentId));
  }
  for (const edge of scene.edges) {
    const a = edge.a.kind === "bound" ? nearest(edge.a.target) : null;
    const b = edge.b.kind === "bound" ? nearest(edge.b.target) : null;
    add(edge, a === b ? a : null);
  }
  return [
    ...sections.map((section) => ({
      section,
      objects: (buckets.get(section.id) ?? []).sort(compareOrder),
    })),
    ...(outside.length ? [{ section: null, objects: outside.sort(compareOrder) }] : []),
  ];
}

/** Keep the current ID when it survives. When deleted, prefer its next surviving neighbour. */
export function reconcilePresentation(
  cursor: PresentationCursor,
  order: readonly Id[],
): PresentationCursor | null {
  const live = new Set(order);
  const index = cursor.order.indexOf(cursor.id);
  const id = live.has(cursor.id)
    ? cursor.id
    : (cursor.order.slice(index + 1).find((next) => live.has(next)) ??
      cursor.order
        .slice(0, index)
        .reverse()
        .find((prior) => live.has(prior)) ??
      order[0]);
  return id === undefined ? null : { ...cursor, id, order };
}
