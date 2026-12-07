import type { DomainRules, FieldIssue } from "../contracts";

const CONNECTOR_ROUTES = new Set<string>(["straight", "elbow"]);
const CONNECTOR_ARROWS = new Set<string>(["none", "arrow"]);
const CONNECTOR_KEYS = new Set<string>(["route", "startArrow", "endArrow", "autoStart", "autoEnd"]);

/** Built-in `core` domain rules owning `core.connector` and empty-group checks. [arch p9; E-04; draft] */
export const coreRules: DomainRules = {
  pluginId: "core",
  version: "1.0.0",

  authorizeAndExpand(_context, command) {
    return {
      ok: false,
      problem: {
        code: "NOT_FOUND",
        message: `Unknown core command ${command}`,
        requestId: "rules",
        retryable: false,
      },
    };
  },

  validateFinal(context, next) {
    const issues: FieldIssue[] = [];
    const oldAngles = new Map(
      context.scene.nodes.filter((n) => n.type === "core.section").map((n) => [n.id, n.pose.r]),
    );
    const parentIds = new Set(
      next.nodes.map((n) => n.parentId).filter((id): id is string => id !== null),
    );
    for (const node of next.nodes) {
      const oldAngle = oldAngles.get(node.id);
      if (node.type === "core.section" && oldAngle !== undefined && node.pose.r !== oldAngle) {
        issues.push({ path: ["nodes", node.id, "pose", "r"], message: "Sections cannot rotate" });
      }
      if (node.type === "core.group" && !parentIds.has(node.id)) {
        issues.push({
          path: ["nodes", node.id],
          message: "Empty core.group is not allowed",
        });
      }
    }

    for (const edge of next.edges) {
      if (edge.type !== "core.connector") continue;
      for (const key of Object.keys(edge.props)) {
        if (!CONNECTOR_KEYS.has(key)) {
          issues.push({
            path: ["edges", edge.id, "props", key],
            message: `Unknown connector property ${key}`,
          });
        }
      }
      const route = edge.props["route"];
      if (route !== undefined && (typeof route !== "string" || !CONNECTOR_ROUTES.has(route))) {
        issues.push({
          path: ["edges", edge.id, "props", "route"],
          message: "route must be straight or elbow",
        });
      }
      for (const key of ["autoStart", "autoEnd"] as const) {
        const automatic = edge.props[key];
        if (automatic !== undefined && typeof automatic !== "boolean") {
          issues.push({
            path: ["edges", edge.id, "props", key],
            message: `${key} must be a boolean`,
          });
        }
      }
      for (const arrowKey of ["startArrow", "endArrow"] as const) {
        const arrow = edge.props[arrowKey];
        if (arrow !== undefined && (typeof arrow !== "string" || !CONNECTOR_ARROWS.has(arrow))) {
          issues.push({
            path: ["edges", edge.id, "props", arrowKey],
            message: `${arrowKey} must be none or arrow`,
          });
        }
      }
    }

    return issues;
  },

  onTargetRemoved: (edge) =>
    edge.type === "core.connector" && edge.v === 1 ? "remove-edge" : "free-endpoint",
};
