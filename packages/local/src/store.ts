/**
 * IndexedDB layout of the local adapter. Source: architecture spec p12. Keys, indexes and record
 * fields are draft (docs/specs/revisions.md R-20).
 *
 * Moved from the draft contract set (docs/specs/revisions.md R-17). Tags on each declaration:
 * [arch pN] or [product pN] means the name or rule is on that page. [draft] means the spec
 * requires the concept and does not give this name or shape.
 */

import type {
  AckOutcome,
  Id,
  JsonValue,
  Op,
  Problem,
  SceneEdge,
  SceneNode,
  Sha256,
  TextAddress,
} from "@blanco/model";

export const LOCAL_DB_NAME = "blanco";
/** 2 adds `txnDrafts` (TASK44-C01). The upgrade only creates missing stores. */
export const LOCAL_DB_VERSION = 2;

export interface StoreDefinition {
  readonly keyPath: readonly string[];
  readonly indexes: Readonly<Record<string, readonly string[]>>;
}

/** One entry per object store. A write group lists stores that commit in one IndexedDB transaction. */
export const LOCAL_STORES = {
  boards: { keyPath: ["boardId"], indexes: { byOpened: ["openedAt"] } },
  nodes: { keyPath: ["boardId", "id"], indexes: { byParent: ["boardId", "parentId"] } },
  edges: { keyPath: ["boardId", "id"], indexes: {} },
  journal: {
    keyPath: ["boardId", "epoch", "txnId"],
    indexes: { byOrder: ["boardId", "localSeq"] },
  },
  outbox: { keyPath: ["boardId", "epoch", "txnId"], indexes: { byOrder: ["boardId", "localSeq"] } },
  assets: { keyPath: ["boardId", "assetId"], indexes: { bySha: ["sha256"] } },
  drafts: {
    keyPath: ["boardId", "actorId", "nodeId", "fieldKey"],
    indexes: { byUpdated: ["updatedAt"] },
  },
  /** Shared work isolated from the pending queue, behind `Session.drafts`. [arch p14, R-18 item 3; draft] */
  txnDrafts: {
    keyPath: ["boardId", "actorId", "epoch", "txnId"],
    indexes: { byIsolated: ["boardId", "actorId", "isolatedAt"] },
  },
  /** Room-private rule state of a local board. [arch p10 "room-private writes saved atomically with the commit"] */
  privateState: { keyPath: ["boardId", "key"], indexes: {} },
  leases: { keyPath: ["boardId"], indexes: {} },
  settings: { keyPath: ["key"], indexes: {} },
} as const satisfies Readonly<Record<string, StoreDefinition>>;

export type LocalStoreName = keyof typeof LOCAL_STORES;

/** Stores that must commit together. An abort returns QUOTA or UNAVAILABLE. [arch p12] */
export const WRITE_GROUPS = {
  /** "Commit each confirmed operation with head." [arch p12] */
  applyTransaction: ["boards", "nodes", "edges", "journal", "privateState"],
  /** "Write atomically before marking saved." [arch p12] */
  queueShared: ["journal", "outbox"],
  /** Local data and attachments save together. [product p6] */
  attachAsset: ["assets", "nodes", "journal", "boards"],
  /**
   * Moving pending shared work to drafts: delete its journal and outbox records, write the
   * transaction draft and the field drafts of the text it wrote. Discarding a draft deletes the
   * transaction draft and those field drafts in the same group. [R-18 item 3; draft]
   */
  isolateShared: ["journal", "outbox", "txnDrafts", "drafts"],
  /** Fencing token is verified and bumped in one step. [arch p12] */
  takeLease: ["leases"],
} as const satisfies Readonly<Record<string, readonly LocalStoreName[]>>;

/**
 * What reopening a board reads, in order. [arch p12 "Reopen from the latest snapshot and replay
 * local records and drafts in order"]
 *
 * `boards`, `nodes` and `edges` are the snapshot: they hold confirmed state only. A journal record
 * that also has an outbox record is unconfirmed shared work and is replayed over the snapshot as
 * the pending overlay. An outbox record left in `sent` is sent again with the same `txnId`.
 */
export const REOPEN_ORDER = [
  "leases",
  "boards",
  "nodes",
  "edges",
  "privateState",
  "journal",
  "outbox",
  "assets",
  "drafts",
  "txnDrafts",
] as const satisfies readonly LocalStoreName[];

/** [arch p12 "Local checkpoints, projections, document and type versions"] */
export interface BoardRecord {
  readonly boardId: Id;
  readonly title: string;
  readonly origin: "local" | "shared";
  /** Room epoch for a shared board. 0 for a local board. */
  readonly epoch: number;
  /** Last contiguous confirmed sequence. */
  readonly head: number;
  /** Count of local transactions applied, for ordering the journal. */
  readonly localSeq: number;
  readonly formatVersion: 1;
  readonly pluginVersions: Readonly<Record<string, string>>;
  readonly openedAt: number;
}

