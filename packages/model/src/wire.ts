/**
 * Roles, capabilities, problems, operations, transactions, WebSocket frames and checkpoints.
 * Source: architecture spec p9 to p19. Kept in `model` because it is the only package both the
 * server and the shared client may import (docs/specs/revisions.md R-23).
 *
 * Moved from the draft contract set (docs/specs/revisions.md R-17). Tags on each declaration:
 * [arch pN] or [product pN] means the name or rule is on that page. [draft] means the spec
 * requires the concept and does not give this name or shape.
 */

import type {
  Endpoint,
  Id,
  JsonValue,
  OrderKey,
  Pose,
  Scene,
  SceneAsset,
  SceneNode,
  TextAddress,
  TextKey,
} from "./scene";

/** Owner, editor, commenter, viewer. [product p10] */
export const ROLES = ["owner", "editor", "commenter", "viewer"] as const;
export type Role = (typeof ROLES)[number];

/** Features an adapter may declare. [arch p11] */
export const CAPABILITIES = [
  "presence",
  "history",
  "comments",
  "assets",
  "offlineQueue",
  "sharedVoting",
  "export",
  "richTextMerge",
] as const;
export type Capability = (typeof CAPABILITIES)[number];

/**
 * Error codes. QUOTA and UNAVAILABLE [arch p12], ID_REUSE [arch p14], CONFLICT [arch p11] are
 * named in the source. The others cover the named error classes on product p12 and the HTTP
 * statuses on arch p17; their spellings are draft.
 */
export const PROBLEM_CODES = [
  "QUOTA",
  "UNAVAILABLE",
  "ID_REUSE",
  "CONFLICT",
  "UNAUTHENTICATED",
  "PERMISSION_DENIED",
  "NOT_FOUND",
  "INCOMPATIBLE_VERSION",
  "VALIDATION",
  "RULE_VIOLATION",
  "STALE_EPOCH",
  "DELETED",
  "TOO_LARGE",
  "RATE_LIMITED",
] as const;
export type ProblemCode = (typeof PROBLEM_CODES)[number];

/**
 * Default retryability for each problem code. A builder may pass an explicit value for one
 * problem; the value on the frame then wins over this table. [draft; R-26]
 */
export const PROBLEM_RETRYABLE = {
  QUOTA: false,
  UNAVAILABLE: true,
  ID_REUSE: false,
  CONFLICT: false,
  UNAUTHENTICATED: false,
  PERMISSION_DENIED: false,
  NOT_FOUND: false,
  INCOMPATIBLE_VERSION: false,
  VALIDATION: false,
  RULE_VIOLATION: false,
  STALE_EPOCH: false,
  DELETED: false,
  TOO_LARGE: false,
  RATE_LIMITED: true,
} as const satisfies Record<ProblemCode, boolean>;

/** [arch p17: "code, requestId, retryable and a display message"] */
export interface Problem {
  readonly code: ProblemCode;
  readonly requestId: string;
  readonly retryable: boolean;
  readonly message: string;
  /** Objects or fields the problem concerns. [draft; product p12 "identifies the rejected portion"] */
  readonly affected?: readonly Id[];
}

/** Sync engines of reference wire v1. [arch p11] */
export const ENGINES = ["yjs-v1", "ot-v1"] as const;
export type Engine = (typeof ENGINES)[number];

/** Operation names. Those marked draft are required by the spec but not named in the prose. */
export const OP_TYPES = [
  "node.add", // [arch p9]
  "node.place", // [arch p16]
  "node.remove", // [draft] deletion is required (arch p9, p15), the name is not given
  "node.lock", // [draft] persistent locks are enforced by the authority (arch p9)
  "node.assets", // [arch p9]
  "edge.put", // [arch p9]
  "edge.remove", // [draft]
  "asset.attach", // [arch p9]
  "field.set", // [arch p9]
  "field.unset", // [arch p9]
  "text.edit", // [arch p16]
  "text.replaceIf", // [arch p11]
  "domain.run", // [arch p10]
  "history.undo", // [draft] personal undo is server-checked (arch p15), the op name is not given
  "history.redo", // [draft]
] as const;
export type OpType = (typeof OP_TYPES)[number];

