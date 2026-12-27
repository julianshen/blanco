import { sha256Utf8, textKey } from "@blanco/model";
import type { Id, Op, Result, Txn } from "@blanco/model";
import type { Draft } from "@blanco/session";
import type { IndexedDbBackendOptions } from "./idb-backend";
import {
  boardPrefixRange,
  commitQueued,
  databaseAccess,
  idbRequest,
  mapErrorCode,
  runTx,
} from "./idb";
import { canonicalOps, problem } from "./json";
import { REOPEN_ORDER, WRITE_GROUPS } from "./store";
import type { DraftRecord, JournalRecord, OutboxRecord, TxnDraftRecord } from "./store";

interface Scope {
  readonly boardId: Id;
  readonly actorId: Id;
}

// Older shared journals used "" for both an omitted and an empty description.
// Keep the old omission default for those rows and record presence for new writes.
interface PendingJournal extends JournalRecord {
  readonly hasWireDescription?: boolean;
}

function wireDescription(row: PendingJournal): string | undefined {
  const present = row.hasWireDescription ?? row.description !== "";
  return present ? row.description : undefined;
}

interface PendingRecord {
  readonly txn: Txn;
  readonly normalized: readonly Op[];
  readonly inverse: readonly Op[];
  readonly description?: string;
  readonly submittedAt: number;
  readonly sent: boolean;
}

interface PendingSnapshot {
  readonly pending: readonly PendingRecord[];
  readonly drafts: readonly Draft[];
}

/** [draft] Structural counterpart of the shared client's port. */
export interface IndexedDbPendingStore {
  load(scope: Scope): Promise<Result<PendingSnapshot>>;
  queue(scope: Scope, entry: PendingRecord): Promise<Result<void>>;
  markSent(scope: Scope, txn: Txn): Promise<Result<void>>;
  complete(scope: Scope, txn: Txn): Promise<Result<void>>;
  isolate(scope: Scope, draft: Draft): Promise<Result<void>>;
  discard(scope: Scope, draft: Draft): Promise<Result<void>>;
}

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function transactionKey(boardId: Id, epoch: number, txnId: string): IDBValidKey {
  return [boardId, epoch, txnId];
}

function draftKey(scope: Scope, draft: Pick<Draft, "epoch" | "txnId">): IDBValidKey {
  return [scope.boardId, scope.actorId, draft.epoch, draft.txnId];
}

function fieldKey(field: DraftRecord): IDBValidKey {
  return [field.boardId, field.actorId, field.nodeId, field.fieldKey];
}

function fieldDrafts(record: TxnDraftRecord): DraftRecord[] {
  const { boardId, actorId, isolatedAt: updatedAt } = record;
  const code = record.problem.code;
  const reason =
    code === "STALE_EPOCH" ? "old-epoch" : code === "DELETED" ? "deleted-target" : "rejected";
  return record.texts.map(({ at, text }) => ({
    boardId,
    actorId,
    nodeId: "nodeId" in at ? at.nodeId : at.edgeId,
    fieldKey: textKey(at),
    updatedAt,
    reason,
    at,
    text,
  }));
}

function ownDrafts(records: readonly TxnDraftRecord[], scope: Scope): TxnDraftRecord[] {
  return records
    .filter(({ boardId, actorId }) => boardId === scope.boardId && actorId === scope.actorId)
    .sort((a, b) => a.isolatedAt - b.isolatedAt);
}

function idConflict(id: string): Result<never> {
  return problem("ID_REUSE", id, "The pending transaction id is already in use");
}

function notFound(id: string): Result<never> {
  return problem("NOT_FOUND", id, "The pending transaction is missing");
}

async function keyedRecords(
  tx: IDBTransaction,
  key: IDBValidKey,
): Promise<{
  readonly outbox: OutboxRecord | undefined;
  readonly journal: PendingJournal | undefined;
}> {
  const outbox = (await idbRequest(tx.objectStore("outbox").get(key))) as OutboxRecord | undefined;
  const journal = (await idbRequest(tx.objectStore("journal").get(key))) as
    PendingJournal | undefined;
  return { outbox, journal };
}

