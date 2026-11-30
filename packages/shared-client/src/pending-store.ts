import type { Id, Op, Result, Txn } from "@blanco/model";
import type { Draft } from "@blanco/session";
import { copy, err, failure, fingerprint, ok } from "./values";

export interface PendingScope {
  readonly boardId: Id;
  readonly actorId: Id;
}

export interface PendingRecord {
  readonly txn: Txn;
  /** Journal operations, with full field state for pending text edits. */
  readonly normalized: readonly Op[];
  readonly inverse: readonly Op[];
  readonly description?: string;
  readonly submittedAt: number;
  readonly sent: boolean;
}

export interface PendingSnapshot {
  readonly pending: readonly PendingRecord[];
  readonly drafts: readonly Draft[];
}

/** [draft] Queue and draft writes resolve after the backing store commits the whole operation. */
export interface PendingStore {
  load(scope: PendingScope): Promise<Result<PendingSnapshot>>;
  queue(scope: PendingScope, entry: PendingRecord): Promise<Result<void>>;
  markSent(scope: PendingScope, txn: Txn): Promise<Result<void>>;
  complete(scope: PendingScope, txn: Txn): Promise<Result<void>>;
  isolate(scope: PendingScope, draft: Draft): Promise<Result<void>>;
  discard(scope: PendingScope, draft: Draft): Promise<Result<void>>;
}

function key(scope: PendingScope, epoch: number, id: string): string {
  return JSON.stringify([scope.boardId, epoch, id]);
}

function belongs(a: PendingScope, b: PendingScope): boolean {
  return a.boardId === b.boardId && a.actorId === b.actorId;
}

/** [draft] An explicitly retained in-memory store can reopen work during the same host lifetime. */
export function createMemoryPendingStore(): PendingStore {
  const pending = new Map<string, { scope: PendingScope; record: PendingRecord }>();
  const drafts = new Map<string, { scope: PendingScope; draft: Draft }>();
  const draftKey = (scope: PendingScope, draft: Draft): string =>
    JSON.stringify([scope.boardId, scope.actorId, draft.epoch, draft.txnId]);
  const success = () => Promise.resolve(ok(undefined));
  const conflict = (id: string) =>
    Promise.resolve(err(failure("ID_REUSE", id, "The pending transaction id is already in use")));
  const missing = (id: string) =>
    Promise.resolve(err(failure("NOT_FOUND", id, "The pending transaction is missing")));
  return {
    load(scope) {
      return Promise.resolve(
        ok({
          pending: [...pending.values()]
            .filter((item) => belongs(item.scope, scope))
            .map(({ record }) => record),
          drafts: [...drafts.values()]
            .filter((item) => belongs(item.scope, scope))
            .map(({ draft }) => draft),
        }),
      );
    },
    queue(scope, entry) {
      const { txn } = entry;
      const id = key(scope, txn.epoch, txn.id);
      const prior = pending.get(id);
      if (txn.boardId !== scope.boardId) return missing(txn.id);
      if (prior)
        return belongs(prior.scope, scope) && fingerprint(prior.record.txn) === fingerprint(txn)
          ? success()
          : conflict(txn.id);
      pending.set(id, copy({ scope, record: entry }));
      return success();
    },
    markSent(scope, txn) {
      const id = key(scope, txn.epoch, txn.id);
      const entry = pending.get(id);
      if (!entry || txn.boardId !== scope.boardId) return missing(txn.id);
      if (!belongs(entry.scope, scope)) return conflict(txn.id);
      pending.set(id, copy({ scope, record: { ...entry.record, sent: true } }));
      return success();
    },
    complete(scope, txn) {
      const id = key(scope, txn.epoch, txn.id);
      const entry = pending.get(id);
      if (txn.boardId !== scope.boardId) return missing(txn.id);
      if (entry && !belongs(entry.scope, scope)) return conflict(txn.id);
      pending.delete(id);
      return success();
    },
    isolate(scope, draft) {
      const id = key(scope, draft.epoch, draft.txnId);
      const entry = pending.get(id);
      if (entry && !belongs(entry.scope, scope)) return conflict(draft.txnId);
      const index = draftKey(scope, draft);
      if (!entry) return drafts.has(index) ? success() : missing(draft.txnId);
      drafts.set(index, copy({ scope, draft }));
      pending.delete(id);
      return success();
    },
    discard(scope, draft) {
      drafts.delete(draftKey(scope, draft));
      return success();
    },
  };
}
