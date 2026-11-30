import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { Engine, ExportPolicy, Id, JsonValue, Op, Role } from "@blanco/model";

const SCHEMA_URL = new URL("../../../contracts-draft/storage.sql", import.meta.url);

export interface BoardRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly title: string;
  readonly epoch: number;
  readonly head: number;
  readonly aclRev: number;
  readonly rulesVersion: string;
  readonly engine: Engine;
  readonly exportPolicy: ExportPolicy;
}

export interface MemberRecord {
  readonly boardId: string;
  readonly actorId: string;
  readonly role: Role;
}

export interface IdempotencyRecord {
  readonly payloadDigest: Uint8Array;
  readonly status: number;
  readonly response: unknown;
}

export type CreateBoardResult =
  | { readonly kind: "created"; readonly status: number; readonly response: unknown }
  | { readonly kind: "replayed"; readonly status: number; readonly response: unknown }
  | { readonly kind: "conflict" };

export interface NewBoard {
  readonly id: string;
  readonly tenantId: string;
  readonly title: string;
  readonly ownerId: string;
  readonly rulesVersion: string;
  readonly engine: Engine;
  readonly exportPolicy: ExportPolicy;
  readonly idempotency: {
    readonly tenantId: string;
    readonly actorId: string;
    readonly route: string;
    readonly requestKey: string;
    readonly payloadDigest: Uint8Array;
    readonly status: number;
    readonly response: unknown;
  };
}

export interface NewTicket {
  readonly ticketHash: Uint8Array;
  readonly boardId: string;
  readonly actorId: string;
  readonly expiresAt: Date;
}

export interface ConsumedTicket {
  readonly boardId: string;
  readonly actorId: string;
}

export interface ReceiptRecord {
  readonly boardId: string;
  readonly txnId: string;
  readonly actorId: string;
  readonly payloadDigest: Uint8Array;
  readonly accepted: boolean;
  readonly epoch: number | null;
  readonly seq: number | null;
  readonly result: unknown;
}

export interface CommitRecord {
  readonly boardId: string;
  readonly epoch: number;
  readonly seq: number;
  readonly txnId: string;
  readonly actorId: string;
  readonly ops: readonly Op[];
  readonly undo: readonly Op[];
  readonly at: number;
}

export interface CommitInput {
  readonly boardId: string;
  readonly epoch: number;
  readonly seq: number;
  readonly txnId: string;
  readonly actorId: string;
  readonly ops: readonly Op[];
  readonly undo: readonly Op[];
  readonly removed: readonly Id[];
  readonly privateWrites: readonly { readonly key: string; readonly value: JsonValue | null }[];
  readonly expectedHead: number;
  readonly receipt: {
    readonly actorId: string;
    readonly payloadDigest: Uint8Array;
    readonly epoch: number;
    readonly seq: number;
    readonly result: unknown;
  };
  readonly outbox: { readonly kind: string; readonly payload: unknown };
  readonly audit: {
    readonly kind: string;
    readonly affected: readonly string[];
    readonly outcome: string;
    readonly requestId: string;
  };
}

export type CommitResult =
  | { readonly kind: "committed" }
  | { readonly kind: "replayed"; readonly receipt: ReceiptRecord }
  | { readonly kind: "conflict" };

export interface RejectedReceiptInput {
  readonly boardId: string;
  readonly txnId: string;
  readonly actorId: string;
  readonly payloadDigest: Uint8Array;
  readonly epoch: number;
  readonly result: unknown;
}

export interface RejectedReceiptResult {
  readonly kind: "stored" | "replayed" | "conflict";
  readonly receipt?: ReceiptRecord;
}

export interface StoragePort {
  init(): Promise<void>;
  close(): Promise<void>;
  ping(): Promise<boolean>;
  findIdempotency(
    tenantId: string,
    actorId: string,
    route: string,
    requestKey: string,
  ): Promise<IdempotencyRecord | undefined>;
  createBoard(input: NewBoard): Promise<CreateBoardResult>;
  getBoard(boardId: string): Promise<BoardRecord | undefined>;
  getMember(boardId: string, actorId: string): Promise<MemberRecord | undefined>;
  upsertMember(boardId: string, actorId: string, role: Role): Promise<void>;
  issueTicket(input: NewTicket): Promise<void>;
  consumeTicket(
    ticketHash: Uint8Array,
    boardId: string,
    now: Date,
  ): Promise<ConsumedTicket | undefined>;
  getReceipt(boardId: string, txnId: string): Promise<ReceiptRecord | undefined>;
  loadCommits(boardId: string, epoch: number): Promise<readonly CommitRecord[]>;
  loadPrivateState(boardId: string, epoch: number): Promise<ReadonlyMap<string, JsonValue>>;
  commit(input: CommitInput): Promise<CommitResult>;
  storeRejectedReceipt(input: RejectedReceiptInput): Promise<RejectedReceiptResult>;
}

