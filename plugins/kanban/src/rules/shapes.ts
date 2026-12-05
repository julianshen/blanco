import type { SceneNode } from "@blanco/model";
import type { FieldAccess, FieldIssue, ShapeDefinition } from "@blanco/rules";

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function isString(v: unknown): v is string {
  return typeof v === "string";
}
function isStringOrNull(v: unknown): v is string | null {
  return v === null || typeof v === "string";
}
function issue(path: readonly string[], message: string): FieldIssue {
  return { path, message };
}

const rectGeometry = {
  bounds: (node: SceneNode): SceneNode["pose"] => ({ ...node.pose, x: 0, y: 0, r: 0 }),
  hitTest: (node: SceneNode, local: { x: number; y: number }, tolerance: number): boolean =>
    local.x >= -tolerance &&
    local.x <= node.pose.w + tolerance &&
    local.y >= -tolerance &&
    local.y <= node.pose.h + tolerance,
  ports: (): [] => [],
};

const writable: FieldAccess = "writable";

export const boardShape: ShapeDefinition = {
  type: "blanco.kanban.board",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 760, h: 320, r: 0 },
    props: {},
    texts: { title: "Board" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["title"]))
      issues.push(issue(["texts", "title"], "title must be string"));
    return issues;
  },
  migrateOne(node, from) {
    return { ok: true, value: { ...node, v: from + 1 } };
  },
  geometry: rectGeometry,
  accessibleName: (node) => `Kanban board: ${node.texts["title"] ?? ""}`,
  fieldAccess: () => writable,
};

export const columnShape: ShapeDefinition = {
  type: "blanco.kanban.column",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 240, h: 280, r: 0 },
    props: { wipLimit: null },
    texts: { title: "Column" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["title"]))
      issues.push(issue(["texts", "title"], "title must be string"));
    const wip = node.props["wipLimit"];
    if (!(wip === null || (typeof wip === "number" && Number.isInteger(wip) && wip >= 0)))
      issues.push(issue(["props", "wipLimit"], "wipLimit must be non-negative integer or null"));
    return issues;
  },
  migrateOne(node, from) {
    return { ok: true, value: { ...node, v: from + 1 } };
  },
  geometry: rectGeometry,
  accessibleName: (node) => `Kanban column: ${node.texts["title"] ?? ""}`,
  fieldAccess: () => writable,
};

function validChecklist(value: unknown): boolean {
  if (!isRecord(value)) return false;
  for (const [itemId, item] of Object.entries(value)) {
    if (!itemId) return false;
    if (!isRecord(item)) return false;
    if (!isString(item["text"])) return false;
    if (typeof item["done"] !== "boolean") return false;
    if (!isString(item["order"])) return false;
  }
  return true;
}

export const cardShape: ShapeDefinition = {
  type: "blanco.kanban.card",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 216, h: 64, r: 0 },
    props: {
      taskId: "",
      assignee: null,
      deadline: null,
      tags: [],
      checklist: {},
    },
    texts: { title: "Card", acceptance: "" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["title"]))
      issues.push(issue(["texts", "title"], "title must be string"));
    if (!isString(node.texts["acceptance"]))
      issues.push(issue(["texts", "acceptance"], "acceptance must be string"));
    const p = node.props;
    if (!isString(p["taskId"])) issues.push(issue(["props", "taskId"], "taskId must be string"));
    if (!isStringOrNull(p["assignee"]))
      issues.push(issue(["props", "assignee"], "assignee must be string or null"));
    if (!isStringOrNull(p["deadline"]))
      issues.push(issue(["props", "deadline"], "deadline must be string or null"));
    const tags = p["tags"];
    if (!Array.isArray(tags) || !tags.every(isString))
      issues.push(issue(["props", "tags"], "tags must be string[]"));
    if (!validChecklist(p["checklist"]))
      issues.push(issue(["props", "checklist"], "checklist must be keyed by stable item id"));
    return issues;
  },
  migrateOne(node, from) {
    return { ok: true, value: { ...node, v: from + 1 } };
  },
  geometry: rectGeometry,
  accessibleName: (node) => `Kanban card: ${node.texts["title"] ?? ""}`,
  displayId: (node) => {
    const taskId = node.props["taskId"];
    return typeof taskId === "string" && taskId.trim() !== "" ? taskId.trim() : undefined;
  },
  fieldAccess: () => writable,
};

export const kanbanShapes: readonly ShapeDefinition[] = [boardShape, columnShape, cardShape];
