/**
 * Adapter and session contracts. Source: architecture spec p8, p11 and product spec p10, p12.
 *
 * Moved from the draft contract set (docs/specs/revisions.md R-17). Tags on each declaration:
 * [arch pN] or [product pN] means the name or rule is on that page. [draft] means the spec
 * requires the concept and does not give this name or shape.
 */

import type {
  AckOutcome,
  Actor,
  Capability,
  Cleanup,
  ExportPolicy,
  Id,
  JsonValue,
  Op,
  PresenceValue,
  Problem,
  Result,
  Role,
  Scene,
  TextAddress,
} from "@blanco/model";

/** How far a submitted transaction got locally. [arch p8 "receipt.local distinguishes local persistence from volatile state"] */
export type LocalStatus = "volatile" | "persisted";

/** Authoritative outcome of a transaction. [arch p8, p18] */
export interface Settlement {
  readonly seq: number;
  readonly epoch: number;
  readonly outcome: AckOutcome;
  readonly skipped: readonly { readonly id: Id; readonly field: string; readonly reason: string }[];
}

/** [arch p8] */
export interface Receipt {
  readonly txnId: string;
  readonly affected: readonly Id[];
  readonly local: LocalStatus;
  /**
   * Resolves to the settlement, or to a problem on rejection. Stays pending while offline.
   * Resolves to UNAVAILABLE if the session closes first. [arch p8]
   */
  readonly settled: Promise<Result<Settlement>>;
}

/** Immutable view of confirmed state plus the pending overlay. [arch p8] */
export interface Snapshot {
  readonly scene: Scene;
  /** Room epoch. 0 for a local board. [draft] */
  readonly epoch: number;
  /** Last contiguous authoritative sequence applied. [arch p8] */
  readonly seq: number;
  /** Transactions drawn but not yet confirmed. [arch p8] */
  readonly pendingIds: readonly string[];
}

/** Where a change came from. [product p12 "Changes identify their source and affected objects"] */
export type ChangeSource = "local" | "remote" | "correction";

/** [arch p8 "subscribe reports affected IDs"] */
export interface Change {
  readonly source: ChangeSource;
  readonly affected: readonly Id[];
  readonly snapshot: Snapshot;
  /** Remote authority author, including on a correction when known. [arch p16; draft] */
  readonly attribution?: {
    readonly actor: Actor;
    readonly description?: string;
  };
}

/** Connection and save state for the header. [product p10; arch p13 Figure 2] */
export type SessionStatus =
  | {
      readonly kind: "local";
      readonly durable: boolean;
      /**
       * Browser storage is unavailable, so nothing survives this tab. The header shows "This
       * tab only" and offers native export. `durable` is then always false. [arch p12]
       */
      readonly tabOnly?: true;
    }
  | { readonly kind: "opening" }
  | { readonly kind: "online"; readonly pending: number }
  | { readonly kind: "offline"; readonly pending: number }
  | { readonly kind: "read-only"; readonly reason: "role" | "epoch" | "lease" | "version" }
  | { readonly kind: "closed" };

/** [arch p8 "Text bindings expose relative anchors and replace"] */
export interface TextBinding {
  readonly at: TextAddress;
  read(): string;
  /** Opaque position that survives concurrent edits. [arch p7, p15] */
  anchorAt(index: number): string;
  /** Current index of an anchor, or null if its context was deleted. */
  indexOf(anchor: string): number | null;
  /**
   * Replaces the range between two anchors and submits one text operation. The adapter chooses
   * it: `text.edit` when the session declares `richTextMerge`, otherwise `text.replaceIf` over
   * the whole field. Callers never build engine data, and anchors are opaque strings. [arch p11]
   */
  replace(fromAnchor: string, toAnchor: string, text: string): Result<Receipt>;
  subscribe(listener: (text: string, source: ChangeSource) => void): Cleanup;
  release(): void;
}

/** [arch p8 "The asset port stages, confirms and reads assets"] */
export interface AssetPort {
  stage(file: Blob, name: string): Promise<Result<{ readonly assetId: Id }>>;
  /** Releases one consumer’s claim to unattached staged bytes. Shared reservations and stored bytes remain for server cleanup. [draft] */
  discardStaged?(assetId: Id): void;
  status(assetId: Id): "pending" | "ready" | "failed" | "unavailable";
  retry(assetId: Id): Promise<Result<{ readonly assetId: Id }>>;
  read(assetId: Id, variant: "preview" | "original"): Promise<Result<Blob>>;
}

/** [arch p8 "Presence is optional and never establishes document authority"] */
export interface PresencePort {
  /** `TOO_LARGE` above the presence payload limit (arch p18). Never queued: the latest value wins. */
  set(value: PresenceValue | null): Result<void>;
  /**
   * Calls the listener once synchronously with the current members, then on every change, so a
   * view mounted late sees members that are already present. Never includes this session. [draft]
   */
  subscribe(
    listener: (
      members: readonly {
        readonly actorId: Id;
        readonly name: string;
        readonly value: PresenceValue;
      }[],
    ) => void,
  ): Cleanup;
}

