export { kanbanShapes } from "./shapes";
export { createKanbanRules } from "./rules";
export type { KanbanRulesOptions } from "./rules";

export const KANBAN_MANIFEST = {
  id: "blanco.kanban",
  version: "1.0.0",
  sdkMajor: 1,
  shapeTypes: ["blanco.kanban.board", "blanco.kanban.column", "blanco.kanban.card"],
  commands: ["blanco.kanban.move"],
  requires: [],
  optional: ["presence", "richTextMerge", "comments"],
} as const;
