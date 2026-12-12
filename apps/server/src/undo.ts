import { LIMITS } from "@blanco/model";
import type { Id, Op, Result, Role, Scene } from "@blanco/model";
import type { RuleSet } from "@blanco/rules";
import { runTransaction } from "@blanco/rules";
import { problem } from "./problems.ts";
import type { CommitRecord } from "./storage.ts";

export interface HistoryRequest {
  readonly target: CommitRecord;
  readonly later: readonly CommitRecord[];
  readonly scene: Scene;
  readonly tombstones: ReadonlySet<Id>;
  readonly rules: RuleSet;
  readonly role: Role;
  readonly actorId: string;
  readonly now: number;
  readonly requestId: string;
}

export interface SkippedField {
  readonly id: Id;
  readonly field: string;
  readonly reason: string;
}

export interface HistoryPlan {
  readonly ops: readonly Op[];
  readonly skipped: readonly SkippedField[];
  readonly outcome: "applied" | "partial" | "noop";
  readonly restored: readonly Id[];
}

interface Descriptor {
  readonly target: "node" | "edge";
  readonly id: Id;
  readonly paths: readonly (readonly string[])[];
  readonly existence: boolean;
}

function pathPrefix(left: readonly string[], right: readonly string[]): boolean {
  if (left.length > right.length) return false;
  return left.every((part, index) => part === right[index]);
}

function overlap(left: Descriptor, right: Descriptor): boolean {
  if (left.target !== right.target || left.id !== right.id) return false;
  if (left.existence || right.existence) return true;
  return left.paths.some((a) => right.paths.some((b) => pathPrefix(a, b) || pathPrefix(b, a)));
}

function descriptor(op: Op): Descriptor | undefined {
  switch (op.op) {
    case "node.add":
      return { target: "node", id: op.node.id, paths: [], existence: true };
    case "node.remove":
      return { target: "node", id: op.id, paths: [], existence: true };
    case "node.place":
      return {
        target: "node",
        id: op.id,
        paths: [["pose"], ["parentId"], ["order"]],
        existence: false,
      };
    case "node.lock":
      return { target: "node", id: op.id, paths: [["locked"]], existence: false };
    case "node.assets":
      return { target: "node", id: op.id, paths: [["assetIds"]], existence: false };
    case "edge.put":
      return {
        target: "edge",
        id: op.id,
        paths: [["type"], ["v"], ["a"], ["b"], ["order"], ["props"]],
        existence: false,
      };
    case "edge.remove":
      return { target: "edge", id: op.id, paths: [], existence: true };
    case "field.set":
    case "field.unset":
      return { target: op.target, id: op.id, paths: [["props", ...op.path]], existence: false };
    case "text.replaceIf":
    case "text.edit":
      return "nodeId" in op.at
        ? { target: "node", id: op.at.nodeId, paths: [["texts", op.at.field]], existence: false }
        : { target: "edge", id: op.at.edgeId, paths: [["texts", op.at.field]], existence: false };
    case "asset.attach":
    case "domain.run":
    case "history.undo":
    case "history.redo":
      return undefined;
  }
}

function opId(op: Op): Id | undefined {
  if (op.op === "node.add") return op.node.id;
  if (op.op === "field.set" || op.op === "field.unset") return op.id;
  if (op.op === "text.replaceIf" || op.op === "text.edit")
    return "nodeId" in op.at ? op.at.nodeId : op.at.edgeId;
  return "id" in op ? op.id : undefined;
}

function opField(op: Op): string {
  switch (op.op) {
    case "node.add":
    case "node.remove":
      return "node";
    case "edge.put":
    case "edge.remove":
      return "edge";
    case "node.place":
      return "pose";
    case "node.lock":
      return "locked";
    case "node.assets":
      return "assetIds";
    case "field.set":
    case "field.unset":
      return op.path.join(".");
    case "text.replaceIf":
    case "text.edit":
      return op.at.field;
    case "asset.attach":
    case "domain.run":
    case "history.undo":
    case "history.redo":
      return "value";
  }
}

