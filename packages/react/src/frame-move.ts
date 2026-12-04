import type { Availability, Editor } from "@blanco/editor";
import type { Id, SceneNode } from "@blanco/model";

export const MOVE_TO_FRAME = "core.node.moveToFrame";

export function frameTargets(
  nodes: readonly SceneNode[],
  subject: SceneNode,
): readonly SceneNode[] {
  return nodes.filter(
    (node) =>
      node.type === "core.section" &&
      node.v === 1 &&
      node.id !== subject.id &&
      node.id !== subject.parentId,
  );
}

export function frameMove(
  editor: Editor,
  id: Id,
  parent: Id,
): {
  readonly input: { readonly id: Id; readonly parent: Id };
  readonly availability: Availability;
} {
  const input = { id, parent };
  return { input, availability: editor.availability(MOVE_TO_FRAME, input) };
}
