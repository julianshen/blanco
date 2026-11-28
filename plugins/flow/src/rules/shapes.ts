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

/** [draft] An omitted role and null both represent an unassigned role. */
function roleIssues(node: SceneNode): FieldIssue[] {
  const role = node.props["responsibleRole"];
  return role === undefined || isStringOrNull(role)
    ? []
    : [issue(["props", "responsibleRole"], "responsibleRole must be a string or null")];
}

const writable: FieldAccess = "writable";

function stepShape(type: string, label: string): ShapeDefinition {
  return {
    type,
    v: 1,
    defaults: () => ({
      pose: { x: 0, y: 0, w: 160, h: 72, r: 0 },
      props: { laneId: null },
      texts: { label },
    }),
    validate(node) {
      const issues = roleIssues(node);
      if (!isString(node.texts["label"]))
        issues.push(issue(["texts", "label"], "label must be string"));
      if (!isStringOrNull(node.props["laneId"]))
        issues.push(issue(["props", "laneId"], "laneId must be string|null"));
      return issues;
    },
    migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
    geometry: {
      bounds: (node: SceneNode): SceneNode["pose"] => ({
        x: 0,
        y: 0,
        w: node.pose.w,
        h: node.pose.h,
        r: 0,
      }),
      hitTest: (node: SceneNode, local: { x: number; y: number }, tolerance: number): boolean =>
        local.x >= -tolerance &&
        local.x <= node.pose.w + tolerance &&
        local.y >= -tolerance &&
        local.y <= node.pose.h + tolerance,
      ports: (node: SceneNode) => [
        { id: "in", at: { x: node.pose.w / 2, y: 0 }, accepts: "in" as const },
        { id: "out", at: { x: node.pose.w / 2, y: node.pose.h }, accepts: "out" as const },
      ],
    },
    accessibleName: (node) => `${label}: ${node.texts["label"] ?? ""}`,
    fieldAccess: () => writable,
  };
}

const rectGeometry = {
  bounds: (node: SceneNode): SceneNode["pose"] => ({
    x: 0,
    y: 0,
    w: node.pose.w,
    h: node.pose.h,
    r: 0,
  }),
  hitTest: (node: SceneNode, local: { x: number; y: number }, tolerance: number): boolean =>
    local.x >= -tolerance &&
    local.x <= node.pose.w + tolerance &&
    local.y >= -tolerance &&
    local.y <= node.pose.h + tolerance,
  ports: (): [] => [],
};

export const laneShape: ShapeDefinition = {
  type: "blanco.flow.lane",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 800, h: 160, r: 0 },
    props: {},
    texts: { title: "Lane" },
  }),
  validate(node) {
    const issues = roleIssues(node);
    if (!isString(node.texts["title"]))
      issues.push(issue(["texts", "title"], "title must be string"));
    return issues;
  },
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry,
  accessibleName: (node) => `Lane: ${node.texts["title"] ?? ""}`,
  fieldAccess: () => writable,
};

export const activityShape = stepShape("blanco.flow.activity", "Activity");
export const decisionShape = stepShape("blanco.flow.decision", "Decision");
export const endShape = stepShape("blanco.flow.end", "End");

export const flowEdgeShape: ShapeDefinition = {
  type: "blanco.flow.edge",
  v: 1,
  defaults: () => ({ pose: { x: 0, y: 0, w: 0, h: 0, r: 0 }, props: {}, texts: {} }),
  validate: () => [],
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry,
  accessibleName: () => "Flow edge",
  fieldAccess: () => writable,
};

export const flowShapes: readonly ShapeDefinition[] = [
  laneShape,
  activityShape,
  decisionShape,
  endShape,
];
