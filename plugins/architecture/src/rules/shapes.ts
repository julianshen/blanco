import type { SceneNode } from "@blanco/model";
import type { FieldAccess, FieldIssue, Port, ShapeDefinition } from "@blanco/rules";

function isString(v: unknown): v is string {
  return typeof v === "string";
}

function issue(path: readonly string[], message: string): FieldIssue {
  return { path, message };
}

const writable: FieldAccess = "writable";

function componentGeometry(hasPorts: boolean) {
  return {
    bounds: (node: SceneNode): SceneNode["pose"] => ({ ...node.pose, x: 0, y: 0, r: 0 }),
    hitTest: (node: SceneNode, local: { x: number; y: number }, tolerance: number): boolean =>
      local.x >= -tolerance &&
      local.x <= node.pose.w + tolerance &&
      local.y >= -tolerance &&
      local.y <= node.pose.h + tolerance,
    ports: (node: SceneNode): readonly Port[] =>
      hasPorts
        ? [
            { id: "in", at: { x: 0, y: node.pose.h / 2 }, accepts: "in" },
            { id: "out", at: { x: node.pose.w, y: node.pose.h / 2 }, accepts: "out" },
            { id: "io", at: { x: node.pose.w / 2, y: node.pose.h }, accepts: "both" },
          ]
        : [],
  };
}

function makeArchShape(
  kind: "service" | "database" | "queue" | "worker" | "boundary",
  defaults: { w: number; h: number; label: string; hasPorts: boolean },
): ShapeDefinition {
  return {
    type: `blanco.architecture.${kind}`,
    v: 1,
    defaults: () => ({
      pose: { x: 0, y: 0, w: defaults.w, h: defaults.h, r: 0 },
      props: { icon: kind },
      texts: { name: defaults.label },
    }),
    validate(node) {
      const issues: FieldIssue[] = [];
      if (!isString(node.texts["name"]))
        issues.push(issue(["texts", "name"], "name must be a string"));
      if (!isString(node.props["icon"]))
        issues.push(issue(["props", "icon"], "icon must be a string"));
      return issues;
    },
    migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
    geometry: componentGeometry(defaults.hasPorts),
    accessibleName: (node) => `${defaults.label}: ${node.texts["name"] ?? ""}`,
    fieldAccess: () => writable,
  };
}

/** [draft] Service node with stable in/out/io ports. */
export const serviceShape: ShapeDefinition = makeArchShape("service", {
  w: 200,
  h: 96,
  label: "Service",
  hasPorts: true,
});

/** [draft] Database node with stable in/out/io ports. */
export const databaseShape: ShapeDefinition = makeArchShape("database", {
  w: 160,
  h: 96,
  label: "Database",
  hasPorts: true,
});

/** [draft] Queue node with stable in/out/io ports. */
export const queueShape: ShapeDefinition = makeArchShape("queue", {
  w: 180,
  h: 72,
  label: "Queue",
  hasPorts: true,
});

/** [draft] Worker node with stable in/out/io ports. */
export const workerShape: ShapeDefinition = makeArchShape("worker", {
  w: 180,
  h: 88,
  label: "Worker",
  hasPorts: true,
});

/** [draft] Logical boundary container; no connection ports. */
export const boundaryShape: ShapeDefinition = makeArchShape("boundary", {
  w: 420,
  h: 280,
  label: "Boundary",
  hasPorts: false,
});

/** U-04 object registrations. [draft] */
export const architectureShapes: readonly ShapeDefinition[] = [
  serviceShape,
  databaseShape,
  queueShape,
  workerShape,
  boundaryShape,
];