interface BoardRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly title: string;
  readonly epoch: number | string;
  readonly head: number | string;
  readonly acl_rev: number | string;
  readonly rules_version: string;
  readonly engine: string;
  readonly export_policy: ExportPolicy;
}

interface MemberRow {
  readonly board_id: string;
  readonly actor_id: string;
  readonly role: Role;
}

interface IdempotencyRow {
  readonly payload_digest: Uint8Array;
  readonly status: number | string;
  readonly response: unknown;
}

interface ReceiptRow {
  readonly board_id: string;
  readonly txn_id: string;
  readonly actor_id: string;
  readonly payload_digest: Uint8Array;
  readonly accepted: boolean;
  readonly epoch: number | string | null;
  readonly seq: number | string | null;
  readonly result: unknown;
}

interface CommitRow {
  readonly board_id: string;
  readonly epoch: number | string;
  readonly seq: number | string;
  readonly txn_id: string;
  readonly actor_id: string;
  readonly ops: readonly Op[];
  readonly undo: readonly Op[];
  readonly created_at: string | Date;
}

interface PrivateRow {
  readonly key: string;
  readonly value: JsonValue;
}

interface TicketRow {
  readonly board_id: string;
  readonly actor_id: string;
  readonly expires_at: string | Date;
  readonly used_at: string | Date | null;
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function isIdempotencyConflict(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const record = error as { readonly code?: unknown; readonly constraint?: unknown };
  return (
    record.code === "23505" &&
    (record.constraint === "http_idempotency_pkey" || error.message.includes("http_idempotency"))
  );
}

function receiptRecord(row: ReceiptRow): ReceiptRecord {
  return {
    boardId: row.board_id,
    txnId: row.txn_id,
    actorId: row.actor_id,
    payloadDigest: bytes(row.payload_digest),
    accepted: row.accepted,
    epoch: row.epoch === null ? null : Number(row.epoch),
    seq: row.seq === null ? null : Number(row.seq),
    result: row.result,
  };
}

function isReceiptConflict(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const record = error as { readonly code?: unknown; readonly constraint?: unknown };
  return (
    record.code === "23505" &&
    (record.constraint === "receipts_pkey" || error.message.includes("receipts"))
  );
}

function isCommitConflict(error: unknown): boolean {
  if (isReceiptConflict(error)) return true;
  if (!(error instanceof Error)) return false;
  const { code, constraint } = error as { readonly code?: unknown; readonly constraint?: unknown };
  return (
    code === "23505" &&
    (constraint === "commits_pkey" || constraint === "commits_board_id_txn_id_key")
  );
}

function bytes(value: Uint8Array): Uint8Array {
  return value instanceof Uint8Array ? value : new Uint8Array();
}

function millis(value: string | Date): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

/** PGlite implementation of the in-process storage port. The schema is applied once, on first start. */
export class PgliteStorage implements StoragePort {
  readonly #db: PGlite;
  #closed = false;
  #ready = false;

  constructor(dataDir: string) {
    this.#db = new PGlite(dataDir);
  }

  async init(): Promise<void> {
    if (this.#ready) return;
    await this.#db.waitReady;
    const existing = await this.#db.query<{ table: string | null }>(
      "SELECT to_regclass('public.boards') AS table",
    );
    if (!existing.rows[0]?.table) {
      const schema = await readFile(fileURLToPath(SCHEMA_URL), "utf8");
      await this.#db.exec(schema);
    }
    this.#ready = true;
  }