export type NodeRecord = SceneNode & { readonly boardId: Id };
export type EdgeRecord = SceneEdge & { readonly boardId: Id };

/** [arch p12 "Store commands and dependencies by boardId, epoch and transaction ID"] */
export interface JournalRecord {
  readonly boardId: Id;
  readonly epoch: number;
  readonly txnId: string;
  readonly localSeq: number;
  /** [arch p14 "Record actor, prior values, last writer and inverse description at commit"] */
  readonly actorId: Id;
  /** The normalized operations that were applied. */
  readonly ops: readonly Op[];
  /** The operations as submitted, before expansion. A retry is compared against these. [arch p14] */
  readonly submitted: readonly Op[];
  /** `sha256Utf8` of the canonical JSON of `submitted`. Same id, other digest: ID_REUSE. [arch p14] */
  readonly digest: Sha256;
  readonly dependsOn: readonly string[];
  /**
   * Operations that restore the prior values. On a local board the lease allows one writer, so
   * the newest record that is not undone is always the last writer of what it touched. On a
   * shared board the authority decides eligibility and this is only the optimistic inverse.
   */
  readonly undo: readonly Op[];
  /** Transactions sharing a group are undone together. From `SubmitOptions.undoGroup`. [draft] */
  readonly undoGroup?: string;
  /** For an undo or redo transaction, the transaction it targeted. [draft] */
  readonly reverses?: string;
  /** How an undo or redo settled, so a retry after reopen reports the same outcome. [draft] */
  readonly settlement?: {
    readonly outcome: AckOutcome;
    readonly skipped: readonly {
      readonly id: Id;
      readonly field: string;
      readonly reason: string;
    }[];
  };
  /** Set by the transaction that undid this one. Redo clears it. [draft] */
  readonly undoneBy?: string;
  /** Inverse description shown in the activity list. [arch p14] */
  readonly description: string;
  readonly at: number;
}

/** A transaction waiting for the shared authority. Same key as its journal record. [arch p12] */
export interface OutboxRecord {
  readonly boardId: Id;
  readonly epoch: number;
  readonly txnId: string;
  readonly localSeq: number;
  /** Bound to the account that created it. [arch p22 "Bind pending work to actor, room and epoch"] */
  readonly actorId: Id;
  /** Authoritative sequence the transaction was built on. Sent as `txn.baseSeq`. [arch p18] */
  readonly baseSeq: number;
  readonly state: "queued" | "sent" | "blocked-on-asset" | "isolated";
  readonly attempts: number;
}

/** [arch p12 "Attachment blobs and digests ... failed uploads"] */
export interface AssetRecord {
  readonly boardId: Id;
  readonly assetId: Id;
  readonly sha256: Sha256;
  readonly blob: Blob;
  readonly preview?: Blob;
  readonly upload: "local-only" | "pending" | "ready" | "failed";
}

/** One room-private value. A null value is never stored: the record is deleted. [draft] */
export interface PrivateStateRecord {
  readonly boardId: Id;
  readonly key: string;
  readonly value: JsonValue;
}

/** [arch p12 "Isolate drafts by board, user, object and field"] */
export interface DraftRecord {
  readonly boardId: Id;
  readonly actorId: Id;
  /** The node or edge that owns the field. */
  readonly nodeId: Id;
  /** `field` or `partId/field`, as in SceneNode.texts. */
  readonly fieldKey: string;
  readonly at: TextAddress;
  readonly text: string;
  readonly reason: "editing" | "rejected" | "deleted-target" | "old-epoch";
  readonly updatedAt: number;
}

/**
 * A durable `Draft` (session contract) of the actor that wrote it. Bound to board, actor and
 * epoch (arch p22): a session loads only its own actor's records. Text the draft wrote is also kept
 * as field-level `DraftRecord`s for text recovery; those are written in the same
 * `isolateShared` group. [TASK44-C01; draft]
 */
export interface TxnDraftRecord {
  readonly boardId: Id;
  readonly actorId: Id;
  readonly epoch: number;
  readonly txnId: string;
  readonly problem: Problem;
  readonly description?: string;
  readonly ops: readonly Op[];
  readonly affected: readonly Id[];
  readonly texts: readonly { readonly at: TextAddress; readonly text: string }[];
  readonly isolatedAt: number;
}

/**
 * One writer tab per board. [arch p12]
 * `token` increases on every takeover. A writer checks its token inside each write transaction
 * and stops if a larger one is stored.
 */
export interface LeaseRecord {
  readonly boardId: Id;
  readonly token: number;
  readonly tabId: string;
  readonly renewedAt: number;
}

/** Reference lease timings in milliseconds. [draft] */
export const LEASE = { renewEvery: 5_000, expiresAfter: 15_000 } as const;