/** [arch p9: "node.add carries a namespace, default dimensions and stable ID"] */
export interface NodeAddOp {
  readonly op: "node.add";
  readonly node: SceneNode;
}

/**
 * Moves a node. Parent and order travel together. [arch p15, p16 "node.place(TR-46, review, h)"]
 * `pose` is present when the placement also changes position or size.
 */
export interface NodePlaceOp {
  readonly op: "node.place";
  readonly id: Id;
  readonly parentId: Id | null;
  readonly order: OrderKey;
  readonly pose?: Pose;
  /**
   * Neighbours the client intends to sit between. Null means the start or the end. [draft]
   * The authority uses them when `order` collides or is exhausted, and writes the key it chose
   * into the normalized op of the commit. [arch p18 "normalized ops"]
   */
  readonly between?: { readonly after: Id | null; readonly before: Id | null };
}

/** [draft; rule on arch p9] */
export interface NodeLockOp {
  readonly op: "node.lock";
  readonly id: Id;
  readonly locked: boolean;
}

/** [draft] */
export interface NodeRemoveOp {
  readonly op: "node.remove";
  readonly id: Id;
}

/** [arch p9: "node.assets records references"] */
export interface NodeAssetsOp {
  readonly op: "node.assets";
  readonly id: Id;
  readonly assetIds: readonly Id[];
}

/** [arch p9: "edge.put checks source, direction, target and port validity"] */
export interface EdgePutOp {
  readonly op: "edge.put";
  readonly id: Id;
  readonly type: string;
  readonly v: number;
  readonly a: Endpoint;
  readonly b: Endpoint;
  readonly order: OrderKey;
  readonly props: Readonly<Record<string, JsonValue>>;
  /**
   * Initial label text. Applied only when the edge does not exist yet. On an existing edge it
   * is ignored, and label text changes through text operations addressed by `edgeId`. [draft]
   */
  readonly texts?: Readonly<Record<TextKey, string>>;
}

/** [draft] */
export interface EdgeRemoveOp {
  readonly op: "edge.remove";
  readonly id: Id;
}

/** [arch p9: "asset.attach registers a ready asset"] */
export interface AssetAttachOp {
  readonly op: "asset.attach";
  readonly assetId: Id;
}

/**
 * [arch p9: "field.set and field.unset modify plugin-permitted props fields only"]
 * `path` addresses a value inside `props`. Segments are property names or part ids, never
 * array indices. [arch p5]
 */
export interface FieldSetOp {
  readonly op: "field.set";
  readonly target: "node" | "edge";
  readonly id: Id;
  readonly path: readonly string[];
  readonly value: JsonValue;
}

export interface FieldUnsetOp {
  readonly op: "field.unset";
  readonly target: "node" | "edge";
  readonly id: Id;
  readonly path: readonly string[];
}

/**
 * Engine-specific text delta. [arch p15]
 * Yjs: `base` is the base64 state vector, `data` the base64 update.
 * OT: `base` is the field revision as a decimal string, `data` the base64 OT operation.
 */
export interface TextEditOp {
  readonly op: "text.edit";
  readonly at: TextAddress;
  readonly engine: Engine;
  readonly base: string;
  readonly data: string;
}

/** [arch p11: compare expectedHash with SHA-256 of the entire current UTF-8 text] */
export interface TextReplaceIfOp {
  readonly op: "text.replaceIf";
  readonly at: TextAddress;
  readonly expectedHash: string;
  readonly text: string;
}

/** [arch p10: authorizeAndExpand converts domain.run into replayable operations] */
export interface DomainRunOp {
  readonly op: "domain.run";
  readonly command: string;
  readonly input: JsonValue;
}

/** [draft; behaviour on arch p15] */
export interface HistoryUndoOp {
  readonly op: "history.undo";
  readonly txnId: string;
}

export interface HistoryRedoOp {
  readonly op: "history.redo";
  readonly txnId: string;
}