/** [draft] Pending work and isolated drafts over the declared local IndexedDB stores. */
export function createIndexedDbPendingStore(
  options: IndexedDbBackendOptions,
): IndexedDbPendingStore {
  const getDb = databaseAccess(options);

  async function transact<T>(
    scope: Scope,
    stores: readonly string[],
    mode: IDBTransactionMode,
    body: (tx: IDBTransaction) => Promise<Result<T>>,
  ): Promise<Result<T>> {
    try {
      return await runTx(await getDb(), stores, mode, body);
    } catch (error) {
      const code = mapErrorCode(error);
      return problem(code, scope.boardId, "Could not access pending IndexedDB work");
    }
  }

  return {
    load(scope) {
      return transact(scope, REOPEN_ORDER, "readonly", async (db) => {
        const range = boardPrefixRange(scope.boardId);
        const all = (await idbRequest(db.objectStore("outbox").getAll(range))) as OutboxRecord[];
        const rows = all
          .filter(
            (r) =>
              r.boardId === scope.boardId &&
              r.actorId === scope.actorId &&
              (r.state === "queued" || r.state === "sent"),
          )
          .sort((a, b) => a.localSeq - b.localSeq);
        const journal = db.objectStore("journal");
        const pending: PendingRecord[] = [];
        for (const row of rows) {
          const details = (await idbRequest(
            journal.get(transactionKey(row.boardId, row.epoch, row.txnId)),
          )) as PendingJournal | undefined;
          if (details?.actorId !== scope.actorId)
            return problem(
              "UNAVAILABLE",
              row.txnId,
              "Pending journal record is missing or inconsistent",
            );
          const description = wireDescription(details);
          pending.push({
            txn: {
              boardId: row.boardId,
              epoch: row.epoch,
              baseSeq: row.baseSeq,
              id: row.txnId,
              ops: details.submitted,
              ...(description === undefined ? {} : { description }),
              ...(details.dependsOn.length ? { dependsOn: details.dependsOn } : {}),
            },
            normalized: details.ops,
            inverse: details.undo,
            submittedAt: details.at,
            sent: row.state === "sent",
            ...(details.description ? { description: details.description } : {}),
          });
        }
        const drafts = ownDrafts(
          (await idbRequest(db.objectStore("txnDrafts").getAll(range))) as TxnDraftRecord[],
          scope,
        ).map(
          ({ txnId, epoch, isolatedAt, problem: detail, ops, affected, texts, description }) => ({
            id: txnId,
            txnId,
            epoch,
            isolatedAt,
            problem: detail,
            ops,
            affected,
            texts,
            ...(description === undefined ? {} : { description }),
          }),
        );
        return ok({ pending, drafts });
      });
    },
    queue(scope, { txn, normalized, inverse, submittedAt, description, sent }) {
      if (txn.boardId !== scope.boardId) return Promise.resolve(notFound(txn.id));
      return transact(scope, WRITE_GROUPS.queueShared, "readwrite", async (db) => {
        const key = transactionKey(scope.boardId, txn.epoch, txn.id);
        const { outbox, journal } = await keyedRecords(db, key);
        const digest = sha256Utf8(canonicalOps(txn.ops));
        if (outbox || journal)
          return outbox?.actorId === scope.actorId &&
            journal?.actorId === scope.actorId &&
            journal.digest === digest &&
            wireDescription(journal) === txn.description &&
            outbox.baseSeq === txn.baseSeq &&
            canonicalOps(journal.dependsOn) === canonicalOps(txn.dependsOn ?? [])
            ? ok(undefined)
            : idConflict(txn.id);
        const rows = (await idbRequest(
          db.objectStore("outbox").getAll(boardPrefixRange(scope.boardId)),
        )) as OutboxRecord[];
        const localSeq =
          rows.reduce(
            (max, row) => (row.boardId === scope.boardId ? Math.max(max, row.localSeq) : max),
            0,
          ) + 1;
        const shared = { ...scope, epoch: txn.epoch, txnId: txn.id, localSeq };
        const queueRow: OutboxRecord = {
          ...shared,
          baseSeq: txn.baseSeq,
          state: sent ? "sent" : "queued",
          attempts: 0,
        };
        const journalRow: PendingJournal = {
          ...shared,
          ops: normalized,
          submitted: txn.ops,
          digest,
          dependsOn: txn.dependsOn ?? [],
          undo: inverse,
          at: submittedAt,
          description: txn.description ?? description ?? "",
          hasWireDescription: txn.description !== undefined,
        };
        await idbRequest(db.objectStore("journal").add(journalRow));
        db.objectStore("outbox").add(queueRow);
        commitQueued(db);
        return ok(undefined);
      });
    },
    markSent(scope, txn) {
      if (txn.boardId !== scope.boardId) return Promise.resolve(notFound(txn.id));
      return transact(scope, WRITE_GROUPS.queueShared, "readwrite", async (db) => {
        const store = db.objectStore("outbox");
        const prior = (await idbRequest(
          store.get(transactionKey(scope.boardId, txn.epoch, txn.id)),
        )) as OutboxRecord | undefined;
        if (!prior) return notFound(txn.id);
        if (prior.actorId !== scope.actorId) return idConflict(txn.id);
        const sent: OutboxRecord = { ...prior, state: "sent", attempts: prior.attempts + 1 };
        store.put(sent);
        commitQueued(db);
        return ok(undefined);
      });
    },
    complete(scope, txn) {
      if (txn.boardId !== scope.boardId) return Promise.resolve(notFound(txn.id));
      return transact(scope, WRITE_GROUPS.queueShared, "readwrite", async (db) => {
        const key = transactionKey(scope.boardId, txn.epoch, txn.id);
        const { outbox, journal } = await keyedRecords(db, key);
        if (!outbox) return ok(undefined);
        if (outbox.actorId !== scope.actorId || journal?.actorId !== scope.actorId)
          return idConflict(txn.id);
        await idbRequest(db.objectStore("journal").delete(key));
        db.objectStore("outbox").delete(key);
        commitQueued(db);
        return ok(undefined);
      });
    },
    isolate(
      scope,
      { epoch, txnId, problem: detail, ops, affected, texts, description, isolatedAt },
    ) {
      return transact(scope, WRITE_GROUPS.isolateShared, "readwrite", async (db) => {
        const key = transactionKey(scope.boardId, epoch, txnId);
        const { outbox, journal } = await keyedRecords(db, key);
        const draftStore = db.objectStore("txnDrafts");
        if (!outbox) {
          const existing = (await idbRequest(draftStore.get(draftKey(scope, { epoch, txnId })))) as
            TxnDraftRecord | undefined;
          return existing ? ok(undefined) : notFound(txnId);
        }
        if (outbox.actorId !== scope.actorId || journal?.actorId !== scope.actorId)
          return idConflict(txnId);
        const record: TxnDraftRecord = {
          ...scope,
          epoch,
          txnId,
          problem: detail,
          ops,
          affected,
          texts,
          isolatedAt,
          ...(description === undefined ? {} : { description }),
        };
        const fields = db.objectStore("drafts");
        await idbRequest(draftStore.put(record));
        for (const field of fieldDrafts(record)) await idbRequest(fields.put(field));
        await idbRequest(db.objectStore("journal").delete(key));
        db.objectStore("outbox").delete(key);
        commitQueued(db);
        return ok(undefined);
      });
    },
    discard(scope, draft) {
      return transact(scope, WRITE_GROUPS.isolateShared, "readwrite", async (db) => {
        const drafts = db.objectStore("txnDrafts");
        const key = draftKey(scope, draft);
        const prior = (await idbRequest(drafts.get(key))) as TxnDraftRecord | undefined;
        if (!prior) return ok(undefined);
        const fields = db.objectStore("drafts");
        const siblings = ownDrafts(
          (await idbRequest(drafts.getAll(boardPrefixRange(scope.boardId)))) as TxnDraftRecord[],
          scope,
        );
        const remaining = new Map(
          siblings
            .filter((row) => row.epoch !== prior.epoch || row.txnId !== prior.txnId)
            .flatMap(fieldDrafts)
            .map((field) => [JSON.stringify(fieldKey(field)), field]),
        );
        for (const field of fieldDrafts(prior)) {
          const address = fieldKey(field);
          const current = (await idbRequest(fields.get(address))) as DraftRecord | undefined;
          if (
            current?.updatedAt !== field.updatedAt ||
            current.text !== field.text ||
            current.reason !== field.reason
          )
            continue;
          const replacement = remaining.get(JSON.stringify(address));
          if (replacement) await idbRequest(fields.put(replacement));
          else await idbRequest(fields.delete(address));
        }
        drafts.delete(key);
        commitQueued(db);
        return ok(undefined);
      });
    },
  };
}
