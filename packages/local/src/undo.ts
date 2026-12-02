import { HISTORY_STACK_LIMIT, textKey } from "@blanco/model";
import type { HistoryRedoOp, HistoryUndoOp, Id, Op } from "@blanco/model";
import type { Settlement } from "@blanco/session";
import type { JournalRecord } from "./store";

/** [draft] Maximum number of recent ordinary transactions eligible for undo. */
export const MAX_UNDO_WINDOW = HISTORY_STACK_LIMIT;

export type SkippedField = Settlement["skipped"][number];

export interface HistoryPlan {
  readonly ops: readonly Op[];
  readonly targetTxnId: string;
  readonly exemptTombstoneIds: ReadonlySet<Id>;
  readonly markUndoneTxnIds?: readonly string[];
  readonly clearUndoneTxnIds?: readonly string[];
}

/**
 * Newest live (not undone) ordinary record of the board within the window,
 * if its actor matches `actorId`; otherwise `null`. [draft]
 */
export function findUndoTarget(journal: readonly JournalRecord[], actorId: Id): string | null {
  let seenOrdinary = 0;
  for (let i = journal.length - 1; i >= 0; i -= 1) {
    const record = journal[i];
    if (!record || record.reverses !== undefined) continue;
    seenOrdinary += 1;
    if (seenOrdinary > MAX_UNDO_WINDOW) return null;
    if (record.undoneBy === undefined) {
      return record.actorId === actorId ? record.txnId : null;
    }
  }
  return null;
}

/** Top of the redo stack for `actorId`; any ordinary commit empties the stack. [draft] */
export function findRedoTarget(journal: readonly JournalRecord[], actorId: Id): string | null {
  const byTxnId = new Map(journal.map((record) => [record.txnId, record]));
  for (let i = journal.length - 1; i >= 0; i -= 1) {
    const record = journal[i];
    if (!record) continue;
    if (record.reverses === undefined) return null;
    if (record.actorId !== actorId) continue;
    const target = byTxnId.get(record.reverses);
    if (target?.undoneBy === record.txnId) return target.txnId;
  }
  return null;
}

function deletedIds(records: readonly JournalRecord[]): ReadonlySet<Id> {
  return new Set(
    records.flatMap(({ ops }) =>
      ops.flatMap((op) => (op.op === "node.remove" || op.op === "edge.remove" ? [op.id] : [])),
    ),
  );
}

export function planHistoryOp(
  op: HistoryUndoOp | HistoryRedoOp,
  journal: readonly JournalRecord[],
  actorId: Id,
): HistoryPlan | null {
  const byTxnId = new Map(journal.map((record) => [record.txnId, record]));

  if (op.op === "history.undo") {
    const targetTxnId = findUndoTarget(journal, actorId);
    if (targetTxnId === null || op.txnId !== targetTxnId) return null;
    const target = byTxnId.get(targetTxnId);
    if (!target) return null;

    // A group is an uninterrupted run in the original journal. History records,
    // other actors, and different/absent group IDs close that run (ruling 4).
    const members: JournalRecord[] = [target];
    if (target.undoGroup !== undefined) {
      for (let i = journal.indexOf(target) - 1; i >= 0; i -= 1) {
        const member = journal[i];
        if (
          member?.actorId !== actorId ||
          member.reverses !== undefined ||
          member.undoneBy !== undefined ||
          member.undoGroup !== target.undoGroup
        )
          break;
        members.push(member);
      }
    }

    return {
      ops: members.flatMap((m) => m.undo),
      targetTxnId: target.txnId,
      exemptTombstoneIds: deletedIds(members),
      markUndoneTxnIds: members.map((m) => m.txnId),
    };
  }

  const targetTxnId = findRedoTarget(journal, actorId);
  if (targetTxnId === null || op.txnId !== targetTxnId) return null;
  const target = byTxnId.get(targetTxnId);
  if (!target?.undoneBy) return null;
  const undoRecord = byTxnId.get(target.undoneBy);
  if (!undoRecord) return null;

  const clearUndoneTxnIds = journal
    .filter((r) => r.undoneBy === undoRecord.txnId)
    .map((r) => r.txnId);

  return {
    ops: undoRecord.undo,
    targetTxnId: target.txnId,
    exemptTombstoneIds: deletedIds([undoRecord]),
    clearUndoneTxnIds,
  };
}

function opTargetAndField(op: Op, fallbackId: Id): { readonly id: Id; readonly field: string } {
  switch (op.op) {
    case "node.add":
      return { id: op.node.id, field: "exists" };
    case "node.remove":
    case "edge.remove":
      return { id: op.id, field: "exists" };
    case "node.place":
      return { id: op.id, field: "placement" };
    case "node.lock":
      return { id: op.id, field: "locked" };
    case "node.assets":
      return { id: op.id, field: "assetIds" };
    case "field.set":
    case "field.unset":
      return { id: op.id, field: `props.${op.path.join(".")}` };
    case "text.edit":
    case "text.replaceIf":
      return { id: "nodeId" in op.at ? op.at.nodeId : op.at.edgeId, field: textKey(op.at) };
    case "edge.put":
      return { id: op.id, field: "edge" };
    case "asset.attach":
      return { id: op.assetId, field: "asset" };
    case "domain.run":
    case "history.undo":
    case "history.redo":
      return { id: fallbackId, field: "transaction" };
  }
}

export function skipAllOps(ops: readonly Op[], reason: string, fallbackId: Id): SkippedField[] {
  return ops.map((op) => ({ ...opTargetAndField(op, fallbackId), reason }));
}
