import { applyConnectorStyle, commonConnectorValue } from "./connector-style";
import { editableNode, EDIT_TEXT_ID } from "./canvas-editing";
import type { Editor } from "@blanco/editor";
import type { JsonValue, Problem } from "@blanco/model";
import { BOARD_KEYMAP, selectionKeys } from "./board-shortcuts";
import type { PaletteEntry } from "./palette-ranking";

export function selectionCommands(
  editor: Editor,
  writable: boolean,
  fail: (problem: Problem) => void,
): PaletteEntry[] {
  const selection = () => [...editor.view().selection];
  const ids = selection();
  const locked =
    ids.length > 0 &&
    ids.every((id) => editor.session.snapshot().scene.nodes.find((n) => n.id === id)?.locked);
  const rows: PaletteEntry[] = [];
  const add = (
    label: string,
    command: string,
    input: () => JsonValue,
    key?: string,
    variant?: string,
  ): void => {
    rows.push({
      id: variant ? command + ":" + variant : (key ?? command),
      label,
      available: writable && ids.length > 0 && editor.availability(command, input()).available,
      shortcut: BOARD_KEYMAP.find((k) => k.id === key)?.key,
      run: () => {
        const args = input();
        const result = editor.execute(command, args, "menu");
        if (!result.ok) fail(result.problem);
        else if (result.value.receipt)
          void result.value.receipt.settled.then((r) => {
            if (!r.ok) fail(r.problem);
          });
      },
    });
  };
  for (const mode of ["left", "center", "right", "top", "middle", "bottom"])
    add("Align " + mode, "core.arrange.align", () => ({ ids: selection(), mode }), undefined, mode);
  for (const mode of ["horizontal", "vertical"])
    add(
      "Distribute " + mode + "ly",
      "core.arrange.distribute",
      () => ({ ids: selection(), mode }),
      undefined,
      mode,
    );
  for (const [direction, label] of selectionKeys)
    add(
      label,
      direction === "grow" || direction === "shrink" ? "core.node.stepSize" : "core.arrange.order",
      () => ({ ids: selection(), direction }),
      direction,
    );
  add("Duplicate", "core.node.duplicate", () => ({ ids: selection() }), "duplicate");
  add(locked ? "Unlock" : "Lock", "core.lock.set", () => ({ ids: selection(), locked: !locked }));
  add("Delete", "core.node.delete", () => ({ ids: selection() }), "delete");
  const { nodes } = editor.session.snapshot().scene;
  const target = ids.length === 1 ? nodes.find((n) => n.id === ids[0]) : undefined;
  if (target) {
    if (editableNode(nodes, target.id))
      add("Edit text", EDIT_TEXT_ID, () => selection()[0] ?? "", "edit-object");
  }
  const connectors = editor.session
    .snapshot()
    .scene.edges.filter(
      (edge) => ids.includes(edge.id) && edge.type === "core.connector" && edge.v === 1,
    );
  if (writable && connectors.length > 0 && connectors.length === ids.length) {
    for (const [field, label] of [
      ["startArrow", "Toggle start arrow"],
      ["endArrow", "Toggle end arrow"],
    ] as const) {
      rows.push({
        id: "connector." + field,
        label,
        available: true,
        run: () =>
          applyConnectorStyle(
            editor,
            connectors,
            field,
            commonConnectorValue(connectors, field) === "arrow" ? "none" : "arrow",
            fail,
          ),
      });
    }
  }
  return rows;
}