export type Op =
  | NodeAddOp
  | NodePlaceOp
  | NodeRemoveOp
  | NodeLockOp
  | NodeAssetsOp
  | EdgePutOp
  | EdgeRemoveOp
  | AssetAttachOp
  | FieldSetOp
  | FieldUnsetOp
  | TextEditOp
  | TextReplaceIfOp
  | DomainRunOp
  | HistoryUndoOp
  | HistoryRedoOp;

/** [arch p18: "txn includes boardId, epoch, baseSeq, id, ops and optional dependsOn"] */
export interface Txn {
  readonly boardId: Id;
  readonly epoch: number;
  readonly baseSeq: number;
  readonly id: string;
  readonly ops: readonly Op[];
  readonly dependsOn?: readonly string[];
  /** [draft, P-03] Plain-text history description, at most 200 Unicode code points. */
  readonly description?: string;
}

/** Shared submissions carry the observed personal history revision. Local operations stay portable. */
export type SubmitOp =
  | Exclude<Op, HistoryUndoOp | HistoryRedoOp>
  | ((HistoryUndoOp | HistoryRedoOp) & { readonly expectedRevision: number });
export type SubmitTxn = Omit<Txn, "ops"> & { readonly ops: readonly SubmitOp[] };

/** A member as the server reports them. [arch p11; shape is draft] */
export interface Actor {
  readonly id: Id;
  readonly name: string;
}

/** [arch p18: "device, selection and optional coordinates and text anchors"] */
export interface PresenceValue {
  readonly device: "desktop" | "phone" | "tablet";
  readonly selection: readonly Id[];
  readonly cursor?: { readonly x: number; readonly y: number };
  /**
   * World point at the centre of the member's canvas, and its zoom. A follower shows the same
   * centre and zoom in its own viewport, so different screen sizes follow correctly. [product p4
   * "Follow", E-01; draft]
   */
  readonly view?: {
    readonly center: { readonly x: number; readonly y: number };
    readonly zoom: number;
  };
  readonly text?: { readonly at: TextAddress; readonly anchor: string; readonly head?: string };
  readonly following?: Id;
}

/**
 * [arch p13, p18: ticket, protocol version, last epoch and contiguous since]
 * `epoch: 0` means no baseline and requires `since: 0`. Any other pair with epoch 0 is invalid.
 */
export interface HelloFrame {
  readonly t: "hello";
  readonly ticket: string;
  readonly protocol: 2;
  readonly epoch: number;
  readonly since: number;
}

/** [arch p18] */
export interface PingFrame {
  readonly t: "ping";
  readonly nonce: string;
}

/** [arch p18] */
export interface SubmitFrame {
  readonly t: "submit";
  readonly txn: SubmitTxn;
}

/** [arch p18] */
export interface PresenceSetFrame {
  readonly t: "presence.set";
  readonly value: PresenceValue | null;
}

export const CLIENT_FRAME_TYPES = ["hello", "ping", "submit", "presence.set"] as const;
export type ClientFrame = HelloFrame | PingFrame | SubmitFrame | PresenceSetFrame;

/** [arch p13: "welcome returns room epoch, head, role and capabilities"] */
export interface WelcomeFrame {
  readonly t: "welcome";
  readonly epoch: number;
  readonly head: number;
  readonly role: Role;
  readonly capabilities: readonly Capability[];
  /** [arch p11: engine is pinned per room epoch; field name is draft] */
  readonly engine: Engine;
  /** [arch p19 rules_version; field name is draft] */
  readonly rulesVersion: string;
  /** The verified member this connection acts as. [arch p13 "the server resolves actor"] */
  readonly actor: Actor;
  /** [arch p18 "the service adds actor and sessionId"] */
  readonly sessionId: string;
}

/**
 * [arch p13: "reset with a stateUrl frozen at epoch/seq"; arch p18: "an authorized same-origin
 * snapshot"]. `stateUrl` is an origin-relative path. Before fetching, the client resolves it with
 * the URL parser and compares the origin with the service origin, and applies the same rule to
 * every redirect. Schema validation alone does not establish the origin.
 * Besides the handshake, the draft sends it to online members when a commit is too large for one
 * frame (docs/specs/revisions.md R-11). That use is draft.
 */
