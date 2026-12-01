import type { HistoryHead, Id } from "@blanco/model";

const HISTORY_STACK_LIMIT = 100;

export interface HistoryStack {
  readonly entries: readonly Id[];
  readonly trimmed: boolean;
}

export interface ActorHistory {
  readonly revision: number;
  readonly undo: HistoryStack;
  readonly redo: HistoryStack;
}

export function emptyHistory(): ActorHistory {
  return {
    revision: 0,
    undo: { entries: [], trimmed: false },
    redo: { entries: [], trimmed: false },
  };
}

export function historyHead(stack: HistoryStack, newEpoch: boolean): HistoryHead {
  const txnId = stack.entries.at(-1);
  if (txnId !== undefined) return { kind: "target", txnId };
  return {
    kind: "unavailable",
    reason: stack.trimmed ? "expired" : newEpoch ? "new-epoch" : "empty",
  };
}

function push(stack: HistoryStack, txnId: Id): HistoryStack {
  const entries = [...stack.entries, txnId];
  return {
    entries: entries.slice(-HISTORY_STACK_LIMIT),
    trimmed: stack.trimmed || entries.length > HISTORY_STACK_LIMIT,
  };
}

export function recordHistoryEdit(
  current: ActorHistory,
  txnId: Id,
  undoable: boolean,
): ActorHistory | undefined {
  if (!undoable && current.redo.entries.length === 0 && !current.redo.trimmed) return undefined;
  return {
    revision: current.revision + 1,
    undo: undoable ? push(current.undo, txnId) : current.undo,
    redo: { entries: [], trimmed: false },
  };
}

export function recordHistoryAction(
  current: ActorHistory,
  action: "undo" | "redo",
  txnId: Id,
  changed: boolean,
): ActorHistory {
  const destination = action === "undo" ? "redo" : "undo";
  const source = current[action];
  const remaining = { ...source, entries: source.entries.slice(0, -1) };
  const inverse = changed ? push(current[destination], txnId) : current[destination];
  const revision = current.revision + 1;
  return action === "undo"
    ? { revision, undo: remaining, redo: inverse }
    : { revision, undo: inverse, redo: remaining };
}