/** Side resources by HTTP operation id. [arch p8 "resources.call / subscribe"] */
export interface ResourcePort {
  call(operationId: string, input: JsonValue): Promise<Result<JsonValue>>;
  /** Notifications carry kind and id only. Refetch after one arrives. [arch p18] */
  subscribe(listener: (kind: string, id: Id) => void): Cleanup;
}

/**
 * Personal undo and redo targets of the session's actor. Present when the session declares
 * `history`. Undo itself is submitted as `history.undo` / `history.redo` and checked by the
 * authority (arch p15, R-19). [draft]
 */
export interface HistoryPort {
  /** The transaction an undo would target now, or null. */
  undoTarget(): string | null;
  /** The transaction a redo would target now, or null. */
  redoTarget(): string | null;
  /** Called whenever either target changes. */
  subscribe(listener: () => void): Cleanup;
}

/**
 * Work the authority will not take as it is: pending transactions isolated by an epoch change,
 * rejected, or aimed at a deleted object. Kept for the user to copy, never resent automatically.
 * [arch p14 "keep copyable drafts", p12 "Drafts are isolated by board, user, object and field";
 * product C-05; R-18 item 3; draft]
 */
export interface Draft {
  /** Stable for the life of the draft. Equal to `txnId` for a transaction draft. */
  readonly id: string;
  readonly txnId: string;
  /** The epoch the work was written against. */
  readonly epoch: number;
  /** When the adapter isolated it, in epoch milliseconds. Survives reload with the draft. */
  readonly isolatedAt: number;
  /** Why it was isolated: `STALE_EPOCH`, `DELETED`, `RULE_VIOLATION` and so on. */
  readonly problem: Problem;
  readonly description?: string;
  /** The operations as submitted, for inspection. Hosts never resubmit them blindly. */
  readonly ops: readonly Op[];
  /** Objects the draft touched, for "Deleted" and "copy" affordances. */
  readonly affected: readonly Id[];
  /**
   * Each text field the draft wrote, with the text as the user last saw it. Only submitted text:
   * an unconfirmed IME composition stays in the input layer and never reaches the adapter
   * (hard rule 7).
   */
  readonly texts: readonly { readonly at: TextAddress; readonly text: string }[];
}

/** Isolated drafts of this session's actor. [draft] */
export interface DraftPort {
  /** Newest first by `isolatedAt`, ties by `id`. */
  list(): readonly Draft[];
  subscribe(listener: (drafts: readonly Draft[]) => void): Cleanup;
  /** The user dismissed it. Unknown ids are ignored. */
  discard(id: string): void;
}

/** One open document. Several editors may share it. [arch p4, p8] */
export interface Session {
  readonly boardId: Id;
  readonly role: Role;
  /** Resolves creator IDs to display names for this board. [draft, R-28] */
  readonly creatorName?: (memberId: Id) => string | undefined;
  /** What the adapter can do. Whether this member may is `role` and `exportPolicy`. [arch p11] */
  readonly capabilities: readonly Capability[];
  /**
   * Absent for a local board, which has no policy. An export action is enabled only when the
   * `export` capability is declared and this policy admits `role`. The server checks again. [draft, R-09]
   */
  readonly exportPolicy?: ExportPolicy;
  snapshot(): Snapshot;
  subscribe(listener: (change: Change) => void): Cleanup;
  status(): SessionStatus;
  subscribeStatus(listener: (status: SessionStatus) => void): Cleanup;
  /** Admits a transaction into local processing and returns at once. [arch p8] */
  submit(ops: readonly Op[], options?: SubmitOptions): Result<Receipt>;
  text(at: TextAddress): TextBinding;
  readonly assets: AssetPort;
  /** Absent when the adapter does not declare `history`. */
  readonly history?: HistoryPort;
  /** Absent when the adapter does not declare `presence`. */
  readonly presence?: PresencePort;
  /** Absent for the local adapter. */
  readonly resources?: ResourcePort;
  /** Absent when the adapter never isolates work (the local adapter has one writer). */
  readonly drafts?: DraftPort;
  /** [draft, D-03] Fence submissions until abort. Confirm durable local writes and outbox entries without waiting for edit acknowledgements. Shared uploads must finish; failed uploads and unattached local image bytes prevent reload. */
  prepareReload?(signal: AbortSignal): Promise<Result<void>>;
  /** Protects pending local state and closes the connection. Safe to repeat. [arch p4, p8] */
  close(): Promise<void>;
}

export interface SubmitOptions {
  /** Caller-chosen id for retry. Generated when absent. [arch p8, p14] */
  readonly txnId?: string;
  readonly dependsOn?: readonly string[];
  /** Human-readable history description. [product p11 P-03] */
  readonly description?: string;
  /** Transactions sharing a group are undone and redone together. [arch p24 "undo scope"; draft] */
  readonly undoGroup?: string;
}

/** [arch p8 "Adapter.open"] */
export interface OpenRequest {
  readonly boardId: Id;
  readonly signal?: AbortSignal;
}

/** The frontend integration point. [arch p11] */
export interface Adapter {
  readonly kind: string;
  open(request: OpenRequest): Promise<Result<Session>>;
}
