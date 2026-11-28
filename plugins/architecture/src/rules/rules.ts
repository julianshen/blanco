import { applyTransform, worldTransformOf } from "@blanco/geometry";
import type {
  BoundEndpoint,
  Id,
  JsonValue,
  Op,
  Point,
  Pose,
  Result,
  Scene,
  SceneEdge,
  SceneNode,
} from "@blanco/model";
import type { DomainRules, FieldIssue, Port, RuleContext, RulePlan } from "@blanco/rules";
import { architectureShapes } from "./shapes";

/** [draft] Directed architecture dependency edge type. */
export const ARCHITECTURE_EDGE_TYPE = "blanco.architecture.link";

export type EdgeRemovalDisposition = "free-endpoint" | "remove-edge";

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function failure(
  code:
    "VALIDATION" | "NOT_FOUND" | "RULE_VIOLATION" | "PERMISSION_DENIED" | "INCOMPATIBLE_VERSION",
  message: string,
  affected?: readonly Id[],
): Result<never> {
  return {
    ok: false,
    problem: {
      code,
      message,
      requestId: "architecture",
      retryable: false,
      ...(affected ? { affected } : {}),
    },
  };
}

function shapeFor(type: string) {
  return architectureShapes.find((s) => s.type === type);
}

function findPort(node: SceneNode, portId: string): Port | undefined {
  return shapeFor(node.type)
    ?.geometry.ports(node)
    .find((p) => p.id === portId);
}

function worldPort(node: SceneNode, port: Port, byId: ReadonlyMap<Id, SceneNode>): Point | null {
  const chain: Pose[] = [];
  const seen = new Set<Id>();
  let current = node;
  for (;;) {
    if (seen.has(current.id)) return null;
    seen.add(current.id);
    chain.push(current.pose);
    if (current.parentId === null) break;
    const parent = byId.get(current.parentId);
    if (!parent) return null;
    current = parent;
  }
  const point = applyTransform(worldTransformOf(chain.reverse()), port.at);
  return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : null;
}

function architectureType(type: string): boolean {
  return type.startsWith("blanco.architecture.");
}

function canEmit(port: Port): boolean {
  return port.accepts === "out" || port.accepts === "both" || port.accepts === undefined;
}

function canReceive(port: Port): boolean {
  return port.accepts === "in" || port.accepts === "both" || port.accepts === undefined;
}

function isCompatiblePorts(from: Port, to: Port): boolean {
  return canEmit(from) && canReceive(to);
}

function isDisposition(v: unknown): v is EdgeRemovalDisposition {
  return v === "free-endpoint" || v === "remove-edge";
}

function validateEndpoint(
  end: SceneEdge["a"],
  byId: ReadonlyMap<Id, SceneNode>,
): { node: SceneNode; port: Port } | null {
  if (end.kind !== "bound") return null;
  const node = byId.get(end.target);
  if (!node) return null;
  const port = findPort(node, end.portId);
  if (!port) return null;
  return { node, port };
}

function validateEdge(
  edge: SceneEdge,
  byId: ReadonlyMap<Id, SceneNode>,
  issues: FieldIssue[],
): void {
  for (const key of ["protocol", "event", "description"] as const) {
    const val = edge.props[key];
    if (val !== undefined && typeof val !== "string") {
      issues.push({
        path: ["edges", edge.id, "props", key],
        message: `${key} must be a string`,
      });
    }
  }
  const disp = edge.props["disposition"];
  if (disp !== undefined && !isDisposition(disp)) {
    issues.push({
      path: ["edges", edge.id, "props", "disposition"],
      message: "disposition must be free-endpoint or remove-edge",
    });
  }
  const disps = edge.props["dispositions"];
  if (disps !== undefined) {
    if (!isRecord(disps) || Object.values(disps).some((v) => !isDisposition(v))) {
      issues.push({
        path: ["edges", edge.id, "props", "dispositions"],
        message: "dispositions must map node id to free-endpoint or remove-edge",
      });
    }
  }

  if (edge.a.kind === "bound" && edge.b.kind === "bound") {
    const fromResolved = validateEndpoint(edge.a, byId);
    const toResolved = validateEndpoint(edge.b, byId);
    if (!fromResolved || !toResolved) {
      issues.push({
        path: ["edges", edge.id],
        message: "Bound architecture edge endpoints must reference valid ports",
      });
      return;
    }
    if (
      (edge.a.target === edge.b.target && edge.a.portId === edge.b.portId) ||
      !isCompatiblePorts(fromResolved.port, toResolved.port)
    ) {
      issues.push({
        path: ["edges", edge.id],
        message: "Architecture edge endpoints are not compatible",
      });
    }
  } else {
    if (edge.a.kind === "bound") {
      const fromResolved = validateEndpoint(edge.a, byId);
      if (!fromResolved || !canEmit(fromResolved.port)) {
        issues.push({
          path: ["edges", edge.id, "a"],
          message: "Source endpoint must reference an outgoing-capable port",
        });
      }
    }
    if (edge.b.kind === "bound") {
      const toResolved = validateEndpoint(edge.b, byId);
      if (!toResolved || !canReceive(toResolved.port)) {
        issues.push({
          path: ["edges", edge.id, "b"],
          message: "Target endpoint must reference an incoming-capable port",
        });
      }
    }
  }
}

