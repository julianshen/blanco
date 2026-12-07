import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { LIMITS } from "@blanco/model";
import type {
  ActivityEntry,
  AssetMediaType,
  Checkpoint,
  CommentDescription,
  Engine,
  ExportPolicy,
  HttpBodies,
  Id,
  InviteRole,
  JsonValue,
  Op,
  Role,
  SceneAsset,
  ThreadDescription,
} from "@blanco/model";

import { DEMO_IDENTITIES } from "./auth.ts";
import { isAssetMediaType } from "./assets.ts";
import type { ThreadPosition, ThreadPositionUpdate } from "./thread-anchors.ts";

import type { ActorHistory } from "./history-heads.ts";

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
  readonly assets?: readonly SceneAsset[];
  readonly description?: string;
  readonly undo: readonly Op[];
  readonly restored: readonly Id[];
  readonly at: number;
}

export interface CheckpointRecord {
  readonly id: string;
  readonly boardId: string;
  readonly epoch: number;
  readonly seq: number;
  readonly digest: string;
  readonly private: boolean;
  readonly document: Checkpoint;
}

export interface CheckpointInput {
  readonly id: string;
  readonly boardId: string;
  readonly epoch: number;
  readonly seq: number;
  readonly digest: string;
  readonly private?: boolean;
  readonly resetStateUrl?: string;
  readonly document: Checkpoint;
}

export interface VersionRecord {
  readonly id: string;
  readonly boardId: string;
  readonly checkpointId: string;
  readonly name: string;
  readonly assetIds: readonly string[];
  readonly createdBy: string;
  readonly restoredFrom: string | null;
  readonly createdAt: number;
  readonly epoch: number;
  readonly seq: number;
}

export interface AssetRecord {
  readonly boardId: string;
  readonly id: string;
  readonly sha256: string;
  readonly mediaType: AssetMediaType;
  readonly size: number;
  readonly width: number;
  readonly height: number;
  readonly name: string;
  readonly state: "pending" | "ready";
  readonly objectKey: string;
  readonly preview?: {
    readonly sha256: string;
    readonly mediaType: AssetMediaType;
    readonly size: number;
    readonly objectKey: string;
    readonly stored: boolean;
  };
  readonly uploadKey: string;
  readonly createdBy: string;
  readonly createdAt: number;
}

export interface ReserveAssetInput {
  readonly boardId: string;
  readonly actorId: string;
  readonly assetId: string;
  readonly sha256: string;
  readonly mediaType: AssetMediaType;
  readonly size: number;
  readonly name: string;
  readonly contentPath: string;
  readonly preview?: HttpBodies["reserveAssetRequest"]["preview"];
  readonly idempotency: Omit<IdempotencyWrite, "response">;
}

export type ReserveAssetResult =
  | {
      readonly kind: "created";
      readonly status: number;
      readonly response: unknown;
    }
  | { readonly kind: "replayed"; readonly status: number; readonly response: unknown }
  | { readonly kind: "asset-conflict" }
  | { readonly kind: "preview-media-type" }
  | { readonly kind: "preview-too-large" }
  | { readonly kind: "id-reuse" };

export interface IdempotencyWrite {
  readonly tenantId: string;
  readonly actorId: string;
  readonly route: string;
  readonly requestKey: string;
  readonly payloadDigest: Uint8Array;
  readonly status: number;
  readonly response: unknown;
}

interface ActivityWrite {
  readonly id: Id;
  readonly actor: ActivityEntry["actor"];
  readonly at: number;
  readonly kind: "version" | "restore";
  readonly affected: readonly Id[];
}

interface ActivityResult {
  readonly order: string;
  readonly entry: ActivityEntry;
}

export const ACTIVITY_PAGE_SIZE = 25;

export interface CreateVersionInput {
  readonly version: VersionRecord;
  readonly idempotency: IdempotencyWrite;
  readonly activity: ActivityWrite;
}

export type CreateVersionResult =
  | { readonly kind: "created"; readonly version: VersionRecord }
  | { readonly kind: "replayed"; readonly status: number; readonly response: unknown }
  | { readonly kind: "conflict" };

export interface RestoreVersionInput {
  readonly boardId: string;
  readonly expectedEpoch: number;
  readonly expectedSeq: number;
  readonly newEpoch: number;
  readonly checkpoint: CheckpointInput;
  readonly preRestoreVersion: VersionRecord;
  readonly threadPositions?: readonly ThreadPositionUpdate[];
  readonly idempotency: IdempotencyWrite;
  readonly activity: ActivityWrite;
}

export type RestoreVersionResult =
  | { readonly kind: "restored"; readonly epoch: number; readonly head: number }
  | { readonly kind: "replayed"; readonly status: number; readonly response: unknown }
  | { readonly kind: "conflict" };

export interface HistoryLink {
  readonly boardId: string;
  readonly txnId: string;
  readonly targetTxnId: string;
  readonly kind: "undo" | "redo";
}

interface ActorHistoryRow {
  readonly revision: number | string | null;
  readonly undo_ids: readonly Id[] | null;
  readonly redo_ids: readonly Id[] | null;
  readonly undo_trimmed: boolean | null;
  readonly redo_trimmed: boolean | null;
}

function actorHistory(row: ActorHistoryRow | undefined): ActorHistory | undefined {
  if (row?.revision === undefined || row.revision === null) return undefined;
  return {
    revision: Number(row.revision),
    undo: { entries: row.undo_ids ?? [], trimmed: row.undo_trimmed ?? false },
    redo: { entries: row.redo_ids ?? [], trimmed: row.redo_trimmed ?? false },
  };
}

export interface HistorySnapshot {
  readonly role: Role;
  readonly epoch: number;
  readonly head: number;
  readonly history: ActorHistory | undefined;
}

export interface CommitInput {
  readonly boardId: string;
  readonly epoch: number;
  readonly seq: number;
  readonly txnId: string;
  readonly actorId: string;
  readonly ops: readonly Op[];
  readonly assets?: readonly SceneAsset[];
  readonly description?: string;
  readonly undo: readonly Op[];
  readonly removed: readonly Id[];
  readonly restored?: readonly Id[];
  readonly privateWrites: readonly { readonly key: string; readonly value: JsonValue | null }[];
  readonly expectedHead: number;
  readonly threadPositions?: readonly ThreadPositionUpdate[];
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
    readonly actorName?: string;
    readonly at?: number;
  };
  readonly historyLink?: HistoryLink;
  readonly history?: ActorHistory;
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

export interface InviteRecord {
  readonly id: string;
  readonly boardId: string;
  readonly role: InviteRole;
  readonly maxUses: number;
  readonly useCount: number;
  readonly expiresAt: number;
  readonly revokedAt: number | null;
  readonly createdBy: string;
  readonly createdAt: number;
}

export interface IdempotencyInput {
  readonly tenantId: string;
  readonly actorId: string;
  readonly route: string;
  readonly requestKey: string;
  readonly payloadDigest: Uint8Array;
  readonly status: number;
  readonly response: unknown;
}

export interface CreateInviteInput {
  readonly invite: {
    readonly id: string;
    readonly boardId: string;
    readonly role: InviteRole;
    readonly secretHash: Uint8Array;
    readonly maxUses: number;
    readonly expiresAt: number;
    readonly createdBy: string;
    readonly createdAt: number;
  };
  readonly idempotency: IdempotencyInput;
}

export type CreateInviteResult =
  | { readonly kind: "created"; readonly invite: InviteRecord }
  | { readonly kind: "replayed"; readonly invite: InviteRecord }
  | { readonly kind: "conflict" };

export type RevokeInviteResult =
  { readonly kind: "revoked"; readonly revokedAt: number } | { readonly kind: "not-found" };

