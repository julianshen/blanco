import type { Id, JsonValue, Op, Scene, SceneEdge, SceneNode } from "@blanco/model";
import type { DomainRules, FieldIssue, RuleContext, RulePlan } from "@blanco/rules";
import { flowShapes } from "./shapes";

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function isStep(node: SceneNode | undefined): node is SceneNode {
  return (
    node?.type === "blanco.flow.activity" ||
    node?.type === "blanco.flow.decision" ||
    node?.type === "blanco.flow.end"
  );
}
function isLane(node: SceneNode | undefined): node is SceneNode {
  return node?.type === "blanco.flow.lane";
}
function laneIdOf(node: SceneNode): Id | null {
  const v = node.props["laneId"];
  return typeof v === "string" ? v : null;
}
/** [draft] A lane with no string role supplies no role. */
function laneRoleOf(lane: SceneNode | undefined): string | null {
  const role = lane?.props["responsibleRole"];
  return typeof role === "string" ? role : null;
}

function edgeCondition(edge: SceneEdge): string {
  const v = edge.texts["condition"] ?? edge.props["condition"];
  return typeof v === "string" ? v : "";
}

function flowDecisionIssues(next: Scene): readonly FieldIssue[] {
  const issues: FieldIssue[] = [];
  for (const n of next.nodes) {
    if (n.type !== "blanco.flow.decision") continue;
    const outgoing = next.edges.filter((e) => e.a.kind === "bound" && e.a.target === n.id);
    const incoming = next.edges.filter((e) => e.b.kind === "bound" && e.b.target === n.id);
    if (incoming.length === 0 || outgoing.length === 0) {
      issues.push({
        path: ["nodes", n.id],
        message: "Decision has unconnected branch",
        severity: "warning",
      });
    }
    for (const e of outgoing) {
      if (e.b.kind !== "bound") {
        issues.push({
          path: ["edges", e.id],
          message: "Decision has unconnected branch",
          severity: "warning",
        });
      }
      if (edgeCondition(e).trim() === "") {
        issues.push({
          path: ["edges", e.id, "texts", "condition"],
          message: "Decision branch label is missing",
          severity: "warning",
        });
      }
    }
  }
  return issues;
}

/**
 * [draft] Affected Flow objects visible before or after the write assign diagnostics to Flow.
 * An object created and removed within the transaction has no final Flow footprint.
 */
function flowOwnsWarnings(before: Scene, next: Scene, affected: readonly Id[]): boolean {
  const ids = new Set(affected);
  const touchesFlow = (scene: Scene): boolean =>
    [...scene.nodes, ...scene.edges].some(
      ({ id, type }) => ids.has(id) && type.startsWith("blanco.flow."),
    );
  return touchesFlow(before) || touchesFlow(next);
}

const PLUGIN_ID = "blanco.flow";

function namespaceIssues(before: Scene, next: Scene): FieldIssue[] {
  const owned = (type: string): boolean => type.startsWith(`${PLUGIN_ID}.`);
  const originalTypes = new Map(
    [...before.nodes, ...before.edges].map(({ id, type }) => [id, type]),
  );
  const issues: FieldIssue[] = [];
  for (const collection of ["nodes", "edges"] as const) {
    for (const { id, type } of next[collection]) {
      const previous = originalTypes.get(id);
      // [draft] No type conversion is defined for this plugin. Keep the existing representation.
      if (previous !== undefined && previous !== type && (owned(previous) || owned(type))) {
        issues.push({
          path: [collection, id, "type"],
          message: "Cannot change a plugin object's type in place",
        });
      }
      if (!owned(type)) continue;
      const supported =
        (collection === "nodes" && flowShapes.some((shape) => shape.type === type)) ||
        (collection === "edges" && type === "blanco.flow.edge");
      if (!supported) {
        issues.push({
          path: [collection, id, "type"],
          message: `Unsupported ${PLUGIN_ID} type ${type}`,
        });
      }
    }
  }
  return issues;
}

/** [draft] Install in place of the core rules, alongside createFlowRules, in a mixed rule set.
 * The wrapper covers transactions that do not schedule the Flow owner.
 */