/** U-04 product p17 / arch p20. [draft] Pure architecture diagram domain rules. */
export function createArchitectureRules(): DomainRules {
  return {
    pluginId: "blanco.architecture",
    version: "1.0.0",

    authorizeAndExpand(context: RuleContext, command: string, input: JsonValue): Result<RulePlan> {
      if (command !== "blanco.architecture.connect") {
        return failure("NOT_FOUND", `Unknown architecture command ${command}`);
      }
      if (context.role === "viewer" || context.role === "commenter") {
        return failure("PERMISSION_DENIED", "Role cannot connect architecture endpoints");
      }
      if (
        !isRecord(input) ||
        Object.keys(input).some(
          (key) => !["edgeId", "from", "to", "protocol", "event", "description"].includes(key),
        )
      ) {
        return failure("VALIDATION", "Invalid connect input");
      }
      const edgeId = input["edgeId"];
      const from = input["from"];
      const to = input["to"];
      const protocol = input["protocol"];
      const event = input["event"];
      const description = input["description"];

      if (
        typeof edgeId !== "string" ||
        edgeId.length === 0 ||
        !isRecord(from) ||
        Object.keys(from).length !== 2 ||
        typeof from["nodeId"] !== "string" ||
        from["nodeId"].length === 0 ||
        typeof from["portId"] !== "string" ||
        from["portId"].length === 0 ||
        !isRecord(to) ||
        Object.keys(to).length !== 2 ||
        typeof to["nodeId"] !== "string" ||
        to["nodeId"].length === 0 ||
        typeof to["portId"] !== "string" ||
        to["portId"].length === 0 ||
        (protocol !== undefined && typeof protocol !== "string") ||
        (event !== undefined && typeof event !== "string") ||
        (description !== undefined && typeof description !== "string")
      ) {
        return failure("VALIDATION", "Invalid connect input");
      }

      const fromNodeId = from["nodeId"];
      const fromPortId = from["portId"];
      const toNodeId = to["nodeId"];
      const toPortId = to["portId"];

      const fromNode = context.scene.nodes.find((n) => n.id === fromNodeId);
      if (!fromNode || !shapeFor(fromNode.type)) {
        return failure("NOT_FOUND", `Unknown source node ${fromNodeId}`, [fromNodeId]);
      }
      const toNode = context.scene.nodes.find((n) => n.id === toNodeId);
      if (!toNode || !shapeFor(toNode.type)) {
        return failure("NOT_FOUND", `Unknown target node ${toNodeId}`, [toNodeId]);
      }

      const fromPort = findPort(fromNode, fromPortId);
      if (!fromPort) {
        return failure("RULE_VIOLATION", `Unknown source port ${fromPortId}`, [fromNodeId]);
      }
      const toPort = findPort(toNode, toPortId);
      if (!toPort) {
        return failure("RULE_VIOLATION", `Unknown target port ${toPortId}`, [toNodeId]);
      }
      if (
        (fromNodeId === toNodeId && fromPortId === toPortId) ||
        !isCompatiblePorts(fromPort, toPort)
      ) {
        return failure("RULE_VIOLATION", "Endpoints are not compatible", [fromNodeId, toNodeId]);
      }

      const existing = context.scene.edges.find((e) => e.id === edgeId);
      if (existing && existing.type !== ARCHITECTURE_EDGE_TYPE) {
        return failure("RULE_VIOLATION", "Edge ID already belongs to a different type", [edgeId]);
      }
      // [draft] Reconnection is a v1 edit, not a migration of unfamiliar records.
      if (existing && existing.v !== 1) {
        return failure("INCOMPATIBLE_VERSION", "Cannot reconnect an unsupported link version", [
          edgeId,
        ]);
      }
      const byId = new Map(context.scene.nodes.map((node) => [node.id, node]));
      const fromFallback = worldPort(fromNode, fromPort, byId);
      const toFallback = worldPort(toNode, toPort, byId);
      if (fromFallback === null || toFallback === null) {
        return failure("VALIDATION", "Cannot resolve endpoint world coordinates", [
          fromNodeId,
          toNodeId,
        ]);
      }
      const nextProps: Record<string, JsonValue> = {
        ...(existing?.props ?? {}),
        protocol: protocol ?? existing?.props["protocol"] ?? "",
        event: event ?? existing?.props["event"] ?? "",
        description: description ?? existing?.props["description"] ?? "",
      };

      const a: BoundEndpoint = {
        kind: "bound",
        target: fromNodeId,
        portId: fromPortId,
        fallback: fromFallback,
      };
      const b: BoundEndpoint = {
        kind: "bound",
        target: toNodeId,
        portId: toPortId,
        fallback: toFallback,
      };

      const op: Op = {
        op: "edge.put",
        id: edgeId,
        type: ARCHITECTURE_EDGE_TYPE,
        v: 1,
        order: existing?.order ?? "h",
        a,
        b,
        props: nextProps,
        texts: existing?.texts ?? {},
      };

      return { ok: true, value: { ops: [op], privateWrites: [], warnings: [] } };
    },

    validateFinal(context: RuleContext, next: Scene): readonly FieldIssue[] {
      const issues: FieldIssue[] = [];
      const byId = new Map(next.nodes.map((n) => [n.id, n]));
      const original = new Map(
        [...context.scene.nodes, ...context.scene.edges].map((object) => [object.id, object]),
      );
      // [draft] Architecture has no representation conversion or in-place version migration.
      // Existing IDs keep their representation when either end of the change is ours.
      const checkIdentity = (
        object: SceneNode | SceneEdge,
        collection: "nodes" | "edges",
      ): void => {
        const before = original.get(object.id);
        if (before && (architectureType(before.type) || architectureType(object.type))) {
          if (before.type !== object.type) {
            issues.push({
              path: [collection, object.id, "type"],
              message: "Cannot change an architecture object's type in place",
            });
          } else if (collection === "edges" && before.v !== object.v) {
            issues.push({
              path: [collection, object.id, "v"],
              message: "Cannot change an architecture link's version in place",
            });
          }
        }
      };
      for (const node of next.nodes) {
        checkIdentity(node, "nodes");
        if (architectureType(node.type) && !shapeFor(node.type)) {
          issues.push({
            path: ["nodes", node.id, "type"],
            message: `Unsupported architecture node type ${node.type}`,
          });
        }
      }
      for (const edge of next.edges) {
        checkIdentity(edge, "edges");
        if (edge.type === ARCHITECTURE_EDGE_TYPE) {
          validateEdge(edge, byId, issues);
        } else if (architectureType(edge.type)) {
          issues.push({
            path: ["edges", edge.id, "type"],
            message: `Unsupported architecture edge type ${edge.type}`,
          });
        }
      }
      return issues;
    },

    onTargetRemoved(edge: SceneEdge, removed: Id): EdgeRemovalDisposition {
      const disps = edge.props["dispositions"];
      if (isRecord(disps)) {
        const recorded = disps[removed];
        if (isDisposition(recorded)) return recorded;
      }
      const single = edge.props["disposition"];
      if (isDisposition(single)) return single;
      return "free-endpoint";
    },
  };
}
