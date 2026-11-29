import type { CommandDefinition } from "@blanco/editor";
import type { Cleanup, Result } from "@blanco/model";
import type { PresentationPlugin } from "@blanco/react";
import { KANBAN_MANIFEST, createKanbanRules, kanbanShapes, type KanbanRulesOptions } from "./rules";
import { BOARD, CARD, COLUMN, MOVE } from "./kanban-data";
import { KanbanBoardView, KanbanCardView, KanbanColumnView } from "./views";
import { KanbanCardInspector } from "./inspector";
import { paintKanbanBoard, paintKanbanCard, paintKanbanColumn } from "./painters";

export { KanbanBoardSurface } from "./board-surface";
export { KanbanCardInspector } from "./inspector";
export { createCardFocusRegistry, KanbanFocusProvider } from "./focus-targets";

function register(operations: readonly (() => Result<Cleanup>)[]): Result<Cleanup> {
  const cleanups: Cleanup[] = [];
  const dispose = (): void => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  };
  for (const operation of operations) {
    const result = operation();
    if (!result.ok) {
      dispose();
      return result;
    }
    cleanups.push(result.value);
  }
  return { ok: true, value: dispose };
}

const move: CommandDefinition = {
  id: MOVE,
  describe: () => "Move card",
  availability({ session }, input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return { available: false, reason: "Choose a card and a column" };
    }
    const nodes = session.snapshot().scene.nodes;
    if (!nodes.some((node) => node.id === input["cardId"] && node.type === CARD))
      return { available: false, reason: "The card is unavailable" };
    if (!nodes.some((node) => node.id === input["columnId"] && node.type === COLUMN))
      return { available: false, reason: "The destination column is unavailable" };
    return { available: true };
  },
  run({ session }, input) {
    const result = session.submit([{ op: "domain.run", command: MOVE, input }], {
      description: "Move card",
    });
    return result.ok
      ? { ok: true, value: { affected: result.value.affected, receipt: result.value } }
      : result;
  },
};

/** U-03 with the domain rules enforced by the session's transaction pipeline. */
export function createKanbanPlugin(
  options: KanbanRulesOptions = { hardWip: false },
): PresentationPlugin {
  const rules = createKanbanRules(options);
  return {
    manifest: KANBAN_MANIFEST,
    activate(registry) {
      return register([
        ...kanbanShapes.map((shape) => () => registry.registerShape(shape)),
        () => registry.registerRules(rules),
        () => registry.registerCommand(move),
        () => registry.registerPainter(BOARD, paintKanbanBoard),
        () => registry.registerPainter(COLUMN, paintKanbanColumn),
        () => registry.registerPainter(CARD, paintKanbanCard),
      ]);
    },
    present(registry) {
      return register([
        () => registry.registerView(BOARD, KanbanBoardView),
        () => registry.registerView(COLUMN, KanbanColumnView),
        () => registry.registerView(CARD, KanbanCardView),
        () =>
          registry.registerPanel("blanco.kanban.card-properties", {
            title: "Card properties",
            appliesTo: (selection) => selection.length === 1 && selection[0]?.type === CARD,
            sidebar: KanbanCardInspector,
            sheet: KanbanCardInspector,
          }),
      ]);
    },
  };
}

export const kanbanPlugin: PresentationPlugin = createKanbanPlugin();
