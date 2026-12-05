import type { SceneNode } from "@blanco/model";
import type { FieldAccess, FieldIssue, ShapeDefinition } from "@blanco/rules";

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

export const departmentShape: ShapeDefinition = {
  type: "blanco.org.department",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 240, h: 120, r: 0 },
    props: {},
    texts: { name: "Department" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["name"])) issues.push(issue(["texts", "name"], "name must be string"));
    return issues;
  },
  migrateOne(node, from) {
    return { ok: true, value: { ...node, v: from + 1 } };
  },
  geometry: rectGeometry,
  accessibleName: (node) => `Department: ${node.texts["name"] ?? ""}`,
  fieldAccess: () => writable,
};

export const personShape: ShapeDefinition = {
  type: "blanco.org.person",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 180, h: 72, r: 0 },
    props: {},
    texts: { name: "Person" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["name"])) issues.push(issue(["texts", "name"], "name must be string"));
    return issues;
  },
  migrateOne(node, from) {
    return { ok: true, value: { ...node, v: from + 1 } };
  },
  geometry: rectGeometry,
  accessibleName: (node) => `Person: ${node.texts["name"] ?? ""}`,
  fieldAccess: () => writable,
};

export const positionShape: ShapeDefinition = {
  type: "blanco.org.position",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 220, h: 96, r: 0 },
    props: {
      managerId: null,
      personId: null,
      departmentId: null,
    },
    texts: { title: "Position" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["title"]))
      issues.push(issue(["texts", "title"], "title must be string"));
    const p = node.props;
    if (!isStringOrNull(p["managerId"]))
      issues.push(issue(["props", "managerId"], "managerId must be string or null"));
    if (!isStringOrNull(p["personId"]))
      issues.push(issue(["props", "personId"], "personId must be string or null"));
    if (!isStringOrNull(p["departmentId"]))
      issues.push(issue(["props", "departmentId"], "departmentId must be string or null"));
    return issues;
  },
  migrateOne(node, from) {
    return { ok: true, value: { ...node, v: from + 1 } };
  },
  geometry: rectGeometry,
  accessibleName: (node) => `Position: ${node.texts["title"] ?? ""}`,
  fieldAccess: (path) => (path[0] === "managerId" ? "command-only" : writable),
};

export const orgShapes: readonly ShapeDefinition[] = [departmentShape, personShape, positionShape];
