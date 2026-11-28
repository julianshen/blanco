import type { Id, JsonValue, Scene, SceneAsset, SceneEdge, SceneNode } from "./scene";
import { LIMITS } from "./scene";
import type { Result } from "./result";
import type { Op, ProblemCode, TextEditOp } from "./wire";
import { sha256Utf8 } from "./sha256";
import { textKey } from "./text-key";
import { operationId, record, validOperation } from "./apply-shape";

/** Structural dependencies only; authorization and domain rules wrap this boundary. [R-24] */
export interface ApplyEnv {
  readonly isTombstoned?: (id: Id) => boolean;
  readonly assetInfo?: (assetId: Id) => SceneAsset | undefined;
  readonly textEngine?: (current: string, op: TextEditOp) => Result<string>;
  readonly maxOps?: number;
  readonly requestId: string;
}

/** Atomic structural outcome. asset.attach intentionally has no inverse operation. [R-24] */
export interface Applied {
  readonly scene: Scene;
  readonly affected: readonly Id[];
  readonly inverse: readonly Op[];
  readonly removed: readonly Id[];
}

class Failure extends Error {
  constructor(
    readonly code: ProblemCode,
    message: string,
  ) {
    super(message);
  }
}

function fail(code: ProblemCode, message: string): never {
  throw new Failure(code, message);
}

function editField(
  object: SceneNode | SceneEdge,
  op: Extract<Op, { op: "field.set" | "field.unset" }>,
): { props: Readonly<Record<string, JsonValue>>; inverse: Op[] } {
  const inverse: Op[] = [];
  const traverse = (
    current: Readonly<Record<string, JsonValue>>,
    depth: number,
  ): Readonly<Record<string, JsonValue>> => {
    const key = op.path[depth];
    if (key === undefined) return fail("VALIDATION", "Empty field path");
    const present = Object.hasOwn(current, key);
    const old = present ? current[key] : undefined;
    if (!present && op.op === "field.unset") return current;
    if (!present && inverse.length === 0)
      inverse.push({
        op: "field.unset",
        target: op.target,
        id: op.id,
        path: op.path.slice(0, depth + 1),
      });
    if (depth === op.path.length - 1) {
      if (present && old !== undefined && inverse.length === 0)
        inverse.push({ op: "field.set", target: op.target, id: op.id, path: op.path, value: old });
      if (op.op === "field.set") return { ...current, [key]: op.value };
      return Object.fromEntries(Object.entries(current).filter(([name]) => name !== key));
    }
    if (present && !record(old))
      return fail("VALIDATION", "Field path traverses an array or primitive");
    return {
      ...current,
      [key]: traverse(present ? (old as Readonly<Record<string, JsonValue>>) : {}, depth + 1),
    };
  };
  return { props: traverse(object.props, 0), inverse };
}

/**
 * Applies structural operations in order without mutating input. [R-24]
 * asset.attach has no inverse because the wire declares no asset-removal operation.
 * [draft] Empty batches are no-ops. Invalid limits and malformed operation shapes are VALIDATION.
 * Injected text failures retain code/message but receive this call's requestId and target.
 * Absent lock/text values equal false/empty text; touched defaults are stored as absence.
 * Inverses contain at most two operations per forward operation. Replay with maxOps set to
 * twice the forward limit. removed contains net deletions only. Text engines must be pure;
 * external callback side effects cannot be rolled back by this function.
 * This is structural replay, not conditional personal undo or domain validation.
 */
