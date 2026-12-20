import type { Editor } from "@blanco/editor";
import type { JsonValue } from "@blanco/model";

interface GroupAction {
  id: "core.group.create" | "core.group.dissolve";
  label: "Group" | "Ungroup";
  input: JsonValue;
}

/** All three desktop menus and their shortcuts use the same availability and input. */
export function groupAction(editor: Editor, writable: boolean): GroupAction | undefined {
  if (!writable) return;
  const ids = editor.view().selection;
  const [id] = ids;
  let action: GroupAction;
  if (ids.length >= 2)
    action = { id: "core.group.create", label: "Group", input: { ids: [...ids] } };
  else if (
    ids.length === 1 &&
    id !== undefined &&
    editor.session.snapshot().scene.nodes.some((n) => n.id === id && n.type === "core.group")
  )
    action = { id: "core.group.dissolve", label: "Ungroup", input: { id } };
  else return;
  return editor.availability(action.id, action.input).available ? action : undefined;
}
