import type { HistoryRedoOp, HistoryUndoOp, HttpBodies, Op, SubmitOp } from "@blanco/model";
import type { SharedHistoryPort } from "./phase2-contracts";
import { Listeners } from "./values";

type HistoryOperation = HistoryUndoOp | HistoryRedoOp;
type Heads = HttpBodies["myHistoryResponse"];

export function isHistoryOp(op: Op): op is HistoryOperation {
  return op.op === "history.undo" || op.op === "history.redo";
}

export function ordinaryOps(ops: readonly Op[]): readonly Exclude<Op, HistoryOperation>[] {
  return ops.filter((op) => !isHistoryOp(op));
}

/** A queued history request must retain the original revision across reloads and retries. */
export function restoreSubmitOps(ops: readonly Op[]): readonly SubmitOp[] | undefined {
  const history = ops.find(isHistoryOp);
  if (!history) return ordinaryOps(ops);
  if (
    ops.length !== 1 ||
    !("expectedRevision" in history) ||
    typeof history.expectedRevision !== "number" ||
    !Number.isSafeInteger(history.expectedRevision) ||
    history.expectedRevision < 0
  ) {
    return undefined;
  }
  return [{ ...history, expectedRevision: history.expectedRevision }];
}

function record(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validHead(value: unknown): boolean {
  if (!record(value)) return false;
  if (value["kind"] === "target")
    return typeof value["txnId"] === "string" && value["txnId"].length > 0;
  const reason = value["reason"];
  return (
    value["kind"] === "unavailable" &&
    (reason === "empty" || reason === "expired" || reason === "new-epoch")
  );
}

/** Per-session R-25 history view. Targets become usable only on a confirmed room prefix. */
export class SharedHistory {
  private readonly changes = new Listeners<void>();
  private heads: Heads | undefined;
  private visible: Heads | undefined;
  private requiredSeq = 0;
  private fresh = false;

  readonly port: SharedHistoryPort = {
    undoTarget: () => this.target("undo"),
    redoTarget: () => this.target("redo"),
    unavailableReason: (action) => {
      const head = this.visible?.[action];
      return head?.kind === "unavailable" ? head.reason : undefined;
    },
    subscribe: (listener) => this.changes.add(listener),
  };

  private target(action: "undo" | "redo"): string | null {
    const head = this.visible?.[action];
    return head?.kind === "target" ? head.txnId : null;
  }

  revisionFor(op: HistoryOperation): number | undefined {
    const action = op.op === "history.undo" ? "undo" : "redo";
    return this.target(action) === op.txnId ? this.visible?.revision : undefined;
  }

  invalidate(seq: number): void {
    this.requiredSeq = Math.max(this.requiredSeq, seq);
    this.fresh = false;
  }

  accept(body: Heads, boardId: string, actorId: string, epoch: number): void {
    if (
      !record(body) ||
      body.boardId !== boardId ||
      body.actorId !== actorId ||
      body.epoch !== epoch ||
      !Number.isSafeInteger(body.revision) ||
      body.revision < 0 ||
      !Number.isSafeInteger(body.asOfSeq) ||
      body.asOfSeq < this.requiredSeq ||
      !validHead(body.undo) ||
      !validHead(body.redo)
    ) {
      return;
    }
    const prior = this.heads;
    if (
      prior &&
      (body.revision < prior.revision ||
        (body.revision === prior.revision && body.asOfSeq < prior.asOfSeq))
    ) {
      return;
    }
    this.heads = body;
    this.fresh = true;
  }

  refresh(available: boolean, seq: number): boolean {
    const next =
      available && this.fresh && this.heads && this.heads.asOfSeq <= seq ? this.heads : undefined;
    if (next === this.visible) return false;
    this.visible = next;
    this.changes.emit(undefined);
    return true;
  }

  reset(): void {
    this.heads = undefined;
    this.requiredSeq = 0;
    this.invalidate(0);
  }

  close(): void {
    this.reset();
    this.changes.clear();
  }
}