export interface ResetFrame {
  readonly t: "reset";
  readonly epoch: number;
  readonly seq: number;
  readonly stateUrl: string;
}

/** [arch p18: "ready marks the end of the ordered prefix"] */
export interface ReadyFrame {
  readonly t: "ready";
  readonly epoch: number;
  readonly seq: number;
}

/** [arch p18: "commit carries epoch, seq, txnId, actor and normalized ops"] */
export interface CommitFrame {
  readonly t: "commit";
  readonly epoch: number;
  readonly seq: number;
  readonly txnId: string;
  readonly actor: Actor;
  readonly ops: readonly Op[];
  /** Server-resolved metadata for assets registered by this commit. [draft] */
  readonly assets?: readonly SceneAsset[];
  /** [draft, P-03] The submitted history description, when supplied. */
  readonly description?: string;
  /** Server time in milliseconds since the epoch. [product p10 "author, time"; field name is draft] */
  readonly at: number;
}

/** Outcome of a conditional undo. [arch p15, p18] */
export type AckOutcome = "applied" | "partial" | "noop";

/** [arch p18: "ack signals persistence and may include skipped fields and reasons"] */
export interface AckFrame {
  readonly t: "ack";
  readonly txnId: string;
  readonly epoch: number;
  readonly seq: number;
  readonly outcome: AckOutcome;
  readonly skipped?: readonly {
    readonly id: Id;
    readonly field: string;
    readonly reason: string;
  }[];
}

/** [arch p18: "reject carries Problem"] */
export interface RejectFrame {
  readonly t: "reject";
  readonly txnId: string;
  readonly problem: Problem;
}

/** [arch p18] */
export interface PongFrame {
  readonly t: "pong";
  readonly nonce: string;
}

/**
 * `presence.set` as broadcast: "The service adds actor and sessionId before broadcast."
 * `value` is null on disconnect or expiry. [arch p18]
 */
export interface PresenceFrame {
  readonly t: "presence.set";
  readonly actor: Actor;
  readonly sessionId: string;
  readonly value: PresenceValue | null;
}

/** [arch p18] */
export interface RoleChangedFrame {
  readonly t: "role.changed";
  /** Null when read access is revoked and the session is closing. [arch p13] */
  readonly role: Role | null;
}

/** Side-resource kinds. [arch p18 "comments, versions and other side resources"; list is draft] */
export const RESOURCE_KINDS = [
  "thread",
  "comment",
  "version",
  "activity",
  "invite",
  "member",
  "asset",
] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

/** [arch p18: "include kind and id. Refetch the resource."] */
export interface ResourceChangedFrame {
  readonly t: "resource.changed";
  readonly kind: ResourceKind;
  readonly id: Id;
}

/** [arch p18] */
export interface ErrorFrame {
  readonly t: "error";
  readonly problem: Problem;
}

export const SERVER_FRAME_TYPES = [
  "welcome",
  "reset",
  "ready",
  "commit",
  "ack",
  "reject",
  "pong",
  "presence.set",
  "role.changed",
  "resource.changed",
  "error",
] as const;
export type ServerFrame =
  | WelcomeFrame
  | ResetFrame
  | ReadyFrame
  | CommitFrame
  | AckFrame
  | RejectFrame
  | PongFrame
  | PresenceFrame
  | RoleChangedFrame
  | ResourceChangedFrame
  | ErrorFrame;

/**
 * Collaboration checkpoint: a portable scene plus private engine state, frozen at an epoch and
 * seq. [arch p5, p19]
 */
export interface Checkpoint {
  readonly format: "blanco-checkpoint";
  readonly version: 1;
  readonly boardId: Id;
  readonly epoch: number;
  readonly seq: number;
  readonly engine: Engine;
  readonly rulesVersion: string;
  /** SHA-256 of the canonical scene serialization. [arch p24] */
  readonly digest: string;
  readonly scene: Scene;
  /** Deleted ids retained so they cannot be resurrected. [arch p15, p19] */
  readonly tombstones: readonly Id[];
  /** Base64 engine state per text field. [arch p19 "portable scene plus engine state"; shape is draft] */
  readonly engineState: readonly { readonly at: TextAddress; readonly data: string }[];
}
