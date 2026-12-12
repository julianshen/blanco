import { checkInitialProps } from "./initial-props";
import { applyOps, isLinkableType, parseObjectLink, LIMITS } from "@blanco/model";
import type {
  Applied,
  ApplyEnv,
  Id,
  JsonValue,
  Op,
  Result,
  Scene,
  SceneEdge,
  SceneNode,
} from "@blanco/model";
import type { DomainRules, FieldIssue, RuleContext, RulePlan } from "./contracts";
import type { RuleSet } from "./rule-set";
import { failure, reject, RuleFailure } from "./failure";
import { connectorPortPosition } from "./core/connector";

export interface PipelineInput {
  readonly context: RuleContext;
  readonly ops: readonly Op[];
  readonly env: ApplyEnv;
  /** Attribute new nodes to the trusted context actor. Leave history restores as recorded. */
  readonly attributeCreations?: boolean;
  /** IDs authorized by the history planner to restore their recorded node or edge. */
  readonly restoredIds?: ReadonlySet<Id>;
}
export interface PipelineOutput {
  readonly applied: Applied;
  readonly normalized: readonly Op[];
  readonly privateWrites: RulePlan["privateWrites"];
  readonly warnings: readonly FieldIssue[];
}

/** Shared ordered, atomic transaction pipeline. [arch p9–10, R-24]
 * [draft] Both submitted and normalized counts obey maxOps. Private null writes delete keys;
 * writes remain ordered in the output. Node and edge writes require owning rules.
 * Plugin callback exceptions propagate; returned failures remain problems.
 * Ports are checked for every put in its staged scene and again for surviving puts in the final
 * scene. Callbacks must be pure.
 * asset.attach retains applyOps' no-inverse exception; lock/text inverses use R-24 equivalence.
 */