  async close(): Promise<void> {
    if (this.#closed) return;
    this.#closed = true;
    await this.#db.close();
  }

  async ping(): Promise<boolean> {
    try {
      await this.#db.query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  async findIdempotency(
    tenantId: string,
    actorId: string,
    route: string,
    requestKey: string,
  ): Promise<IdempotencyRecord | undefined> {
    const result = await this.#db.query<IdempotencyRow>(
      `SELECT payload_digest, status, response FROM http_idempotency
       WHERE tenant_id = $1 AND actor_id = $2 AND route = $3 AND request_key = $4`,
      [tenantId, actorId, route, requestKey],
    );
    const row = result.rows[0];
    if (!row) return undefined;
    return {
      payloadDigest: bytes(row.payload_digest),
      status: Number(row.status),
      response: row.response,
    };
  }

  async createBoard(input: NewBoard): Promise<CreateBoardResult> {
    try {
      await this.#db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO boards (id, tenant_id, title, rules_version, engine, export_policy)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
          [
            input.id,
            input.tenantId,
            input.title,
            input.rulesVersion,
            input.engine,
            JSON.stringify(input.exportPolicy),
          ],
        );
        await tx.query("INSERT INTO members (board_id, actor_id, role) VALUES ($1, $2, $3)", [
          input.id,
          input.ownerId,
          "owner",
        ]);
        await tx.query(
          `INSERT INTO http_idempotency
             (tenant_id, actor_id, route, request_key, payload_digest, status, response)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
          [
            input.idempotency.tenantId,
            input.idempotency.actorId,
            input.idempotency.route,
            input.idempotency.requestKey,
            Buffer.from(input.idempotency.payloadDigest),
            input.idempotency.status,
            JSON.stringify(input.idempotency.response),
          ],
        );
      });
    } catch (error) {
      if (!isIdempotencyConflict(error)) throw error;
      const prior = await this.findIdempotency(
        input.idempotency.tenantId,
        input.idempotency.actorId,
        input.idempotency.route,
        input.idempotency.requestKey,
      );
      if (!prior) throw error;
      if (!sameBytes(prior.payloadDigest, input.idempotency.payloadDigest)) {
        return { kind: "conflict" };
      }
      return { kind: "replayed", status: prior.status, response: prior.response };
    }
    return {
      kind: "created",
      status: input.idempotency.status,
      response: input.idempotency.response,
    };
  }

  async getBoard(boardId: string): Promise<BoardRecord | undefined> {
    const result = await this.#db.query<BoardRow>(
      `SELECT id, tenant_id, title, epoch, head, acl_rev, rules_version, engine, export_policy
       FROM boards WHERE id = $1 AND deleted_at IS NULL`,
      [boardId],
    );
    const row = result.rows[0];
    if (!row) return undefined;
    return {
      id: row.id,
      tenantId: row.tenant_id,
      title: row.title,
      epoch: Number(row.epoch),
      head: Number(row.head),
      aclRev: Number(row.acl_rev),
      rulesVersion: row.rules_version,
      engine: row.engine === "ot-v1" ? "ot-v1" : "yjs-v1",
      exportPolicy: row.export_policy,
    };
  }

  async getMember(boardId: string, actorId: string): Promise<MemberRecord | undefined> {
    const result = await this.#db.query<MemberRow>(
      "SELECT board_id, actor_id, role FROM members WHERE board_id = $1 AND actor_id = $2",
      [boardId, actorId],
    );
    const row = result.rows[0];
    return row ? { boardId: row.board_id, actorId: row.actor_id, role: row.role } : undefined;
  }

  async upsertMember(boardId: string, actorId: string, role: Role): Promise<void> {
    await this.#db.query(
      `INSERT INTO members (board_id, actor_id, role) VALUES ($1, $2, $3)
       ON CONFLICT (board_id, actor_id) DO UPDATE SET role = EXCLUDED.role`,
      [boardId, actorId, role],
    );
  }

  async issueTicket(input: NewTicket): Promise<void> {
    await this.#db.query(
      `INSERT INTO ws_tickets (ticket_hash, board_id, actor_id, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [Buffer.from(input.ticketHash), input.boardId, input.actorId, input.expiresAt.toISOString()],
    );
  }

  async consumeTicket(
    ticketHash: Uint8Array,
    boardId: string,
    now: Date,
  ): Promise<ConsumedTicket | undefined> {
    return await this.#db.transaction(async (tx) => {
      const result = await tx.query<TicketRow>(
        `SELECT board_id, actor_id, expires_at, used_at FROM ws_tickets
         WHERE ticket_hash = $1 AND board_id = $2 FOR UPDATE`,
        [Buffer.from(ticketHash), boardId],
      );
      const row = result.rows[0];
      if (!row) return undefined;
      if (row.used_at !== null) return undefined;
      if (millis(row.expires_at) <= now.getTime()) return undefined;
      await tx.query("UPDATE ws_tickets SET used_at = $1 WHERE ticket_hash = $2", [
        now.toISOString(),
        Buffer.from(ticketHash),
      ]);
      return { boardId: row.board_id, actorId: row.actor_id };
    });
  }

  async getReceipt(boardId: string, txnId: string): Promise<ReceiptRecord | undefined> {
    const result = await this.#db.query<ReceiptRow>(
      `SELECT board_id, txn_id, actor_id, payload_digest, accepted, epoch, seq, result
       FROM receipts WHERE board_id = $1 AND txn_id = $2`,
      [boardId, txnId],
    );
    const row = result.rows[0];
    return row ? receiptRecord(row) : undefined;
  }

