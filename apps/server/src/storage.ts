import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { Engine, ExportPolicy, Role } from "@blanco/model";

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
}