export function runTransaction(rules: RuleSet, input: PipelineInput): Result<PipelineOutput> {
  const { context, env } = input;
  const requestId = env.requestId;
  try {
    if (input.ops.length && (context.role === "viewer" || context.role === "commenter"))
      reject("PERMISSION_DENIED", "Role cannot change the document", requestId);
    const max = env.maxOps ?? LIMITS.opsPerTransaction;
    if (!Number.isInteger(max) || max < 0)
      reject("VALIDATION", "Invalid operation limit", requestId);
    if (input.ops.length > max) reject("TOO_LARGE", "Too many submitted operations", requestId);
    let scene = context.scene;
    let inverse: Op[] = [];
    const normalized: Op[] = [],
      warnings: FieldIssue[] = [];
    const privateWrites: { key: string; value: JsonValue | null }[] = [];
    const overlay = new Map<string, JsonValue | null>();
    const affected = new Set<Id>(),
      removed = new Set<Id>(),
      putEdges = new Set<Id>();
    const portChecks: { edge: SceneEdge; scene: Scene }[] = [];
    const linkWrites = new Set<Id>();
    const owners = new Map<string, DomainRules>();
    const readPrivate = (key: string): JsonValue | undefined =>
      overlay.has(key) ? (overlay.get(key) ?? undefined) : context.readPrivate(key);
    const requireOwner = (kind: "node" | "edge", type: string, id: Id): void => {
      const owner = rules.rulesFor(type);
      if (!owner) reject("RULE_VIOLATION", `Missing ${kind} rules for ${type}`, requestId, id);
      owners.set(owner.pluginId, owner);
    };
    const knownNode = (type: string, id: Id): void => {
      if (!rules.shape(type)) reject("RULE_VIOLATION", `Missing shape ${type}`, requestId, id);
      requireOwner("node", type, id);
    };
    const perform = (requested: Op, planned: boolean): void => {
      const op =
        input.attributeCreations && requested.op === "node.add"
          ? { ...requested, node: { ...requested.node, createdBy: context.actorId } }
          : requested;
      if (op.op === "domain.run" || op.op === "history.undo" || op.op === "history.redo")
        reject("VALIDATION", "Nested commands and history must be expanded elsewhere", requestId);
      const id =
        op.op === "node.add"
          ? op.node.id
          : "id" in op
            ? op.id
            : "at" in op
              ? "nodeId" in op.at
                ? op.at.nodeId
                : op.at.edgeId
              : undefined;
      const oldNode = scene.nodes.find((n) => n.id === id);
      const oldEdge = scene.edges.find((e) => e.id === id);
      if (
        (op.op === "node.add" || (op.op === "edge.put" && !oldEdge)) &&
        id !== undefined &&
        removed.has(id)
      )
        reject("DELETED", "Transaction already removed this id", requestId, id);
      if (oldNode) knownNode(oldNode.type, oldNode.id);
      if (oldEdge) requireOwner("edge", oldEdge.type, oldEdge.id);
      if (op.op === "node.add") {
        knownNode(op.node.type, op.node.id);
        if (Object.hasOwn(op.node.props, "link")) {
          if (!isLinkableType(op.node.type))
            reject("VALIDATION", "Object type does not support links", requestId, op.node.id);
          const link = parseObjectLink(op.node.props["link"]);
          if (!link || (link.kind === "node" && link.id === op.node.id))
            reject("VALIDATION", "Invalid object link", requestId, op.node.id);
          // Restored records preserve references to targets deleted since the link was made.
          if (!input.restoredIds?.has(op.node.id)) linkWrites.add(op.node.id);
        }
        const shape = rules.shape(op.node.type);
        if (shape) checkInitialProps(shape, op.node, planned, requestId);
      }
      if (op.op === "edge.put") requireOwner("edge", op.type, op.id);
      if ((op.op === "field.set" || op.op === "field.unset") && op.target === "node" && oldNode) {
        if (op.path[0] === "link") {
          if (!isLinkableType(oldNode.type))
            reject("VALIDATION", "Object type does not support links", requestId, oldNode.id);
          linkWrites.add(oldNode.id);
        }
        const access = rules.shape(oldNode.type)?.fieldAccess(op.path);
        if (access !== "writable" && !(planned && access === "command-only"))
          reject("RULE_VIOLATION", "Field cannot be written by this operation", requestId, id);
      }
      if (op.op === "node.remove" && oldNode) {
        let connectorNodes: ReadonlyMap<Id, SceneNode> | undefined;
        for (const edge of scene.edges) {
          if (![edge.a, edge.b].some((end) => end.kind === "bound" && end.target === op.id))
            continue;
          const disposition =
            rules.rulesFor(edge.type)?.onTargetRemoved(edge, op.id) ?? "free-endpoint";
          if (disposition === "remove-edge") perform({ op: "edge.remove", id: edge.id }, true);
          else {
            const free = (end: SceneEdge["a"]): SceneEdge["a"] =>
              end.kind === "bound" && end.target === op.id
                ? {
                    kind: "point",
                    ...(edge.type === "core.connector" && edge.v === 1
                      ? (connectorPortPosition(
                          rules,
                          (connectorNodes ??= new Map(scene.nodes.map((node) => [node.id, node]))),
                          end,
                        ) ?? end.fallback)
                      : end.fallback),
                  }
                : end;
            perform({ op: "edge.put", ...edge, a: free(edge.a), b: free(edge.b) }, true);
          }
        }
      }
      if (normalized.length >= max)
        reject("TOO_LARGE", "Too many expanded operations", requestId, id);
      const result = applyOps(scene, [op], env);
      if (!result.ok) throw new RuleFailure(result.problem);
      scene = result.value.scene;
      // A later write cannot legitimize a malformed link in the replay stream.
      if (
        (op.op === "field.set" || op.op === "field.unset") &&
        op.target === "node" &&
        op.path[0] === "link"
      ) {
        const props = scene.nodes.find((node) => node.id === op.id)?.props;
        if (props && Object.hasOwn(props, "link") && !parseObjectLink(props["link"]))
          reject("VALIDATION", "Invalid object link", requestId, op.id);
      }
      normalized.push(op);
      inverse = [...result.value.inverse, ...inverse];
      for (const id of result.value.affected) affected.add(id);
      for (const id of result.value.removed) removed.add(id);
      if (op.op === "edge.put") {
        putEdges.add(op.id);
        const edge = scene.edges.find((edge) => edge.id === op.id);
        if (edge) portChecks.push({ edge, scene });
      }
    };
    for (const op of input.ops) {
      if (op.op !== "domain.run") {
        perform(op, false);
        continue;
      }
      const owner = rules.rulesFor(op.command);
      if (!owner) reject("RULE_VIOLATION", `No owner for ${op.command}`, requestId);
      owners.set(owner.pluginId, owner);
      const result = owner.authorizeAndExpand(
        { ...context, scene, readPrivate },
        op.command,
        op.input,
      );
      if (!result.ok) throw new RuleFailure(result.problem);
      const plan = result.value;
      if (
        plan.ops.some(
          (op) => op.op === "domain.run" || op.op === "history.undo" || op.op === "history.redo",
        )
      )
        reject("VALIDATION", "Plans cannot contain commands or history", requestId);
      for (const expanded of plan.ops) perform(expanded, true);
      for (const write of plan.privateWrites) {
        overlay.set(write.key, write.value);
        privateWrites.push(write);
      }
      warnings.push(...plan.warnings);
    }
    for (const edge of scene.edges) {
      if (putEdges.has(edge.id)) portChecks.push({ edge, scene });
    }
    for (const { edge, scene: portScene } of portChecks) {
      for (const name of ["a", "b"] as const) {
        const end = edge[name];
        if (end.kind !== "bound") continue;
        const target = portScene.nodes.find((n) => n.id === end.target);
        const port =
          target &&
          rules
            .shape(target.type)
            ?.geometry.ports(target)
            .find((p) => p.id === end.portId);
        if (
          !port ||
          (port.accepts !== undefined &&
            port.accepts !== "both" &&
            port.accepts !== (name === "a" ? "out" : "in"))
        )
          reject("VALIDATION", "Invalid port or endpoint direction", requestId, edge.id);
      }
    }
    // Resolve after all additions so internal links can refer forward within a paste.
    // Untouched links retain their IDs when their targets are removed.
    if (linkWrites.size) {
      const ids = new Set(scene.nodes.map((node) => node.id));
      for (const node of scene.nodes) {
        if (!linkWrites.has(node.id) || !Object.hasOwn(node.props, "link")) continue;
        const link = parseObjectLink(node.props["link"]);
        if (!link || (link.kind === "node" && (link.id === node.id || !ids.has(link.id))))
          reject(
            "VALIDATION",
            "Object link must contain a valid URL or another node on this board",
            requestId,
            node.id,
          );
      }
    }
    for (const node of scene.nodes) {
      if (!affected.has(node.id)) continue;
      const issues = rules.shape(node.type)?.validate(node) ?? [];
      if (issues.length)
        reject("VALIDATION", issues.map((i) => i.message).join("; "), requestId, node.id);
    }
    for (const owner of owners.values()) {
      const issues = owner.validateFinal({ ...context, readPrivate }, scene, [...affected]);
      if (issues.length) {
        const blocking = issues.filter((i) => i.severity !== "warning");
        const warningIssues = issues.filter((i) => i.severity === "warning");
        warnings.push(...warningIssues);
        if (blocking.length)
          reject("RULE_VIOLATION", blocking.map((i) => i.message).join("; "), requestId);
      }
    }
    const live = new Set([...scene.nodes, ...scene.edges].map((object) => object.id));
    return {
      ok: true,
      value: {
        applied: {
          scene,
          affected: [...affected],
          inverse,
          removed: [...removed].filter((id) => !live.has(id)),
        },
        normalized,
        privateWrites,
        warnings,
      },
    };
  } catch (error) {
    return failure(error, requestId);
  }
}
