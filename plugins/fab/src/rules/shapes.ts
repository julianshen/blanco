import type { SceneNode } from "@blanco/model";
import type { FieldAccess, FieldIssue, ShapeDefinition } from "@blanco/rules";

function isString(v: unknown): v is string {
  return typeof v === "string";
}

function isStringOrNull(v: unknown): v is string | null {
  return v === null || typeof v === "string";
}

function isUnit(v: unknown): v is "mm" | "m" | "in" | "ft" {
  return v === "mm" || v === "m" || v === "in" || v === "ft";
}

function isNonNegativeNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

function issue(path: readonly string[], message: string): FieldIssue {
  return { path, message };
}

const writable: FieldAccess = "writable";

function rectGeometry() {
  return {
    bounds: (node: SceneNode): SceneNode["pose"] => ({ ...node.pose, x: 0, y: 0, r: 0 }),
    hitTest: (node: SceneNode, local: { x: number; y: number }, tolerance: number): boolean =>
      local.x >= -tolerance &&
      local.x <= node.pose.w + tolerance &&
      local.y >= -tolerance &&
      local.y <= node.pose.h + tolerance,
    ports: (): [] => [],
  };
}

/** [draft] Plan / site version node with scale and model units. */
export const planShape: ShapeDefinition = {
  type: "blanco.fab.plan",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 1200, h: 800, r: 0 },
    props: { unit: "mm", scale: 1, planVersion: "1", sourcePlanId: null },
    texts: { name: "Plan A" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["name"]))
      issues.push(issue(["texts", "name"], "name must be a string"));
    const p = node.props;
    if (!isUnit(p["unit"])) issues.push(issue(["props", "unit"], "unit must be mm, m, in, or ft"));
    if (!(typeof p["scale"] === "number" && Number.isFinite(p["scale"]) && p["scale"] > 0))
      issues.push(issue(["props", "scale"], "scale must be a positive finite number"));
    if (!isString(p["planVersion"]))
      issues.push(issue(["props", "planVersion"], "planVersion must be a string"));
    if (!isStringOrNull(p["sourcePlanId"]))
      issues.push(issue(["props", "sourcePlanId"], "sourcePlanId must be string or null"));
    return issues;
  },
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry(),
  accessibleName: (node) => `Fab plan: ${node.texts["name"] ?? ""}`,
  fieldAccess: () => writable,
};

/** [draft] Process area within a fab plan. */
export const areaShape: ShapeDefinition = {
  type: "blanco.fab.area",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 400, h: 300, r: 0 },
    props: { planId: "", sourceId: null },
    texts: { name: "Process Area" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["name"]))
      issues.push(issue(["texts", "name"], "name must be a string"));
    const p = node.props;
    if (!isString(p["planId"])) issues.push(issue(["props", "planId"], "planId must be a string"));
    if (!isStringOrNull(p["sourceId"]))
      issues.push(issue(["props", "sourceId"], "sourceId must be string or null"));
    return issues;
  },
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry(),
  accessibleName: (node) => `Process area: ${node.texts["name"] ?? ""}`,
  fieldAccess: () => writable,
};

/** [draft] Equipment footprint and maintenance clearance envelope in model units. */
export const equipmentShape: ShapeDefinition = {
  type: "blanco.fab.equipment",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 100, h: 60, r: 0 },
    props: { planId: "", unit: "mm", clearance: 0, sourceId: null },
    texts: { name: "Equipment" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["name"]))
      issues.push(issue(["texts", "name"], "name must be a string"));
    const p = node.props;
    if (!isString(p["planId"])) issues.push(issue(["props", "planId"], "planId must be a string"));
    if (!isUnit(p["unit"])) issues.push(issue(["props", "unit"], "unit must be mm, m, in, or ft"));
    if (p["clearance"] !== undefined && !isNonNegativeNumber(p["clearance"]))
      issues.push(issue(["props", "clearance"], "clearance must be non-negative finite number"));
    if (!isStringOrNull(p["sourceId"]))
      issues.push(issue(["props", "sourceId"], "sourceId must be string or null"));
    return issues;
  },
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry(),
  accessibleName: (node) => `Fab equipment: ${node.texts["name"] ?? ""}`,
  fieldAccess: () => writable,
};

function makeStaticFabShape(
  kind: "obstacle" | "path",
  defaults: { w: number; h: number; label: string },
): ShapeDefinition {
  return {
    type: `blanco.fab.${kind}`,
    v: 1,
    defaults: () => ({
      pose: { x: 0, y: 0, w: defaults.w, h: defaults.h, r: 0 },
      props: { planId: "", unit: "mm", sourceId: null },
      texts: { name: defaults.label },
    }),
    validate(node) {
      const issues: FieldIssue[] = [];
      if (!isString(node.texts["name"]))
        issues.push(issue(["texts", "name"], "name must be a string"));
      const p = node.props;
      if (!isString(p["planId"]))
        issues.push(issue(["props", "planId"], "planId must be a string"));
      if (!isUnit(p["unit"]))
        issues.push(issue(["props", "unit"], "unit must be mm, m, in, or ft"));
      if (!isStringOrNull(p["sourceId"]))
        issues.push(issue(["props", "sourceId"], "sourceId must be string or null"));
      return issues;
    },
    migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
    geometry: rectGeometry(),
    accessibleName: (node) => `${defaults.label}: ${node.texts["name"] ?? ""}`,
    fieldAccess: () => writable,
  };
}

/** [draft] Hard obstacle in a fab plan. */
export const obstacleShape: ShapeDefinition = makeStaticFabShape("obstacle", {
  w: 80,
  h: 80,
  label: "Obstacle",
});

/** [draft] Material / aisle path in a fab plan. */
export const pathShape: ShapeDefinition = makeStaticFabShape("path", {
  w: 240,
  h: 40,
  label: "Material Path",
});

/** U-08 object registrations. [draft] */
export const fabShapes: readonly ShapeDefinition[] = [
  planShape,
  areaShape,
  equipmentShape,
  obstacleShape,
  pathShape,
];