  async loadCommits(boardId: string, epoch: number): Promise<readonly CommitRecord[]> {
    const result = await this.#db.query<CommitRow>(
      `SELECT board_id, epoch, seq, txn_id, actor_id, ops, undo, created_at
       FROM commits WHERE board_id = $1 AND epoch = $2 ORDER BY seq`,
      [boardId, epoch],
    );
    return result.rows.map((row) => ({
      boardId: row.board_id,
      epoch: Number(row.epoch),
      seq: Number(row.seq),
      txnId: row.txn_id,
      actorId: row.actor_id,
      ops: row.ops,
      undo: row.undo,
      at: millis(row.created_at),
    }));
  }

  async loadPrivateState(boardId: string, epoch: number): Promise<ReadonlyMap<string, JsonValue>> {
    const result = await this.#db.query<PrivateRow>(
      `SELECT key, value FROM plugin_private_state
       WHERE board_id = $1 AND epoch = $2 AND plugin_id = 'server'`,
      [boardId, epoch],
    );
    return new Map(result.rows.map((row) => [row.key, row.value]));
  }

  async commit(input: CommitInput): Promise<CommitResult> {
    try {
      await this.#db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO commits (board_id, epoch, seq, txn_id, actor_id, ops, undo)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)`,
          [
            input.boardId,
            input.epoch,
            input.seq,
            input.txnId,
            input.actorId,
            JSON.stringify(input.ops),
            JSON.stringify(input.undo),
          ],
        );
        await tx.query(
          `INSERT INTO receipts
             (board_id, txn_id, actor_id, payload_digest, accepted, epoch, seq, result)
           VALUES ($1, $2, $3, $4, true, $5, $6, $7::jsonb)`,
          [
            input.boardId,
            input.txnId,
            input.receipt.actorId,
            Buffer.from(input.receipt.payloadDigest),
            input.receipt.epoch,
            input.receipt.seq,
            JSON.stringify(input.receipt.result),
          ],
        );
        for (const id of input.removed) {
          await tx.query(
            `INSERT INTO tombstones (board_id, epoch, id, seq) VALUES ($1, $2, $3, $4)
             ON CONFLICT (board_id, epoch, id) DO UPDATE SET seq = EXCLUDED.seq`,
            [input.boardId, input.epoch, id, input.seq],
          );
        }
        for (const write of input.privateWrites) {
          if (write.value === null) {
            await tx.query(
              `DELETE FROM plugin_private_state
               WHERE board_id = $1 AND epoch = $2 AND plugin_id = 'server' AND key = $3`,
              [input.boardId, input.epoch, write.key],
            );
          } else {
            await tx.query(
              `INSERT INTO plugin_private_state (board_id, epoch, plugin_id, key, value)
               VALUES ($1, $2, 'server', $3, $4::jsonb)
               ON CONFLICT (board_id, epoch, plugin_id, key) DO UPDATE SET value = EXCLUDED.value`,
              [input.boardId, input.epoch, write.key, JSON.stringify(write.value)],
            );
          }
        }
        await tx.query(
          `INSERT INTO audit_events (board_id, epoch, seq, actor_id, kind, affected, outcome, request_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            input.boardId,
            input.epoch,
            input.seq,
            input.actorId,
            input.audit.kind,
            input.audit.affected,
            input.audit.outcome,
            input.audit.requestId,
          ],
        );
        await tx.query(
          `INSERT INTO outbox (board_id, epoch, seq, kind, payload)
           VALUES ($1, $2, $3, $4, $5::jsonb)`,
          [
            input.boardId,
            input.epoch,
            input.seq,
            input.outbox.kind,
            JSON.stringify(input.outbox.payload),
          ],
        );
        const updated = await tx.query<{ head: number | string }>(
          "UPDATE boards SET head = $1 WHERE id = $2 AND head = $3 RETURNING head",
          [input.seq, input.boardId, input.expectedHead],
        );
        if (!updated.rows[0]) throw new Error("The board head moved before commit");
      });
    } catch (error) {
      if (!isCommitConflict(error)) throw error;
      const prior = await this.getReceipt(input.boardId, input.txnId);
      if (!prior) return { kind: "conflict" };
      return { kind: "replayed", receipt: prior };
    }
    return { kind: "committed" };
  }

  async storeRejectedReceipt(input: RejectedReceiptInput): Promise<RejectedReceiptResult> {
    try {
      await this.#db.query(
        `INSERT INTO receipts
           (board_id, txn_id, actor_id, payload_digest, accepted, epoch, seq, result)
         VALUES ($1, $2, $3, $4, false, $5, NULL, $6::jsonb)`,
        [
          input.boardId,
          input.txnId,
          input.actorId,
          Buffer.from(input.payloadDigest),
          input.epoch,
          JSON.stringify(input.result),
        ],
      );
    } catch (error) {
      if (!isReceiptConflict(error)) throw error;
      const prior = await this.getReceipt(input.boardId, input.txnId);
      return prior ? { kind: "replayed", receipt: prior } : { kind: "conflict" };
    }
    const receipt = await this.getReceipt(input.boardId, input.txnId);
    return receipt ? { kind: "stored", receipt } : { kind: "conflict" };
  }
}