export interface RedeemInviteInput {
  readonly boardId: string;
  readonly secretHash: Uint8Array;
  readonly actorId: string;
  readonly now: number;
  readonly idempotency: IdempotencyInput;
}

export type RedeemInviteResult =
  | { readonly kind: "redeemed"; readonly boardId: string; readonly role: InviteRole }
  | { readonly kind: "invalid" }
  | { readonly kind: "existing-member" }
  | { readonly kind: "replayed"; readonly response: unknown }
  | { readonly kind: "id-reuse" };

export interface SetMemberRoleInput {
  readonly boardId: string;
  readonly memberId: string;
  readonly role: Role;
  readonly idempotency?: IdempotencyInput;
}

export type SetMemberRoleResult =
  | { readonly kind: "updated"; readonly member: MemberRecord; readonly changed: boolean }
  | { readonly kind: "not-found" }
  | { readonly kind: "last-owner" }
  | { readonly kind: "replayed"; readonly response: unknown }
  | { readonly kind: "id-reuse" };

export interface RemoveMemberInput {
  readonly boardId: string;
  readonly memberId: string;
  readonly idempotency?: IdempotencyInput;
}

export type RemoveMemberResult =
  | { readonly kind: "removed"; readonly memberId: string }
  | { readonly kind: "not-found" }
  | { readonly kind: "last-owner" }
  | { readonly kind: "replayed"; readonly response: unknown }
  | { readonly kind: "id-reuse" };

export type DiscussionChange =
  | {
      readonly kind: "thread.create";
      readonly thread: Omit<ThreadDescription, "comments">;
      readonly first: CommentDescription;
    }
  | { readonly kind: "thread.state"; readonly threadId: Id; readonly resolvedAt: number | null }
  | { readonly kind: "comment.create"; readonly threadId: Id; readonly comment: CommentDescription }
  | { readonly kind: "comment.edit"; readonly threadId: Id; readonly comment: CommentDescription }
  | {
      readonly kind: "comment.delete";
      readonly threadId: Id;
      readonly commentId: Id;
      readonly authorId: Id;
      readonly now: number;
    };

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
  listInvites(boardId: string): Promise<readonly InviteRecord[]>;
  getInvite(boardId: string, inviteId: string): Promise<InviteRecord | undefined>;
  findInviteBySecretHash(secretHash: Uint8Array): Promise<InviteRecord | undefined>;
  createInvite(input: CreateInviteInput): Promise<CreateInviteResult>;
  revokeInvite(boardId: string, inviteId: string, now: number): Promise<RevokeInviteResult>;
  redeemInvite(input: RedeemInviteInput): Promise<RedeemInviteResult>;
  listMembers(boardId: string): Promise<readonly MemberRecord[]>;
  setMemberRole(input: SetMemberRoleInput): Promise<SetMemberRoleResult>;
  removeMember(input: RemoveMemberInput): Promise<RemoveMemberResult>;
  listThreads(boardId: Id, threadId?: Id): Promise<readonly ThreadDescription[]>;
  listThreadPositions(boardId: Id): Promise<readonly ThreadPosition[]>;
  writeDiscussion(
    boardId: Id,
    change: DiscussionChange,
    receipt: IdempotencyWrite | undefined,
  ): Promise<void>;
  issueTicket(input: NewTicket): Promise<void>;
  consumeTicket(
    ticketHash: Uint8Array,
    boardId: string,
    now: Date,
  ): Promise<ConsumedTicket | undefined>;
  getReceipt(boardId: string, txnId: string): Promise<ReceiptRecord | undefined>;
  findCommit(boardId: string, txnId: string): Promise<CommitRecord | undefined>;
  loadCommits(boardId: string, epoch: number): Promise<readonly CommitRecord[]>;
  loadTombstones(boardId: string, epoch: number): Promise<readonly Id[]>;
  loadPrivateState(boardId: string, epoch: number): Promise<ReadonlyMap<string, JsonValue>>;
  getLatestCheckpoint(boardId: string, epoch: number): Promise<CheckpointRecord | undefined>;
  getCheckpoint(boardId: string, epoch: number, seq: number): Promise<CheckpointRecord | undefined>;
  putCheckpoint(input: CheckpointInput): Promise<CheckpointRecord>;
  reserveAsset(input: ReserveAssetInput): Promise<ReserveAssetResult>;
  getAsset(boardId: string, assetId: string): Promise<AssetRecord | undefined>;
  markAssetOriginalStored(
    boardId: string,
    assetId: string,
    width: number,
    height: number,
  ): Promise<AssetRecord | undefined>;
  markAssetPreviewStored(boardId: string, assetId: string): Promise<AssetRecord | undefined>;
  createVersion(input: CreateVersionInput): Promise<CreateVersionResult>;
  listVersions(boardId: string): Promise<readonly VersionRecord[]>;
  listActivity(
    boardId: Id,
    after: string | null,
    objectId: Id | null,
  ): Promise<readonly ActivityResult[]>;
  getVersion(boardId: string, versionId: string): Promise<VersionRecord | undefined>;
  restoreVersion(input: RestoreVersionInput): Promise<RestoreVersionResult>;
  recordHistoryLink(input: HistoryLink): Promise<void>;
  getHistoryLink(boardId: string, txnId: string): Promise<HistoryLink | undefined>;
  loadActorHistory(
    boardId: string,
    epoch: number,
    actorId: string,
  ): Promise<ActorHistory | undefined>;
  readHistorySnapshot(boardId: string, actorId: string): Promise<HistorySnapshot | undefined>;
  commit(input: CommitInput): Promise<CommitResult>;
  storeRejectedReceipt(input: RejectedReceiptInput): Promise<RejectedReceiptResult>;
}

interface ThreadRow {
  readonly id: Id;
  readonly anchor_kind: ThreadDescription["anchor"]["kind"];
  readonly anchor_node: Id | null;
  readonly anchor_part: Id | null;
  readonly last_world_x: number;
  readonly last_world_y: number;
  readonly target_missing: boolean;
  readonly created_by: Id;
  readonly created_at: string | Date;
  readonly resolved_at: string | Date | null;
}

interface CommentRow {
  readonly id: Id;
  readonly thread_id: Id;
  readonly author_id: Id;
  readonly body: string;
  readonly created_at: string | Date;
  readonly edited_at: string | Date | null;
}