export function createFlowAwareCoreRules(base: DomainRules): DomainRules {
  return {
    ...base,
    validateFinal(context, next, affected) {
      const issues = base.validateFinal(context, next, affected);
      return flowOwnsWarnings(context.scene, next, affected)
        ? issues
        : [...issues, ...flowDecisionIssues(next)];
    },
  };
}

export function createFlowRules(): DomainRules {
  return {
    pluginId: PLUGIN_ID,
    version: "1.0.0",

    authorizeAndExpand(
      context: RuleContext,
      command: string,
      input: JsonValue,
    ): ReturnType<DomainRules["authorizeAndExpand"]> {
      if (context.role === "viewer" || context.role === "commenter") {
        return {
          ok: false,
          problem: {
            code: "PERMISSION_DENIED",
            message: "Role cannot run flow commands",
            requestId: "flow",
            retryable: false,
          },
        };
      }
      if (command === "blanco.flow.setLane") {
        // [draft] Narrow command to move a step across lanes and keep responsibleRole aligned.
        if (!isRecord(input)) {
          return {
            ok: false,
            problem: {
              code: "VALIDATION",
              message: "Invalid setLane input",
              requestId: "flow",
              retryable: false,
            },
          };
        }
        const allowed = new Set(["nodeId", "laneId"]);
        for (const k of Object.keys(input)) {
          if (!allowed.has(k)) {
            return {
              ok: false,
              problem: {
                code: "VALIDATION",
                message: `Unexpected insertStep/setLane key ${k}`,
                requestId: "flow",
                retryable: false,
              },
            };
          }
        }
        const nodeId = input["nodeId"];
        const laneId = input["laneId"];
        if (typeof nodeId !== "string" || !(laneId === null || typeof laneId === "string")) {
          return {
            ok: false,
            problem: {
              code: "VALIDATION",
              message: "Invalid setLane input",
              requestId: "flow",
              retryable: false,
            },
          };
        }
        const node = context.scene.nodes.find((n) => n.id === nodeId);
        if (!node || !isStep(node)) {
          return {
            ok: false,
            problem: {
              code: "NOT_FOUND",
              message: `Unknown step ${nodeId}`,
              requestId: "flow",
              retryable: false,
              affected: [nodeId],
            },
          };
        }
        const lane = laneId === null ? undefined : context.scene.nodes.find((n) => n.id === laneId);
        if (laneId !== null && !isLane(lane)) {
          return {
            ok: false,
            problem: {
              code: "NOT_FOUND",
              message: `Unknown lane ${laneId}`,
              requestId: "flow",
              retryable: false,
              affected: [laneId],
            },
          };
        }
        const ops: Op[] = [
          { op: "field.set", target: "node", id: nodeId, path: ["laneId"], value: laneId },
        ];
        const laneRole = laneRoleOf(lane);
        if ((node.props["responsibleRole"] ?? null) !== laneRole) {
          ops.push({
            op: "field.set",
            target: "node",
            id: nodeId,
            path: ["responsibleRole"],
            value: laneRole,
          });
        }
        return { ok: true, value: { ops, privateWrites: [], warnings: [] } satisfies RulePlan };
      }

      if (command !== "blanco.flow.insertStep") {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown flow command ${command}`,
            requestId: "flow",
            retryable: false,
          },
        };
      }
      if (!isRecord(input)) {
        return {
          ok: false,
          problem: {
            code: "VALIDATION",
            message: "Invalid insertStep input",
            requestId: "flow",
            retryable: false,
          },
        };
      }
      const allowed = new Set(["edgeId", "stepId", "newEdgeId", "laneId", "kind"]);
      for (const k of Object.keys(input)) {
        if (!allowed.has(k)) {
          return {
            ok: false,
            problem: {
              code: "VALIDATION",
              message: `Unexpected insertStep key ${k}`,
              requestId: "flow",
              retryable: false,
            },
          };
        }
      }
      const edgeId = input["edgeId"];
      const stepId = input["stepId"];
      const newEdgeId = input["newEdgeId"];
      const laneId = input["laneId"];
      const kind = input["kind"];
      if (
        typeof edgeId !== "string" ||
        typeof stepId !== "string" ||
        typeof newEdgeId !== "string" ||
        !(laneId === null || typeof laneId === "string") ||
        !(kind === "activity" || kind === "decision" || kind === "end")
      ) {
        return {
          ok: false,
          problem: {
            code: "VALIDATION",
            message: "Invalid insertStep input",
            requestId: "flow",
            retryable: false,
          },
        };
      }
      const edge = context.scene.edges.find((e) => e.id === edgeId);
      if (!edge) {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown edge ${edgeId}`,
            requestId: "flow",
            retryable: false,
            affected: [edgeId],
          },
        };
      }
      if (
        context.scene.nodes.some((n) => n.id === stepId) ||
        context.scene.edges.some((e) => e.id === stepId)
      ) {
        return {
          ok: false,
          problem: {
            code: "CONFLICT",
            message: `Id exists ${stepId}`,
            requestId: "flow",
            retryable: false,
            affected: [stepId],
          },
        };
      }
      if (
        context.scene.edges.some((e) => e.id === newEdgeId) ||
        context.scene.nodes.some((n) => n.id === newEdgeId) ||
        newEdgeId === stepId
      ) {
        return {
          ok: false,
          problem: {
            code: "CONFLICT",
            message: `Id exists ${newEdgeId}`,
            requestId: "flow",
            retryable: false,
            affected: [newEdgeId],
          },
        };
      }
      const lane = laneId === null ? undefined : context.scene.nodes.find((n) => n.id === laneId);
      if (laneId !== null && !isLane(lane)) {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown lane ${laneId}`,
            requestId: "flow",
            retryable: false,
            affected: [laneId],
          },
        };
      }

      const type = `blanco.flow.${kind}`;
      const laneRole = laneRoleOf(lane);
      const stepNode: SceneNode = {
        id: stepId,
        type,
        v: 1,
        parentId: null,
        order: "h",
        pose: { x: 0, y: 0, w: 160, h: 72, r: 0 },
        props: { laneId, ...(laneRole === null ? {} : { responsibleRole: laneRole }) },
        texts: { label: kind },
        assetIds: [],
      };

      // Condition stays on source side (original edge). [U-05]
      const left: SceneEdge = {
        ...edge,
        b: {
          kind: "bound",
          target: stepId,
          portId: "in",
          fallback: edge.b.kind === "point" ? { x: edge.b.x, y: edge.b.y } : edge.b.fallback,
        },
      };
      const rightProps = { ...edge.props };
      delete (rightProps as Record<string, unknown>)["condition"];
      const rightTexts = { ...edge.texts };
      delete (rightTexts as Record<string, string>)["condition"];
      const rightEdge: SceneEdge = {
        id: newEdgeId,
        type: edge.type,
        v: edge.v,
        order: edge.order,
        a: {
          kind: "bound",
          target: stepId,
          portId: "out",
          fallback: edge.a.kind === "point" ? { x: edge.a.x, y: edge.a.y } : edge.a.fallback,
        },
        b: edge.b,
        props: rightProps,
        texts: rightTexts,
      };

      const ops: Op[] = [
        { op: "node.add", node: stepNode },
        { op: "edge.put", ...left },
        { op: "edge.put", ...rightEdge },
      ];
      return { ok: true, value: { ops, privateWrites: [], warnings: [] } satisfies RulePlan };
    },

    validateFinal(
      context: RuleContext,
      next: Scene,
      affected: readonly Id[],
    ): readonly FieldIssue[] {
      const issues = namespaceIssues(context.scene, next);
      const byId = new Map(next.nodes.map((n) => [n.id, n]));
      for (const n of next.nodes) {
        if (!isStep(n)) continue;
        const laneId = laneIdOf(n);
        if (laneId !== null && !isLane(byId.get(laneId))) {
          issues.push({
            path: ["nodes", n.id, "props", "laneId"],
            message: "laneId must reference a lane or be null",
          });
        }
        // [draft] Missing and null are equivalent only when the lane supplies no role.
        const lane = laneId !== null ? byId.get(laneId) : undefined;
        if ((n.props["responsibleRole"] ?? null) !== laneRoleOf(lane)) {
          issues.push({
            path: ["nodes", n.id, "props", "responsibleRole"],
            message: "responsibleRole must match the role supplied by the lane",
          });
        }
      }
      if (flowOwnsWarnings(context.scene, next, affected)) issues.push(...flowDecisionIssues(next));
      return issues;
    },

    onTargetRemoved() {
      return "free-endpoint";
    },
  };
}