function restoredId(op: Op): Id | undefined {
  if (op.op === "node.add") return op.node.id;
  if (op.op === "edge.put") return op.id;
  return undefined;
}

/** Plan the inverse of a committed transaction. [arch p15, R-19] Writer-eligible inverses are
 * validated as one transaction first; only an aggregate refusal falls back to skipping groups. */
export function planInverse(input: HistoryRequest): Result<HistoryPlan> {
  if (input.target.actorId !== input.actorId)
    return {
      ok: false,
      problem: problem(
        "PERMISSION_DENIED",
        "Only the author can undo this transaction",
        input.requestId,
      ),
    };
  const later = input.later;
  const skipped: SkippedField[] = [];
  const eligible: Op[] = [];
  for (const op of input.target.undo) {
    const candidate = descriptor(op);
    const conflictWithLater =
      candidate &&
      later.some((commit) =>
        commit.ops.some((write) => {
          const other = descriptor(write);
          return other ? overlap(candidate, other) : false;
        }),
      );
    if (conflictWithLater) {
      skipped.push({
        id: opId(op) ?? input.target.txnId,
        field: opField(op),
        reason: "A newer transaction changed this field",
      });
      continue;
    }
    eligible.push(op);
  }
  if (eligible.length === 0) {
    return { ok: true, value: { ops: [], skipped, outcome: "noop", restored: [] } };
  }

  const restoredNow = new Set<Id>();
  for (const op of eligible) {
    const id = restoredId(op);
    if (id !== undefined && input.tombstones.has(id)) restoredNow.add(id);
  }
  const aggregate = runTransaction(input.rules, {
    context: {
      scene: input.scene,
      actorId: input.actorId,
      role: input.role,
      now: input.now,
      readPrivate: () => undefined,
    },
    ops: eligible,
    restoredIds: restoredNow,
    env: {
      requestId: input.requestId,
      maxOps: Math.max(eligible.length, LIMITS.opsPerTransaction),
      isTombstoned: (id) => input.tombstones.has(id) && !restoredNow.has(id),
    },
  });
  if (aggregate.ok) {
    return {
      ok: true,
      value: {
        ops: eligible,
        skipped,
        outcome: skipped.length === 0 ? "applied" : "partial",
        restored: [...restoredNow],
      },
    };
  }

  let scene = input.scene;
  let tombstones = new Set(input.tombstones);
  const restored = new Set<Id>();
  const accepted: Op[] = [];
  for (const op of eligible) {
    const attemptTombstones = new Set(tombstones);
    const id = restoredId(op);
    const restoredIdForOp = id !== undefined && tombstones.has(id) ? id : undefined;
    if (restoredIdForOp) attemptTombstones.delete(restoredIdForOp);
    const result = runTransaction(input.rules, {
      context: {
        scene,
        actorId: input.actorId,
        role: input.role,
        now: input.now,
        readPrivate: () => undefined,
      },
      ops: [op],
      ...(restoredIdForOp ? { restoredIds: new Set([restoredIdForOp]) } : {}),
      env: { requestId: input.requestId, isTombstoned: (id) => attemptTombstones.has(id) },
    });
    if (!result.ok) {
      skipped.push({
        id: opId(op) ?? input.target.txnId,
        field: opField(op),
        reason: result.problem.message,
      });
      continue;
    }
    scene = result.value.applied.scene;
    tombstones = attemptTombstones;
    for (const id of result.value.applied.removed) tombstones.add(id);
    if (restoredIdForOp) {
      tombstones.delete(restoredIdForOp);
      restored.add(restoredIdForOp);
    }
    accepted.push(op);
  }

  const outcome =
    accepted.length === 0
      ? "noop"
      : skipped.length > 0 || accepted.length < eligible.length
        ? "partial"
        : "applied";
  return {
    ok: true,
    value: { ops: accepted, skipped, outcome, restored: [...restored] },
  };
}
