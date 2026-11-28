import type { Editor } from "@blanco/editor";
import { compareOrder, type Id, type JsonValue, type Scene, type SceneNode } from "@blanco/model";

export const PARTICIPANT = "blanco.sequence.participant";
export const ACTIVATION = "blanco.sequence.activation";
export const FRAGMENT = "blanco.sequence.fragment";
export const EVENT = "blanco.sequence.event";
export const REORDER = "blanco.sequence.reorder";
export const INSPECTABLE_TYPES: readonly string[] = [PARTICIPANT, FRAGMENT, EVENT];

export function participantsOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes
    .filter((n) => n.type === PARTICIPANT)
    .sort((a, b) => a.pose.x - b.pose.x || compareOrder(a, b));
}

export function fragmentsOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes.filter((n) => n.type === FRAGMENT).sort(compareOrder);
}

export function timelineChildren(scene: Scene): ReadonlyMap<Id | null, readonly SceneNode[]> {
  const groups = new Map<Id | null, SceneNode[]>();
  for (const node of scene.nodes) {
    if (node.type !== EVENT && node.type !== FRAGMENT) continue;
    const group = groups.get(node.parentId);
    if (group) group.push(node);
    else groups.set(node.parentId, [node]);
  }
  for (const group of groups.values()) group.sort(compareOrder);
  return groups;
}

export function eventsOf(scene: Scene): readonly SceneNode[] {
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  function path(node: SceneNode): readonly SceneNode[] {
    const parent = node.parentId === null ? undefined : byId.get(node.parentId);
    return parent ? [...path(parent), node] : [node];
  }
  return scene.nodes
    .filter((node) => node.type === EVENT)
    .map((node) => ({ node, path: path(node) }))
    .sort((a, b) => {
      for (const [index, entry] of a.path.entries()) {
        const other = b.path[index];
        if (!other) break;
        const order = compareOrder(entry, other);
        if (order !== 0) return order;
      }
      return a.path.length - b.path.length;
    })
    .map(({ node }) => node);
}

export function participantName(scene: Scene, id: unknown): string {
  if (typeof id !== "string" || !id) return "Unassigned";
  const node = scene.nodes.find((n) => n.id === id && n.type === PARTICIPANT);
  return node?.texts["name"] ?? id;
}

export function eventLabel(node: SceneNode): string {
  return node.texts["label"] ?? "message";
}

export function eventKind(node: SceneNode): "sync" | "async" | "return" {
  const k = node.props["kind"];
  return k === "async" || k === "return" ? k : "sync";
}

export function fragmentTitle(node: SceneNode): string {
  const kind = typeof node.props["kind"] === "string" ? node.props["kind"] : "alt";
  return node.texts["title"] ?? kind;
}

export function fieldInput(id: Id, path: readonly string[], value: JsonValue): JsonValue {
  return { target: "node", id, path: [...path], value };
}

export type TimelinePosition =
  { readonly at: "first" | "last" } | { readonly at: "before" | "after"; readonly id: Id };

export function reorderInput(
  eventId: Id,
  fragmentId: Id | null,
  position: TimelinePosition,
): JsonValue {
  return { eventId, fragmentId, position: { ...position } };
}

export function canEdit(editor: Editor, id: Id): boolean {
  const kind = editor.session.status().kind;
  return (
    kind !== "opening" &&
    kind !== "closed" &&
    editor.availability("core.field.set", fieldInput(id, ["kind"], "sync")).available
  );
}