function threadPosition(row: ThreadRow): ThreadPosition {
  const lastWorld = { x: row.last_world_x, y: row.last_world_y };
  const at = { id: row.id, lastWorld, targetMissing: row.target_missing };
  if (row.anchor_kind === "point") return { ...at, anchor: { kind: "point", at: lastWorld } };
  if (row.anchor_node === null) throw new Error("Thread anchor has no node");
  if (row.anchor_kind === "node") {
    return { ...at, anchor: { kind: "node", nodeId: row.anchor_node } };
  }
  if (row.anchor_part === null) throw new Error("Thread anchor has no part");
  return { ...at, anchor: { kind: "part", nodeId: row.anchor_node, partId: row.anchor_part } };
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

interface InviteRow {
  readonly id: string;
  readonly board_id: string;
  readonly role: InviteRole;
  readonly secret_hash: Uint8Array;
  readonly max_uses: number | string;
  readonly use_count: number | string;
  readonly expires_at: string | Date;
  readonly revoked_at: string | Date | null;
  readonly created_by: string;
  readonly created_at: string | Date;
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
  readonly assets: readonly SceneAsset[] | null;
  readonly description: string | null;
  readonly undo: readonly Op[];
  readonly restored: readonly Id[] | null;
  readonly created_at: string | Date;
}

interface CheckpointRow {
  readonly id: string;
  readonly board_id: string;
  readonly epoch: number | string;
  readonly seq: number | string;
  readonly digest: Uint8Array;
  readonly private: boolean;
  readonly document: Checkpoint;
}

interface ActivityRow {
  readonly id: string;
  readonly request_id: string;
  readonly actor_id: string;
  readonly actor_name: string | null;
  readonly kind: ActivityEntry["kind"];
  readonly affected: readonly Id[];
  readonly description: string | null;
  readonly outcome: ActivityEntry["outcome"];
  readonly created_at: string | Date;
}

interface VersionRow {
  readonly id: string;
  readonly board_id: string;
  readonly checkpoint_id: string;
  readonly name: string;
  readonly asset_ids: readonly string[];
  readonly created_by: string;
  readonly restored_from: string | null;
  readonly created_at: string | Date;
  readonly epoch: number | string;
  readonly seq: number | string;
}

interface AssetRow {
  readonly board_id: string;
  readonly id: string;
  readonly sha256: Uint8Array;
  readonly media_type: AssetMediaType;
  readonly size_bytes: number | string;
  readonly width: number | string;
  readonly height: number | string;
  readonly name: string;
  readonly state: "pending" | "ready";
  readonly object_key: string;
  readonly preview_sha256: Uint8Array | null;
  readonly preview_media_type: AssetMediaType | null;
  readonly preview_size_bytes: number | string | null;
  readonly preview_stored: boolean;
  readonly upload_key: string;
  readonly created_by: string;
  readonly created_at: string | Date;
}

interface HistoryLinkRow {
  readonly board_id: string;
  readonly txn_id: string;
  readonly target_txn_id: string;
  readonly kind: "undo" | "redo";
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

function inviteRecord(row: InviteRow): InviteRecord {
  return {
    id: row.id,
    boardId: row.board_id,
    role: row.role,
    maxUses: Number(row.max_uses),
    useCount: Number(row.use_count),
    expiresAt: millis(row.expires_at),
    revokedAt: row.revoked_at === null ? null : millis(row.revoked_at),
    createdBy: row.created_by,
    createdAt: millis(row.created_at),
  };
}

function storedInviteId(value: unknown): string | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const id = (value as { inviteId?: unknown }).inviteId;
  return typeof id === "string" ? id : undefined;
}

function commitRecord(row: CommitRow | undefined): CommitRecord | undefined {
  if (!row) return undefined;
  return {
    boardId: row.board_id,
    epoch: Number(row.epoch),
    seq: Number(row.seq),
    txnId: row.txn_id,
    actorId: row.actor_id,
    ops: row.ops,
    ...(row.assets === null ? {} : { assets: row.assets }),
    ...(row.description === null ? {} : { description: row.description }),
    undo: row.undo,
    restored: row.restored ?? [],
    at: millis(row.created_at),
  };
}

function historyLinkRecord(row: HistoryLinkRow | undefined): HistoryLink | undefined {
  if (!row) return undefined;
  return {
    boardId: row.board_id,
    txnId: row.txn_id,
    targetTxnId: row.target_txn_id,
    kind: row.kind,
  };
}

interface SqlRunner {
  query(sql: string, params?: readonly unknown[]): Promise<{ readonly rows: unknown[] }>;
}

async function writeThreadPositions(
  tx: SqlRunner,
  boardId: Id,
  positions: readonly ThreadPositionUpdate[],
): Promise<void> {
  for (const { id, lastWorld, targetMissing } of positions) {
    await tx.query(
      `UPDATE threads SET last_world_x = $3, last_world_y = $4, target_missing = $5
       WHERE board_id = $1 AND id = $2`,
      [boardId, id, lastWorld.x, lastWorld.y, targetMissing],
    );
  }
}

async function insertComment(
  tx: SqlRunner,
  boardId: Id,
  threadId: Id,
  comment: CommentDescription,
) {
  await tx.query(
    `INSERT INTO comments (id, thread_id, author_id, body, created_at)
     SELECT $3, id, $4, $5, $6 FROM threads WHERE board_id = $1 AND id = $2`,
    [boardId, threadId, comment.id, comment.authorId, comment.body, new Date(comment.createdAt)],
  );
}

async function writeIdempotency(tx: SqlRunner, input: IdempotencyWrite): Promise<void> {
  await tx.query(
    `INSERT INTO http_idempotency
       (tenant_id, actor_id, route, request_key, payload_digest, status, response)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      input.tenantId,
      input.actorId,
      input.route,
      input.requestKey,
      Buffer.from(input.payloadDigest),
      input.status,
      JSON.stringify(input.response),
    ],
  );
}

function assetRecord(row: AssetRow): AssetRecord {
  const previewSha256 =
    row.preview_sha256 && Buffer.from(bytes(row.preview_sha256)).toString("hex");
  return {
    boardId: row.board_id,
    id: row.id,
    sha256: Buffer.from(bytes(row.sha256)).toString("hex"),
    mediaType: row.media_type,
    size: Number(row.size_bytes),
    width: Number(row.width),
    height: Number(row.height),
    name: row.name,
    state: row.state,
    objectKey: row.object_key,
    ...(previewSha256 === null || row.preview_media_type === null || row.preview_size_bytes === null
      ? {}
      : {
          preview: {
            sha256: previewSha256,
            mediaType: row.preview_media_type,
            size: Number(row.preview_size_bytes),
            objectKey: `${row.board_id}/preview/${previewSha256}`,
            stored: row.preview_stored,
          },
        }),
    uploadKey: row.upload_key,
    createdBy: row.created_by,
    createdAt: millis(row.created_at),
  };
}

function assetReservation(asset: AssetRecord, contentPath: string): HttpBodies["assetReservation"] {
  return {
    assetId: asset.id,
    status: asset.state,
    contentPath,
    ...(asset.preview && !asset.preview.stored
      ? { previewContentPath: `${contentPath}?variant=preview` }
      : {}),
  };
}

function checkpointRecord(row: CheckpointRow): CheckpointRecord {
  return {
    id: row.id,
    boardId: row.board_id,
    epoch: Number(row.epoch),
    seq: Number(row.seq),
    digest: Buffer.from(bytes(row.digest)).toString("hex"),
    private: row.private,
    document: row.document,
  };
}

function versionRecord(row: VersionRow): VersionRecord {
  return {
    id: row.id,
    boardId: row.board_id,
    checkpointId: row.checkpoint_id,
    name: row.name,
    assetIds: row.asset_ids,
    createdBy: row.created_by,
    restoredFrom: row.restored_from,
    createdAt: millis(row.created_at),
    epoch: Number(row.epoch),
    seq: Number(row.seq),
  };
}

const ASSET_COLUMNS =
  "id, board_id, sha256, media_type, size_bytes, width, height, name, state, object_key, upload_key, created_by, created_at, preview_sha256, preview_media_type, preview_size_bytes, preview_stored";

class RestoreConflict extends Error {}

/** PGlite implementation of the in-process storage port. The schema is applied once, on first start. */
async function writeVersionActivity(
  tx: Pick<PGlite, "query">,
  boardId: Id,
  epoch: number,
  seq: number,
  { id, actor, kind, affected, at }: ActivityWrite,
): Promise<void> {
  await tx.query(
    `INSERT INTO audit_events
       (board_id, epoch, seq, actor_id, actor_name, kind, affected, outcome, request_id, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'applied', $8, $9)`,
    [boardId, epoch, seq, actor.id, actor.name, kind, affected, id, new Date(at).toISOString()],
  );
}

export class PgliteStorage implements StoragePort {
  readonly #db: PGlite;
  #closed = false;
  #ready = false;

  constructor(database: string | PGlite) {
    this.#db = typeof database === "string" ? new PGlite(database) : database;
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
    // Demo object store and recovery metadata that `storage.sql` leaves to the object store.
    await this.#db.exec(`
      CREATE TABLE IF NOT EXISTS checkpoint_documents (
        id text PRIMARY KEY,
        document jsonb NOT NULL
      );
      ALTER TABLE commits ADD COLUMN IF NOT EXISTS restored jsonb NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE commits ADD COLUMN IF NOT EXISTS description text;
      ALTER TABLE commits ADD COLUMN IF NOT EXISTS assets jsonb;
      ALTER TABLE audit_events ADD COLUMN IF NOT EXISTS actor_name text;
      ALTER TABLE audit_events ADD COLUMN IF NOT EXISTS description text;
      ALTER TABLE invites ADD COLUMN IF NOT EXISTS max_uses integer NOT NULL DEFAULT 1;
      ALTER TABLE invites ADD COLUMN IF NOT EXISTS use_count integer NOT NULL DEFAULT 0;
      UPDATE invites SET expires_at = now() WHERE expires_at IS NULL;
      ALTER TABLE invites ALTER COLUMN expires_at SET NOT NULL;
      ALTER TABLE assets ADD COLUMN IF NOT EXISTS preview_sha256 bytea;
      ALTER TABLE assets ADD COLUMN IF NOT EXISTS preview_media_type text
        CHECK (preview_media_type IN ('image/png', 'image/jpeg', 'image/webp'));
      ALTER TABLE assets ADD COLUMN IF NOT EXISTS preview_size_bytes bigint
        CHECK (preview_size_bytes BETWEEN 1 AND 26214400);
      ALTER TABLE assets ADD COLUMN IF NOT EXISTS preview_stored boolean NOT NULL DEFAULT false;
      CREATE TABLE IF NOT EXISTS history_links (
        board_id text NOT NULL,
        txn_id text NOT NULL,
        target_txn_id text NOT NULL,
        kind text NOT NULL CHECK (kind IN ('undo', 'redo')),
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (board_id, txn_id)
      );
      CREATE INDEX IF NOT EXISTS history_links_target
        ON history_links (board_id, target_txn_id, created_at);
    `);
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

  async listInvites(boardId: string): Promise<readonly InviteRecord[]> {
    const result = await this.#db.query<InviteRow>(
      `SELECT id, board_id, role, secret_hash, max_uses, use_count, expires_at, revoked_at,
              created_by, created_at
       FROM invites WHERE board_id = $1 ORDER BY created_at, id`,
      [boardId],
    );
    return result.rows.map(inviteRecord);
  }

  async getInvite(boardId: string, inviteId: string): Promise<InviteRecord | undefined> {
    const result = await this.#db.query<InviteRow>(
      `SELECT id, board_id, role, secret_hash, max_uses, use_count, expires_at, revoked_at,
              created_by, created_at
       FROM invites WHERE board_id = $1 AND id = $2`,
      [boardId, inviteId],
    );
    const row = result.rows[0];
    return row ? inviteRecord(row) : undefined;
  }

  async findInviteBySecretHash(secretHash: Uint8Array): Promise<InviteRecord | undefined> {
    const result = await this.#db.query<InviteRow>(
      `SELECT id, board_id, role, secret_hash, max_uses, use_count, expires_at, revoked_at,
              created_by, created_at
       FROM invites WHERE secret_hash = $1`,
      [Buffer.from(secretHash)],
    );
    const row = result.rows[0];
    return row ? inviteRecord(row) : undefined;
  }

  async createInvite(input: CreateInviteInput): Promise<CreateInviteResult> {
    const { invite, idempotency } = input;
    try {
      await this.#db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO invites
             (id, board_id, role, secret_hash, target, max_uses, use_count, expires_at,
              revoked_at, created_by, created_at)
           VALUES ($1, $2, $3, $4, NULL, $5, 0, $6, NULL, $7, $8)`,
          [
            invite.id,
            invite.boardId,
            invite.role,
            Buffer.from(invite.secretHash),
            invite.maxUses,
            new Date(invite.expiresAt).toISOString(),
            invite.createdBy,
            new Date(invite.createdAt).toISOString(),
          ],
        );
        await tx.query("UPDATE boards SET acl_rev = acl_rev + 1 WHERE id = $1", [invite.boardId]);
        await tx.query(
          `INSERT INTO http_idempotency
             (tenant_id, actor_id, route, request_key, payload_digest, status, response)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
          [
            idempotency.tenantId,
            idempotency.actorId,
            idempotency.route,
            idempotency.requestKey,
            Buffer.from(idempotency.payloadDigest),
            idempotency.status,
            JSON.stringify(idempotency.response),
          ],
        );
      });
    } catch (error) {
      if (!isIdempotencyConflict(error)) throw error;
      const prior = await this.findIdempotency(
        idempotency.tenantId,
        idempotency.actorId,
        idempotency.route,
        idempotency.requestKey,
      );
      if (!prior) throw error;
      if (!sameBytes(prior.payloadDigest, idempotency.payloadDigest)) return { kind: "conflict" };
      const id = storedInviteId(prior.response);
      const existing = id === undefined ? undefined : await this.getInvite(invite.boardId, id);
      return existing ? { kind: "replayed", invite: existing } : { kind: "conflict" };
    }
    return {
      kind: "created",
      invite: {
        id: invite.id,
        boardId: invite.boardId,
        role: invite.role,
        maxUses: invite.maxUses,
        useCount: 0,
        expiresAt: invite.expiresAt,
        revokedAt: null,
        createdBy: invite.createdBy,
        createdAt: invite.createdAt,
      },
    };
  }

  async revokeInvite(boardId: string, inviteId: string, now: number): Promise<RevokeInviteResult> {
    return await this.#db.transaction(async (tx) => {
      const result = await tx.query<InviteRow>(
        `SELECT id, board_id, role, secret_hash, max_uses, use_count, expires_at, revoked_at,
                created_by, created_at
         FROM invites WHERE board_id = $1 AND id = $2 FOR UPDATE`,
        [boardId, inviteId],
      );
      const row = result.rows[0];
      if (!row) return { kind: "not-found" as const };
      if (row.revoked_at !== null)
        return { kind: "revoked" as const, revokedAt: millis(row.revoked_at) };
      await tx.query("UPDATE invites SET revoked_at = $1 WHERE board_id = $2 AND id = $3", [
        new Date(now).toISOString(),
        boardId,
        inviteId,
      ]);
      await tx.query("UPDATE boards SET acl_rev = acl_rev + 1 WHERE id = $1", [boardId]);
      return { kind: "revoked" as const, revokedAt: now };
    });
  }

  async redeemInvite(input: RedeemInviteInput): Promise<RedeemInviteResult> {
    const { idempotency } = input;
    try {
      return await this.#db.transaction(async (tx) => {
        const result = await tx.query<InviteRow>(
          `SELECT id, board_id, role, secret_hash, max_uses, use_count, expires_at, revoked_at,
                  created_by, created_at
           FROM invites WHERE secret_hash = $1 FOR UPDATE`,
          [Buffer.from(input.secretHash)],
        );
        const row = result.rows[0];
        if (!row) return { kind: "invalid" as const };
        if (row.board_id !== input.boardId) return { kind: "invalid" as const };
        if (row.revoked_at !== null) return { kind: "invalid" as const };
        if (millis(row.expires_at) <= input.now) return { kind: "invalid" as const };
        if (Number(row.use_count) >= Number(row.max_uses)) return { kind: "invalid" as const };
        const existing = await tx.query(
          "SELECT 1 FROM members WHERE board_id = $1 AND actor_id = $2",
          [input.boardId, input.actorId],
        );
        if (existing.rows.length > 0) return { kind: "existing-member" as const };
        await tx.query("INSERT INTO members (board_id, actor_id, role) VALUES ($1, $2, $3)", [
          input.boardId,
          input.actorId,
          row.role,
        ]);
        await tx.query("UPDATE invites SET use_count = use_count + 1 WHERE id = $1", [row.id]);
        await tx.query("UPDATE boards SET acl_rev = acl_rev + 1 WHERE id = $1", [input.boardId]);
        await tx.query(
          `INSERT INTO http_idempotency
             (tenant_id, actor_id, route, request_key, payload_digest, status, response)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
          [
            idempotency.tenantId,
            idempotency.actorId,
            idempotency.route,
            idempotency.requestKey,
            Buffer.from(idempotency.payloadDigest),
            idempotency.status,
            JSON.stringify(idempotency.response),
          ],
        );
        return { kind: "redeemed" as const, boardId: input.boardId, role: row.role };
      });
    } catch (error) {
      if (!isIdempotencyConflict(error)) throw error;
      const prior = await this.findIdempotency(
        idempotency.tenantId,
        idempotency.actorId,
        idempotency.route,
        idempotency.requestKey,
      );
      if (!prior) throw error;
      if (!sameBytes(prior.payloadDigest, idempotency.payloadDigest)) return { kind: "id-reuse" };
      return { kind: "replayed", response: prior.response };
    }
  }

  async listMembers(boardId: string): Promise<readonly MemberRecord[]> {
    const result = await this.#db.query<MemberRow>(
      `SELECT board_id, actor_id, role FROM members
       WHERE board_id = $1 ORDER BY added_at, actor_id`,
      [boardId],
    );
    return result.rows.map((row) => ({
      boardId: row.board_id,
      actorId: row.actor_id,
      role: row.role,
    }));
  }

  async setMemberRole(input: SetMemberRoleInput): Promise<SetMemberRoleResult> {
    const { idempotency } = input;
    try {
      return await this.#db.transaction(async (tx) => {
        const rows = await tx.query<MemberRow>(
          "SELECT board_id, actor_id, role FROM members WHERE board_id = $1 FOR UPDATE",
          [input.boardId],
        );
        const target = rows.rows.find((row) => row.actor_id === input.memberId);
        if (!target) return { kind: "not-found" as const };
        const changed = target.role !== input.role;
        if (
          changed &&
          target.role === "owner" &&
          rows.rows.filter((row) => row.role === "owner").length <= 1
        )
          return { kind: "last-owner" as const };
        if (changed) {
          await tx.query("UPDATE members SET role = $1 WHERE board_id = $2 AND actor_id = $3", [
            input.role,
            input.boardId,
            input.memberId,
          ]);
          await tx.query("UPDATE boards SET acl_rev = acl_rev + 1 WHERE id = $1", [input.boardId]);
        }
        if (idempotency)
          await tx.query(
            `INSERT INTO http_idempotency
               (tenant_id, actor_id, route, request_key, payload_digest, status, response)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
            [
              idempotency.tenantId,
              idempotency.actorId,
              idempotency.route,
              idempotency.requestKey,
              Buffer.from(idempotency.payloadDigest),
              idempotency.status,
              JSON.stringify(idempotency.response),
            ],
          );
        return {
          kind: "updated" as const,
          member: { boardId: input.boardId, actorId: input.memberId, role: input.role },
          changed,
        };
      });
    } catch (error) {
      if (!isIdempotencyConflict(error)) throw error;
      if (!idempotency) throw error;
      const prior = await this.findIdempotency(
        idempotency.tenantId,
        idempotency.actorId,
        idempotency.route,
        idempotency.requestKey,
      );
      if (!prior) throw error;
      if (!sameBytes(prior.payloadDigest, idempotency.payloadDigest)) return { kind: "id-reuse" };
      return { kind: "replayed", response: prior.response };
    }
  }

  async removeMember(input: RemoveMemberInput): Promise<RemoveMemberResult> {
    const { idempotency } = input;
    try {
      return await this.#db.transaction(async (tx) => {
        const rows = await tx.query<MemberRow>(
          "SELECT board_id, actor_id, role FROM members WHERE board_id = $1 FOR UPDATE",
          [input.boardId],
        );
        const target = rows.rows.find((row) => row.actor_id === input.memberId);
        if (!target) return { kind: "not-found" as const };
        if (target.role === "owner" && rows.rows.filter((row) => row.role === "owner").length <= 1)
          return { kind: "last-owner" as const };
        await tx.query("DELETE FROM members WHERE board_id = $1 AND actor_id = $2", [
          input.boardId,
          input.memberId,
        ]);
        await tx.query("UPDATE boards SET acl_rev = acl_rev + 1 WHERE id = $1", [input.boardId]);
        if (idempotency)
          await tx.query(
            `INSERT INTO http_idempotency
               (tenant_id, actor_id, route, request_key, payload_digest, status, response)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
            [
              idempotency.tenantId,
              idempotency.actorId,
              idempotency.route,
              idempotency.requestKey,
              Buffer.from(idempotency.payloadDigest),
              idempotency.status,
              JSON.stringify(idempotency.response),
            ],
          );
        return { kind: "removed" as const, memberId: input.memberId };
      });
    } catch (error) {
      if (!isIdempotencyConflict(error)) throw error;
      if (!idempotency) throw error;
      const prior = await this.findIdempotency(
        idempotency.tenantId,
        idempotency.actorId,
        idempotency.route,
        idempotency.requestKey,
      );
      if (!prior) throw error;
      if (!sameBytes(prior.payloadDigest, idempotency.payloadDigest)) return { kind: "id-reuse" };
      return { kind: "replayed", response: prior.response };
    }
  }

  async listThreads(boardId: Id, threadId?: Id): Promise<readonly ThreadDescription[]> {
    const threads = await this.#db.query<ThreadRow>(
      `SELECT * FROM threads WHERE board_id = $1 AND ($2::text IS NULL OR id = $2)
       ORDER BY created_at, id`,
      [boardId, threadId ?? null],
    );
    if (threads.rows.length === 0) return [];
    const rows = await this.#db.query<CommentRow>(
      `SELECT c.id, c.thread_id, c.author_id, c.body, c.created_at, c.edited_at
       FROM comments c JOIN threads t ON t.id = c.thread_id
       WHERE t.board_id = $1 AND ($2::text IS NULL OR t.id = $2) AND c.deleted_at IS NULL
       ORDER BY c.created_at, c.id`,
      [boardId, threadId ?? null],
    );
    const commentsByThread = new Map<Id, CommentDescription[]>();
    for (const row of rows.rows) {
      let comments = commentsByThread.get(row.thread_id);
      if (!comments) {
        comments = [];
        commentsByThread.set(row.thread_id, comments);
      }
      comments.push({
        id: row.id,
        authorId: row.author_id,
        body: row.body,
        createdAt: millis(row.created_at),
        editedAt: row.edited_at === null ? null : millis(row.edited_at),
      });
    }
    return threads.rows.map((row) => ({
      ...threadPosition(row),
      createdBy: row.created_by,
      createdAt: millis(row.created_at),
      resolvedAt: row.resolved_at === null ? null : millis(row.resolved_at),
      comments: commentsByThread.get(row.id) ?? [],
    }));
  }

  async listThreadPositions(boardId: Id): Promise<readonly ThreadPosition[]> {
    const rows = await this.#db.query<ThreadRow>(
      "SELECT * FROM threads WHERE board_id = $1 AND anchor_kind <> 'point'",
      [boardId],
    );
    return rows.rows.map(threadPosition);
  }

  async writeDiscussion(
    boardId: Id,
    change: DiscussionChange,
    receipt: IdempotencyWrite | undefined,
  ): Promise<void> {
    await this.#db.transaction(async (tx) => {
      switch (change.kind) {
        case "thread.create": {
          const { id, anchor, lastWorld, createdBy, createdAt } = change.thread;
          await tx.query(
            `INSERT INTO threads
               (id, board_id, anchor_kind, anchor_node, anchor_part, last_world_x, last_world_y, created_by, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [
              id,
              boardId,
              anchor.kind,
              anchor.kind === "point" ? null : anchor.nodeId,
              anchor.kind === "part" ? anchor.partId : null,
              lastWorld.x,
              lastWorld.y,
              createdBy,
              new Date(createdAt),
            ],
          );
          await insertComment(tx, boardId, id, change.first);
          break;
        }
        case "thread.state":
          await tx.query("UPDATE threads SET resolved_at = $3 WHERE board_id = $1 AND id = $2", [
            boardId,
            change.threadId,
            change.resolvedAt === null ? null : new Date(change.resolvedAt),
          ]);
          break;
        case "comment.create":
          await insertComment(tx, boardId, change.threadId, change.comment);
          break;
        case "comment.edit": {
          const { id, authorId, body, editedAt } = change.comment;
          await tx.query(
            `UPDATE comments SET body = $5, edited_at = $6
             WHERE thread_id = (SELECT id FROM threads WHERE board_id = $1 AND id = $2)
               AND id = $3 AND author_id = $4 AND deleted_at IS NULL`,
            [
              boardId,
              change.threadId,
              id,
              authorId,
              body,
              editedAt === null ? null : new Date(editedAt),
            ],
          );
          break;
        }
        case "comment.delete":
          await tx.query(
            `UPDATE comments SET body = '', deleted_at = $5
             WHERE thread_id = (SELECT id FROM threads WHERE board_id = $1 AND id = $2)
               AND id = $3 AND author_id = $4 AND deleted_at IS NULL`,
            [boardId, change.threadId, change.commentId, change.authorId, new Date(change.now)],
          );
          break;
      }
      if (receipt) await writeIdempotency(tx, receipt);
    });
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

  async findCommit(boardId: string, txnId: string): Promise<CommitRecord | undefined> {
    const result = await this.#db.query<CommitRow>(
      `SELECT board_id, epoch, seq, txn_id, actor_id, ops, undo, restored, description, assets, created_at
       FROM commits WHERE board_id = $1 AND txn_id = $2`,
      [boardId, txnId],
    );
    return commitRecord(result.rows[0]);
  }

  async loadCommits(boardId: string, epoch: number): Promise<readonly CommitRecord[]> {
    const result = await this.#db.query<CommitRow>(
      `SELECT board_id, epoch, seq, txn_id, actor_id, ops, undo, restored, description, assets, created_at
       FROM commits WHERE board_id = $1 AND epoch = $2 ORDER BY seq`,
      [boardId, epoch],
    );
    return result.rows.flatMap((row) => {
      const record = commitRecord(row);
      return record ? [record] : [];
    });
  }

  async loadTombstones(boardId: string, epoch: number): Promise<readonly Id[]> {
    const result = await this.#db.query<{ id: string }>(
      "SELECT id FROM tombstones WHERE board_id = $1 AND epoch = $2 ORDER BY id",
      [boardId, epoch],
    );
    return result.rows.map((row) => row.id);
  }

  async getLatestCheckpoint(boardId: string, epoch: number): Promise<CheckpointRecord | undefined> {
    const result = await this.#db.query<CheckpointRow>(
      `SELECT c.id, c.board_id, c.epoch, c.seq, c.digest, c.private, d.document
       FROM checkpoints c JOIN checkpoint_documents d ON d.id = c.id
       WHERE c.board_id = $1 AND c.epoch = $2 ORDER BY c.seq DESC LIMIT 1`,
      [boardId, epoch],
    );
    const row = result.rows[0];
    return row ? checkpointRecord(row) : undefined;
  }

  async getCheckpoint(
    boardId: string,
    epoch: number,
    seq: number,
  ): Promise<CheckpointRecord | undefined> {
    const result = await this.#db.query<CheckpointRow>(
      `SELECT c.id, c.board_id, c.epoch, c.seq, c.digest, c.private, d.document
       FROM checkpoints c JOIN checkpoint_documents d ON d.id = c.id
       WHERE c.board_id = $1 AND c.epoch = $2 AND c.seq = $3`,
      [boardId, epoch, seq],
    );
    const row = result.rows[0];
    return row ? checkpointRecord(row) : undefined;
  }

  async putCheckpoint(input: CheckpointInput): Promise<CheckpointRecord> {
    await this.#db.transaction(async (tx) => {
      const inserted = await tx.query(
        `INSERT INTO checkpoints (id, board_id, epoch, seq, digest, object_key, private)
         VALUES ($1, $2, $3, $4, $5, $1, $6)
         ON CONFLICT (board_id, epoch, seq) DO NOTHING RETURNING id`,
        [
          input.id,
          input.boardId,
          input.epoch,
          input.seq,
          Buffer.from(input.digest, "hex"),
          input.private ?? false,
        ],
      );
      await tx.query(
        `INSERT INTO checkpoint_documents (id, document)
         SELECT id, $2::jsonb FROM checkpoints WHERE board_id = $1 AND epoch = $3 AND seq = $4
         ON CONFLICT (id) DO NOTHING`,
        [input.boardId, JSON.stringify(input.document), input.epoch, input.seq],
      );
      if (input.resetStateUrl !== undefined && inserted.rows.length > 0) {
        const { boardId, epoch, seq, resetStateUrl: stateUrl } = input;
        await tx.query(
          `UPDATE outbox SET delivered_at = now()
           WHERE board_id = $1 AND epoch = $2 AND seq <= $3
             AND kind = 'checkpointRequired' AND delivered_at IS NULL`,
          [boardId, epoch, seq],
        );
        await tx.query(
          `INSERT INTO outbox (board_id, epoch, seq, kind, payload)
           VALUES ($1, $2, $3, 'reset', $4::jsonb)`,
          [boardId, epoch, seq, JSON.stringify({ boardId, epoch, seq, stateUrl })],
        );
      }
    });
    const stored = await this.getCheckpoint(input.boardId, input.epoch, input.seq);
    if (!stored) throw new Error("The checkpoint could not be stored");
    return stored;
  }

  async reserveAsset(input: ReserveAssetInput): Promise<ReserveAssetResult> {
    let idempotencyConflict: unknown;
    try {
      const result = await this.#db.transaction(async (tx) => {
        const existing = await tx.query<AssetRow>(
          `SELECT ${ASSET_COLUMNS} FROM assets
           WHERE board_id = $1 AND id = $2 FOR UPDATE`,
          [input.boardId, input.assetId],
        );
        const row = existing.rows[0];
        let asset = row ? assetRecord(row) : undefined;
        if (
          asset &&
          (asset.sha256 !== input.sha256 ||
            asset.size !== input.size ||
            asset.mediaType !== input.mediaType)
        )
          return { kind: "asset-conflict" as const };
        const preview = asset?.preview?.stored ? undefined : input.preview;
        if (preview) {
          if (!isAssetMediaType(preview.mediaType)) return { kind: "preview-media-type" as const };
          if (preview.bytes > LIMITS.assetBytes) return { kind: "preview-too-large" as const };
          if (
            asset?.preview &&
            (asset.preview.sha256 !== preview.sha256 ||
              asset.preview.size !== preview.bytes ||
              asset.preview.mediaType !== preview.mediaType)
          )
            return { kind: "asset-conflict" as const };
        }
        if (!asset) {
          const ready = await tx.query<AssetRow>(
            `SELECT ${ASSET_COLUMNS} FROM assets
             WHERE board_id = $1 AND sha256 = $2 AND size_bytes = $3
               AND media_type = $4 AND width > 0 AND height > 0 LIMIT 1`,
            [input.boardId, Buffer.from(input.sha256, "hex"), input.size, input.mediaType],
          );
          const copy = ready.rows[0];
          const state = copy && !preview ? "ready" : "pending";
          const objectKey = copy?.object_key ?? `${input.boardId}/${input.sha256}`;
          const width = copy ? Number(copy.width) : 0;
          const height = copy ? Number(copy.height) : 0;
          const inserted = await tx.query<AssetRow>(
            `INSERT INTO assets
               (id, board_id, sha256, media_type, size_bytes, width, height, name, state,
                object_key, upload_key, created_by, preview_sha256, preview_media_type,
                preview_size_bytes)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
             RETURNING ${ASSET_COLUMNS}`,
            [
              input.assetId,
              input.boardId,
              Buffer.from(input.sha256, "hex"),
              input.mediaType,
              input.size,
              width,
              height,
              input.name,
              state,
              objectKey,
              input.assetId,
              input.actorId,
              preview ? Buffer.from(preview.sha256, "hex") : null,
              preview?.mediaType ?? null,
              preview?.bytes ?? null,
            ],
          );
          const created = inserted.rows[0];
          if (!created) throw new Error("The asset could not be stored");
          asset = assetRecord(created);
        } else if (preview && !asset.preview) {
          const updated = await tx.query<AssetRow>(
            `UPDATE assets
             SET preview_sha256 = $3, preview_media_type = $4, preview_size_bytes = $5,
                 state = 'pending'
             WHERE board_id = $1 AND id = $2
             RETURNING ${ASSET_COLUMNS}`,
            [
              input.boardId,
              input.assetId,
              Buffer.from(preview.sha256, "hex"),
              preview.mediaType,
              preview.bytes,
            ],
          );
          const declared = updated.rows[0];
          if (!declared) throw new Error("The asset preview could not be reserved");
          asset = assetRecord(declared);
        }
        const response = assetReservation(asset, input.contentPath);
        await writeIdempotency(tx, { ...input.idempotency, response });
        return { kind: "created" as const, status: 201, response };
      });
      if (result.kind !== "asset-conflict") return result;
    } catch (error) {
      if (!isIdempotencyConflict(error)) throw error;
      idempotencyConflict = error;
    }
    const { tenantId, actorId, route, requestKey, payloadDigest } = input.idempotency;
    const prior = await this.findIdempotency(tenantId, actorId, route, requestKey);
    if (!prior) {
      if (idempotencyConflict !== undefined)
        throw new Error("Missing asset reservation receipt after an idempotency conflict", {
          cause: idempotencyConflict,
        });
      return { kind: "asset-conflict" };
    }
    if (!sameBytes(prior.payloadDigest, payloadDigest)) return { kind: "id-reuse" };
    const current = await this.getAsset(input.boardId, input.assetId);
    return {
      kind: "replayed",
      status: prior.status,
      response: current ? assetReservation(current, input.contentPath) : prior.response,
    };
  }

  async getAsset(boardId: string, assetId: string): Promise<AssetRecord | undefined> {
    const result = await this.#db.query<AssetRow>(
      `SELECT ${ASSET_COLUMNS} FROM assets WHERE board_id = $1 AND id = $2`,
      [boardId, assetId],
    );
    const row = result.rows[0];
    return row ? assetRecord(row) : undefined;
  }

  async markAssetOriginalStored(
    boardId: string,
    assetId: string,
    width: number,
    height: number,
  ): Promise<AssetRecord | undefined> {
    const result = await this.#db.query<AssetRow>(
      `UPDATE assets
       SET state = CASE WHEN preview_sha256 IS NULL OR preview_stored THEN 'ready' ELSE 'pending' END,
           width = $3, height = $4
       WHERE board_id = $1 AND id = $2
       RETURNING ${ASSET_COLUMNS}`,
      [boardId, assetId, width, height],
    );
    const row = result.rows[0];
    return row ? assetRecord(row) : undefined;
  }

  async markAssetPreviewStored(boardId: string, assetId: string): Promise<AssetRecord | undefined> {
    const result = await this.#db.query<AssetRow>(
      `UPDATE assets
       SET preview_stored = true,
           state = CASE WHEN width > 0 AND height > 0 THEN 'ready' ELSE 'pending' END
       WHERE board_id = $1 AND id = $2 AND preview_sha256 IS NOT NULL
       RETURNING ${ASSET_COLUMNS}`,
      [boardId, assetId],
    );
    const row = result.rows[0];
    return row ? assetRecord(row) : undefined;
  }

  async createVersion(input: CreateVersionInput): Promise<CreateVersionResult> {
    try {
      await this.#db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO versions
             (id, board_id, checkpoint_id, name, asset_ids, created_by, restored_from, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            input.version.id,
            input.version.boardId,
            input.version.checkpointId,
            input.version.name,
            input.version.assetIds,
            input.version.createdBy,
            input.version.restoredFrom,
            new Date(input.version.createdAt).toISOString(),
          ],
        );
        await writeVersionActivity(
          tx,
          input.version.boardId,
          input.version.epoch,
          input.version.seq,
          input.activity,
        );
        await writeIdempotency(tx, input.idempotency);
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
      if (!sameBytes(prior.payloadDigest, input.idempotency.payloadDigest))
        return { kind: "conflict" };
      return { kind: "replayed", status: prior.status, response: prior.response };
    }
    return { kind: "created", version: input.version };
  }

  async listVersions(boardId: string): Promise<readonly VersionRecord[]> {
    const result = await this.#db.query<VersionRow>(
      `SELECT v.id, v.board_id, v.checkpoint_id, v.name, v.asset_ids, v.created_by,
              v.restored_from, v.created_at, c.epoch, c.seq
       FROM versions v JOIN checkpoints c ON c.id = v.checkpoint_id
       WHERE v.board_id = $1 ORDER BY v.created_at, v.id`,
      [boardId],
    );
    return result.rows.map(versionRecord);
  }

  async listActivity(
    boardId: Id,
    after: string | null,
    objectId: Id | null,
  ): Promise<readonly ActivityResult[]> {
    const result = await this.#db.query<ActivityRow>(
      `SELECT a.id::text, a.request_id, a.actor_id, a.actor_name, a.kind, a.affected,
              a.outcome, a.created_at, COALESCE(a.description, c.description) AS description
       FROM audit_events a
       LEFT JOIN commits c ON a.kind = 'commit' AND a.actor_name IS NULL
         AND c.board_id = a.board_id AND c.epoch = a.epoch AND c.seq = a.seq
       WHERE a.board_id = $1
         AND ($2::bigint IS NULL OR a.id < $2::bigint)
         AND ($3::text IS NULL OR $3 = ANY(a.affected))
       ORDER BY a.id DESC LIMIT $4`,
      [boardId, after, objectId, ACTIVITY_PAGE_SIZE + 1],
    );
    return result.rows.map((row) => ({
      order: row.id,
      entry: {
        id: row.actor_name === null ? `legacy-${row.id}` : row.request_id,
        actor: {
          id: row.actor_id,
          name:
            row.actor_name ??
            DEMO_IDENTITIES.find(({ id }) => id === row.actor_id)?.name ??
            row.actor_id,
        },
        kind: row.kind,
        affected: row.affected,
        outcome: row.outcome,
        at: millis(row.created_at),
        ...(row.kind === "commit" && row.description !== null
          ? { description: row.description }
          : {}),
      },
    }));
  }

  async getVersion(boardId: string, versionId: string): Promise<VersionRecord | undefined> {
    const result = await this.#db.query<VersionRow>(
      `SELECT v.id, v.board_id, v.checkpoint_id, v.name, v.asset_ids, v.created_by,
              v.restored_from, v.created_at, c.epoch, c.seq
       FROM versions v JOIN checkpoints c ON c.id = v.checkpoint_id
       WHERE v.board_id = $1 AND v.id = $2`,
      [boardId, versionId],
    );
    const row = result.rows[0];
    return row ? versionRecord(row) : undefined;
  }

  async restoreVersion(input: RestoreVersionInput): Promise<RestoreVersionResult> {
    try {
      await this.#db.transaction(async (tx) => {
        const updated = await tx.query(
          "UPDATE boards SET epoch = $1, head = 0 WHERE id = $2 AND epoch = $3 AND head = $4 RETURNING id",
          [input.newEpoch, input.boardId, input.expectedEpoch, input.expectedSeq],
        );
        if (!updated.rows[0]) throw new RestoreConflict();
        await tx.query("DELETE FROM actor_history WHERE board_id = $1", [input.boardId]);
        await tx.query(
          `INSERT INTO checkpoints (id, board_id, epoch, seq, digest, object_key, private)
           VALUES ($1, $2, $3, 0, $4, $1, true)
           ON CONFLICT (board_id, epoch, seq) DO NOTHING`,
          [
            input.checkpoint.id,
            input.boardId,
            input.newEpoch,
            Buffer.from(input.checkpoint.digest, "hex"),
          ],
        );
        await tx.query(
          `INSERT INTO checkpoint_documents (id, document) VALUES ($1, $2::jsonb)
           ON CONFLICT (id) DO NOTHING`,
          [input.checkpoint.id, JSON.stringify(input.checkpoint.document)],
        );
        await tx.query(
          `INSERT INTO versions
             (id, board_id, checkpoint_id, name, asset_ids, created_by, restored_from, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            input.preRestoreVersion.id,
            input.preRestoreVersion.boardId,
            input.preRestoreVersion.checkpointId,
            input.preRestoreVersion.name,
            input.preRestoreVersion.assetIds,
            input.preRestoreVersion.createdBy,
            input.preRestoreVersion.restoredFrom,
            new Date(input.preRestoreVersion.createdAt).toISOString(),
          ],
        );
        await writeThreadPositions(tx, input.boardId, input.threadPositions ?? []);
        await writeVersionActivity(tx, input.boardId, input.newEpoch, 0, input.activity);
        await writeIdempotency(tx, input.idempotency);
      });
    } catch (error) {
      if (error instanceof RestoreConflict) return { kind: "conflict" };
      if (!isIdempotencyConflict(error)) throw error;
      const prior = await this.findIdempotency(
        input.idempotency.tenantId,
        input.idempotency.actorId,
        input.idempotency.route,
        input.idempotency.requestKey,
      );
      if (!prior) throw error;
      if (!sameBytes(prior.payloadDigest, input.idempotency.payloadDigest))
        return { kind: "conflict" };
      return { kind: "replayed", status: prior.status, response: prior.response };
    }
    return { kind: "restored", epoch: input.newEpoch, head: 0 };
  }

  async recordHistoryLink(input: HistoryLink): Promise<void> {
    await this.#db.query(
      `INSERT INTO history_links (board_id, txn_id, target_txn_id, kind)
       VALUES ($1, $2, $3, $4) ON CONFLICT (board_id, txn_id) DO NOTHING`,
      [input.boardId, input.txnId, input.targetTxnId, input.kind],
    );
  }

  async getHistoryLink(boardId: string, txnId: string): Promise<HistoryLink | undefined> {
    const result = await this.#db.query<HistoryLinkRow>(
      "SELECT board_id, txn_id, target_txn_id, kind FROM history_links WHERE board_id = $1 AND txn_id = $2",
      [boardId, txnId],
    );
    return historyLinkRecord(result.rows[0]);
  }

  async loadActorHistory(
    boardId: string,
    epoch: number,
    actorId: string,
  ): Promise<ActorHistory | undefined> {
    const result = await this.#db.query<ActorHistoryRow>(
      `SELECT revision, undo_ids, redo_ids, undo_trimmed, redo_trimmed
       FROM actor_history WHERE board_id = $1 AND epoch = $2 AND actor_id = $3`,
      [boardId, epoch, actorId],
    );
    return actorHistory(result.rows[0]);
  }

  async readHistorySnapshot(
    boardId: string,
    actorId: string,
  ): Promise<HistorySnapshot | undefined> {
    const result = await this.#db.query<
      ActorHistoryRow & { role: Role; epoch: number; head: number | string }
    >(
      `SELECT m.role, b.epoch, b.head, h.revision, h.undo_ids, h.redo_ids, h.undo_trimmed, h.redo_trimmed
       FROM boards b JOIN members m ON m.board_id = b.id AND m.actor_id = $2
       LEFT JOIN actor_history h ON h.board_id = b.id AND h.epoch = b.epoch AND h.actor_id = m.actor_id
       WHERE b.id = $1 AND b.deleted_at IS NULL`,
      [boardId, actorId],
    );
    const row = result.rows[0];
    return (
      row && {
        role: row.role,
        epoch: row.epoch,
        head: Number(row.head),
        history: actorHistory(row),
      }
    );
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
          `INSERT INTO commits (board_id, epoch, seq, txn_id, actor_id, ops, undo, restored, description, assets)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10::jsonb)`,
          [
            input.boardId,
            input.epoch,
            input.seq,
            input.txnId,
            input.actorId,
            JSON.stringify(input.ops),
            JSON.stringify(input.undo),
            JSON.stringify(input.restored ?? []),
            input.description ?? null,
            input.assets === undefined ? null : JSON.stringify(input.assets),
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
        await writeThreadPositions(tx, input.boardId, input.threadPositions ?? []);
        for (const id of input.removed) {
          await tx.query(
            `INSERT INTO tombstones (board_id, epoch, id, seq) VALUES ($1, $2, $3, $4)
             ON CONFLICT (board_id, epoch, id) DO UPDATE SET seq = EXCLUDED.seq`,
            [input.boardId, input.epoch, id, input.seq],
          );
        }
        if (input.restored && input.restored.length > 0) {
          await tx.query(
            "DELETE FROM tombstones WHERE board_id = $1 AND epoch = $2 AND id = ANY($3::text[])",
            [input.boardId, input.epoch, input.restored],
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
          `INSERT INTO audit_events
             (board_id, epoch, seq, actor_id, kind, affected, outcome, request_id, actor_name, description, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11::timestamptz, now()))`,
          [
            input.boardId,
            input.epoch,
            input.seq,
            input.actorId,
            input.audit.kind,
            input.audit.affected,
            input.audit.outcome,
            input.audit.requestId,
            input.audit.actorName ?? null,
            input.description ?? null,
            input.audit.at === undefined ? null : new Date(input.audit.at).toISOString(),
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
        if (input.history) {
          const { revision, undo, redo } = input.history;
          await tx.query(
            `INSERT INTO actor_history (board_id, epoch, actor_id, revision, undo_ids, redo_ids, undo_trimmed, redo_trimmed)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (board_id, epoch, actor_id) DO UPDATE
             SET revision = EXCLUDED.revision, undo_ids = EXCLUDED.undo_ids, redo_ids = EXCLUDED.redo_ids,
                 undo_trimmed = EXCLUDED.undo_trimmed, redo_trimmed = EXCLUDED.redo_trimmed`,
            [
              input.boardId,
              input.epoch,
              input.actorId,
              revision,
              undo.entries,
              redo.entries,
              undo.trimmed,
              redo.trimmed,
            ],
          );
        }
        if (input.historyLink) {
          await tx.query(
            `INSERT INTO history_links (board_id, txn_id, target_txn_id, kind)
             VALUES ($1, $2, $3, $4)`,
            [
              input.historyLink.boardId,
              input.historyLink.txnId,
              input.historyLink.targetTxnId,
              input.historyLink.kind,
            ],
          );
        }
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