export function applyOps(scene: Scene, ops: readonly Op[], env: ApplyEnv): Result<Applied> {
  const nodes = new Map(scene.nodes.map((n) => [n.id, n]));
  const edges = new Map(scene.edges.map((e) => [e.id, e]));
  const assets = new Map(scene.assets.map((a) => [a.id, a]));
  const affected = new Set<Id>(),
    removed = new Set<Id>();
  let inverse: Op[] = [];
  let target: Id | undefined;
  const alive = (id: Id): void => {
    if (env.isTombstoned?.(id)) fail("DELETED", `Id ${id} is tombstoned`);
  };
  const getNode = (id: Id, writable = true): SceneNode => {
    alive(id);
    const n = nodes.get(id);
    if (!n) return fail("NOT_FOUND", `Node ${id} was not found`);
    if (writable) {
      const visited = new Set<Id>();
      let ancestor: SceneNode | undefined = n;
      while (ancestor) {
        if (visited.has(ancestor.id)) fail("RULE_VIOLATION", "Parent cycle");
        visited.add(ancestor.id);
        if (ancestor.locked) fail("RULE_VIOLATION", `Node ${id} is locked`);
        ancestor = ancestor.parentId === null ? undefined : nodes.get(ancestor.parentId);
      }
    }
    return n;
  };
  const getEdge = (id: Id): SceneEdge => {
    alive(id);
    return edges.get(id) ?? fail("NOT_FOUND", `Edge ${id} was not found`);
  };
  const endpointTargets = (e: Pick<SceneEdge, "a" | "b">): void => {
    for (const endpoint of [e.a, e.b])
      if (endpoint.kind === "bound") getNode(endpoint.target, false);
  };
  try {
    const max = env.maxOps ?? LIMITS.opsPerTransaction;
    if (!Number.isInteger(max) || max < 0) fail("VALIDATION", "Invalid operation limit");
    if (ops.length > max) {
      target = operationId(ops[max]);
      fail("TOO_LARGE", "Too many operations");
    }
    for (const op of ops) {
      target = operationId(op);
      if (!validOperation(op)) fail("VALIDATION", "Malformed operation");
      const undo: Op[] = [];
      switch (op.op) {
        case "node.add": {
          const n = op.node;
          alive(n.id);
          if (nodes.has(n.id) || edges.has(n.id)) fail("VALIDATION", "Object id is already in use");
          if (n.parentId !== null) getNode(n.parentId);
          nodes.set(n.id, n);
          undo.push(...(n.locked ? [{ op: "node.lock", id: n.id, locked: false } as const] : []), {
            op: "node.remove",
            id: n.id,
          });
          break;
        }
        case "node.place": {
          const n = getNode(op.id);
          let parent = op.parentId;
          const visited = new Set<Id>([op.id]);
          while (parent !== null) {
            if (visited.has(parent)) fail("RULE_VIOLATION", "Parent cycle");
            visited.add(parent);
            const destination = getNode(parent, false);
            if (destination.locked) fail("RULE_VIOLATION", `Node ${destination.id} is locked`);
            parent = destination.parentId;
          }
          nodes.set(op.id, {
            ...n,
            parentId: op.parentId,
            order: op.order,
            ...(op.pose === undefined ? {} : { pose: op.pose }),
          });
          undo.push({
            op: "node.place",
            id: n.id,
            parentId: n.parentId,
            order: n.order,
            pose: n.pose,
          });
          break;
        }
        case "node.remove": {
          const n = getNode(op.id);
          if (
            [...nodes.values()].some((child) => child.parentId === n.id) ||
            [...edges.values()].some((e) =>
              [e.a, e.b].some((end) => end.kind === "bound" && end.target === n.id),
            )
          )
            fail("VALIDATION", "Node still has children or bound edges");
          nodes.delete(n.id);
          removed.add(n.id);
          undo.push({ op: "node.add", node: n });
          break;
        }
        case "node.lock": {
          const n = getNode(op.id, false);
          const { locked, ...rest } = n;
          nodes.set(n.id, op.locked ? { ...rest, locked: true } : rest);
          undo.push({ op: "node.lock", id: n.id, locked: locked ?? false });
          break;
        }
        case "node.assets": {
          const n = getNode(op.id);
          for (const id of op.assetIds) {
            alive(id);
            if (!assets.has(id)) fail("NOT_FOUND", `Asset ${id} was not found`);
          }
          nodes.set(n.id, { ...n, assetIds: op.assetIds });
          undo.push({ op: "node.assets", id: n.id, assetIds: n.assetIds });
          break;
        }
        case "edge.put": {
          alive(op.id);
          if (nodes.has(op.id)) fail("VALIDATION", "Object id is already in use");
          endpointTargets(op);
          const old = edges.get(op.id);
          edges.set(op.id, {
            id: op.id,
            type: op.type,
            v: op.v,
            a: op.a,
            b: op.b,
            order: op.order,
            props: op.props,
            texts: old?.texts ?? op.texts ?? {},
          });
          undo.push(old ? { op: "edge.put", ...old } : { op: "edge.remove", id: op.id });
          break;
        }
        case "edge.remove": {
          const old = getEdge(op.id);
          edges.delete(op.id);
          removed.add(op.id);
          undo.push({ op: "edge.put", ...old });
          break;
        }
        case "asset.attach": {
          alive(op.assetId);
          if (!assets.has(op.assetId)) {
            const metadata = env.assetInfo?.(op.assetId);
            if (!metadata) fail("NOT_FOUND", "Asset metadata was not found");
            else if (metadata.id !== op.assetId) fail("VALIDATION", "Asset metadata id mismatch");
            else assets.set(op.assetId, metadata);
          }
          break;
        }
        case "field.set":
        case "field.unset": {
          const old = op.target === "node" ? getNode(op.id) : getEdge(op.id);
          const edited = editField(old, op);
          if (op.target === "node") nodes.set(op.id, { ...getNode(op.id), props: edited.props });
          else edges.set(op.id, { ...getEdge(op.id), props: edited.props });
          undo.push(...edited.inverse);
          break;
        }
        case "text.replaceIf":
        case "text.edit": {
          const id = "nodeId" in op.at ? op.at.nodeId : op.at.edgeId;
          const old = "nodeId" in op.at ? getNode(id) : getEdge(id);
          const key = textKey(op.at);
          const current = Object.hasOwn(old.texts, key) ? (old.texts[key] ?? "") : "";
          let text: string;
          if (op.op === "text.replaceIf") {
            if (sha256Utf8(current) !== op.expectedHash)
              fail("CONFLICT", "Text hash does not match");
            text = op.text;
          } else {
            if (!env.textEngine) return fail("VALIDATION", "text.edit requires a text engine");
            const result = env.textEngine(current, op);
            if (!result.ok) return fail(result.problem.code, result.problem.message);
            if (typeof result.value !== "string")
              return fail("VALIDATION", "Text engine did not return text");
            text = result.value;
          }
          const texts =
            text === ""
              ? Object.fromEntries(Object.entries(old.texts).filter(([name]) => name !== key))
              : { ...old.texts, [key]: text };
          if ("nodeId" in op.at) nodes.set(id, { ...getNode(id), texts });
          else edges.set(id, { ...getEdge(id), texts });
          undo.push({
            op: "text.replaceIf",
            at: op.at,
            expectedHash: sha256Utf8(text),
            text: current,
          });
          break;
        }
        case "domain.run":
        case "history.undo":
        case "history.redo":
          fail("VALIDATION", "Operation must be expanded first");
      }
      if (target !== undefined) affected.add(target);
      inverse = [...undo, ...inverse];
    }
    return {
      ok: true,
      value: {
        scene: {
          ...scene,
          nodes: [...nodes.values()],
          edges: [...edges.values()],
          assets: [...assets.values()],
        },
        affected: [...affected],
        removed: [...removed].filter((id) => !nodes.has(id) && !edges.has(id)),
        inverse,
      },
    };
  } catch (error) {
    if (!(error instanceof Failure)) throw error;
    return {
      ok: false,
      problem: {
        code: error.code,
        message: error.message,
        requestId: env.requestId,
        retryable: false,
        ...(target === undefined ? {} : { affected: [target] }),
      },
    };
  }
}
