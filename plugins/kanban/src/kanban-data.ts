import { compareOrder, type Id, type JsonValue, type Scene, type SceneNode } from "@blanco/model";
import type { Editor } from "@blanco/editor";

export const BOARD = "blanco.kanban.board";
export const COLUMN = "blanco.kanban.column";
export const CARD = "blanco.kanban.card";
export const MOVE = "blanco.kanban.move";

export type Position =
  { readonly at: "first" | "last" } | { readonly at: "before"; readonly id: Id };
export interface Destination {
  readonly columnId: Id;
  readonly position: Position;
}

export function children(scene: Scene, parentId: Id, type: string): readonly SceneNode[] {
  return scene.nodes
    .filter((node) => node.parentId === parentId && node.type === type)
    .sort(compareOrder);
}

export function stringProp(node: SceneNode, field: string): string {
  const value = node.props[field];
  return typeof value === "string" ? value : "";
}

export function tagsOf(node: SceneNode): string[] {
  const value = node.props["tags"];
  return Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === "string") : [];
}

export function fieldInput(
  id: Id,
  path: string[],
  value: string | string[] | boolean | null,
): JsonValue {
  return { target: "node", id, path, value };
}

export function canEdit(editor: Editor, id: Id): boolean {
  const kind = editor.session.status().kind;
  return (
    kind !== "opening" &&
    kind !== "closed" &&
    editor.availability("core.field.set", fieldInput(id, ["assignee"], null)).available
  );
}

export function moveInput(cardId: Id, { columnId, position }: Destination): JsonValue {
  return { cardId, columnId, position: { ...position } };
}

export function unchangedPlacement(
  scene: Scene,
  card: SceneNode,
  destination: Destination,
): boolean {
  if (card.parentId !== destination.columnId) return false;
  const siblings = children(scene, destination.columnId, CARD);
  const index = siblings.findIndex((node) => node.id === card.id);
  const { position } = destination;
  if (position.at === "first") return index === 0;
  if (position.at === "last") return index === siblings.length - 1;
  return "id" in position && siblings[index + 1]?.id === position.id;
}
