import type { Id, JsonValue, Op, Scene, SceneNode } from "@blanco/model";
import type { DomainRules, FieldIssue, RuleContext, RulePlan } from "@blanco/rules";
import { orgShapes } from "./shapes";

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isPosition(node: SceneNode | undefined): node is SceneNode {
  return node?.type === "blanco.org.position";
}

function managerIdOf(node: SceneNode): Id | null {
  const v = node.props["managerId"];
  return typeof v === "string" ? v : null;
}

function wouldCreateCycle(scene: Scene, positionId: Id, nextManagerId: Id | null): boolean {
  let cur = nextManagerId;
  const seen = new Set<Id>();
  while (cur) {
    if (cur === positionId) return true;
    if (seen.has(cur)) return true;
    seen.add(cur);
    const node = scene.nodes.find((n) => n.id === cur);
    if (!isPosition(node)) return true; // invalid manager chain treated as cycle/invalid
    cur = managerIdOf(node);
  }
  return false;
}

function directReports(scene: Scene, managerId: Id): SceneNode[] {
  return scene.nodes.filter((n) => isPosition(n) && managerIdOf(n) === managerId);
}

const PLUGIN_ID = "blanco.org";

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
      const supported = collection === "nodes" && orgShapes.some((shape) => shape.type === type);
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

export function createOrgRules(): DomainRules {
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
            message: "Role cannot reparent org positions",
            requestId: "org",
            retryable: false,
          },
        };
      }
      if (command !== "blanco.org.reparent") {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown org command ${command}`,
            requestId: "org",
            retryable: false,
          },
        };
      }
      if (!isRecord(input)) {
        return {
          ok: false,
          problem: {
            code: "VALIDATION",
            message: "Invalid reparent input",
            requestId: "org",
            retryable: false,
          },
        };
      }
      const positionId = input["positionId"];
      const managerId = input["managerId"];
      const successorId = input["successorId"];
      if (
        typeof positionId !== "string" ||
        !(managerId === null || typeof managerId === "string") ||
        !(successorId === undefined || typeof successorId === "string")
      ) {
        return {
          ok: false,
          problem: {
            code: "VALIDATION",
            message: "Invalid reparent input",
            requestId: "org",
            retryable: false,
          },
        };
      }

      const position = context.scene.nodes.find((n) => n.id === positionId);
      if (!isPosition(position)) {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown position ${positionId}`,
            requestId: "org",
            retryable: false,
            affected: [positionId],
          },
        };
      }
      if (managerId !== null) {
        const manager = context.scene.nodes.find((n) => n.id === managerId);
        if (!isPosition(manager)) {
          return {
            ok: false,
            problem: {
              code: "NOT_FOUND",
              message: `Unknown manager ${managerId}`,
              requestId: "org",
              retryable: false,
              affected: [managerId],
            },
          };
        }
      }
      if (managerId === positionId) {
        return {
          ok: false,
          problem: {
            code: "RULE_VIOLATION",
            message: "Position cannot report to itself",
            requestId: "org",
            retryable: false,
            affected: [positionId],
          },
        };
      }
      if (wouldCreateCycle(context.scene, positionId, managerId)) {
        return {
          ok: false,
          problem: {
            code: "RULE_VIOLATION",
            message: "Reparent would create a cycle",
            requestId: "org",
            retryable: false,
            affected: [positionId],
          },
        };
      }

      const reports = directReports(context.scene, positionId);
      const ops: Op[] = [];
      const nextManagerOfPosition = managerIdOf(position);

      // Deleting a manager requires a successor or moving reports to the root. [draft interpretation]
      // We treat reparent command as manager change; successorId is used to reassign direct reports
      // when the moved position is being removed/retired by host flow. For plain reparent, preserve subtree.
      if (successorId !== undefined) {
        if (successorId === positionId) {
          return {
            ok: false,
            problem: {
              code: "RULE_VIOLATION",
              message: "Successor cannot be moved position",
              requestId: "org",
              retryable: false,
              affected: [positionId],
            },
          };
        }
        const successor = context.scene.nodes.find((n) => n.id === successorId);
        if (!isPosition(successor)) {
          return {
            ok: false,
            problem: {
              code: "NOT_FOUND",
              message: `Unknown successor ${successorId}`,
              requestId: "org",
              retryable: false,
              affected: [successorId],
            },
          };
        }
        for (const report of reports) {
          if (report.id === successorId) continue;
          if (wouldCreateCycle(context.scene, report.id, successorId)) {
            return {
              ok: false,
              problem: {
                code: "RULE_VIOLATION",
                message: "Successor would create a cycle",
                requestId: "org",
                retryable: false,
                affected: [successorId],
              },
            };
          }
          ops.push({
            op: "field.set",
            target: "node",
            id: report.id,
            path: ["managerId"],
            value: successorId,
          });
        }
      }

      if (nextManagerOfPosition !== managerId) {
        ops.push({
          op: "field.set",
          target: "node",
          id: positionId,
          path: ["managerId"],
          value: managerId,
        });
      }

      return { ok: true, value: { ops, privateWrites: [], warnings: [] } satisfies RulePlan };
    },

    validateFinal(context: RuleContext, next: Scene): readonly FieldIssue[] {
      const issues = namespaceIssues(context.scene, next);
      const byId = new Map(next.nodes.map((n) => [n.id, n]));
      const positions = next.nodes.filter(isPosition);

      for (const pos of positions) {
        const managerId = managerIdOf(pos);
        if (managerId === pos.id) {
          issues.push({
            path: ["nodes", pos.id, "props", "managerId"],
            message: "Position cannot report to itself",
          });
          continue;
        }
        if (managerId !== null) {
          const manager = byId.get(managerId);
          if (!isPosition(manager)) {
            issues.push({
              path: ["nodes", pos.id, "props", "managerId"],
              message: "Manager must be a position",
            });
            continue;
          }
        }
        // cycle check
        let cur = managerId;
        const seen = new Set<Id>();
        while (cur) {
          if (cur === pos.id) {
            issues.push({
              path: ["nodes", pos.id, "props", "managerId"],
              message: "Reporting cycle is not allowed",
            });
            break;
          }
          if (seen.has(cur)) {
            issues.push({
              path: ["nodes", pos.id, "props", "managerId"],
              message: "Reporting cycle is not allowed",
            });
            break;
          }
          seen.add(cur);
          const manager = byId.get(cur);
          if (!isPosition(manager)) break;
          cur = managerIdOf(manager);
        }
      }

      return issues;
    },

    onTargetRemoved() {
      return "free-endpoint";
    },
  };
}
