import type { AckFrame, HistoryRedoOp, HistoryUndoOp, Op, Txn } from "@blanco/model";
import type { HistoryPort } from "@blanco/session";
import { Listeners } from "./values";

export function isHistoryOp(op: Op): op is HistoryUndoOp | HistoryRedoOp {
  return op.op === "history.undo" || op.op === "history.redo";
}

interface ConfirmedEdit {
  readonly id: string;
  readonly op: HistoryUndoOp | HistoryRedoOp | undefined;
  readonly changed: boolean;
}

/** [draft] Tracks this session's confirmed submissions. The server owns inverse validation. */
export class SharedHistory {
  private readonly changes = new Listeners<void>();
  private readonly confirmed = new Map<number, ConfirmedEdit>();
  private readonly undo: string[] = [];
  private readonly redo: string[] = [];
  private undoTarget: string | null = null;
  private redoTarget: string | null = null;

  readonly port: HistoryPort = {
    undoTarget: () => this.undoTarget,
    redoTarget: () => this.redoTarget,
    subscribe: (listener) => this.changes.add(listener),
  };

  confirm(txn: Txn, ack: AckFrame): void {
    this.confirmed.set(ack.seq, {
      id: txn.id,
      op: txn.ops.find(isHistoryOp),
      changed: ack.outcome !== "noop",
    });
  }

  refresh(quiet: boolean, available: boolean): void {
    if (quiet) {
      // Receipts may arrive in a different order from commits.
      for (const [, edit] of [...this.confirmed].sort(([a], [b]) => a - b)) {
        if (!edit.op) {
          if (edit.changed) {
            this.undo.push(edit.id);
            this.redo.length = 0;
          }
          continue;
        }
        const [source, destination] =
          edit.op.op === "history.undo" ? [this.undo, this.redo] : [this.redo, this.undo];
        const index = source.lastIndexOf(edit.op.txnId);
        if (index < 0) continue;
        source.splice(index, 1);
        if (edit.changed) destination.push(edit.id);
      }
      this.confirmed.clear();
    }
    const undo = available ? (this.undo.at(-1) ?? null) : null;
    const redo = available ? (this.redo.at(-1) ?? null) : null;
    if (undo === this.undoTarget && redo === this.redoTarget) return;
    this.undoTarget = undo;
    this.redoTarget = redo;
    this.changes.emit(undefined);
  }

  reset(): void {
    this.confirmed.clear();
    this.undo.length = 0;
    this.redo.length = 0;
  }

  close(): void {
    this.reset();
    this.changes.clear();
  }
}
