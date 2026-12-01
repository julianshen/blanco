/**
 * HTTP operations of the reference service and the drafted bodies. Source: architecture spec p17,
 * product spec p24. Paths are relative to /api/v1. Operation id spellings and body field names
 * are draft.
 *
 * Moved from the draft contract set (docs/specs/revisions.md R-17). Tags on each declaration:
 * [arch pN] or [product pN] means the name or rule is on that page. [draft] means the spec
 * requires the concept and does not give this name or shape.
 */

import type { ExportPolicy } from "./result";
import type { Id, Point, SceneAsset, Sha256 } from "./scene";
import type { Actor, Capability, Role } from "./wire";

/** [draft] Working maximum for the longest edge of a browser-generated asset preview. */
export const ASSET_PREVIEW_MAX_EDGE = 1024;

export interface Operation {
  readonly id: string;
  readonly method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  readonly path: string;
  /** Minimum role. "public" needs no identity. "authenticated" needs identity but no membership. */
  readonly minRole: Role | "authenticated" | "public";
  /** True when the request takes an Idempotency-Key header. [arch p17] */
  readonly idempotent: boolean;
  /** Finer checks beyond the minimum role. [arch p17] */
  readonly also?: string;
  /** JSON request body, as `file#/$defs/name` under `schemas/`. Absent when not drafted. */
  readonly request?: string;
  /** Whether the JSON body may be omitted. Defaults to false. */
  readonly requestOptional?: boolean;
  /** JSON success body, in the same form. Absent when not drafted or not JSON. */
  readonly response?: string;
  /** Query parameters. [draft] */
  readonly query?: readonly ({
    readonly name: string;
    readonly required: boolean;
  } & (
    | { readonly minimum: number }
    | { readonly text: true; readonly default?: string }
    | { readonly values: readonly string[]; readonly default?: string }
  ))[];
}

export const OPERATIONS = [
  {
    id: "getHealth",
    method: "GET",
    path: "/health",
    minRole: "public",
    idempotent: false,
    response: "http.schema.json#/$defs/health",
  },
  {
    id: "createDemoSession",
    method: "POST",
    path: "/demo/sessions",
    minRole: "public",
    idempotent: false,
    also: "Only when DEMO_IDENTITY_ENABLED is set and the Origin is allowed.",
    request: "http.schema.json#/$defs/demoSessionRequest",
    response: "http.schema.json#/$defs/demoSession",
  },
  {
    id: "createBoard",
    method: "POST",
    path: "/boards",
    minRole: "authenticated",
    idempotent: true,
    request: "http.schema.json#/$defs/createBoardRequest",
    response: "http.schema.json#/$defs/board",
  },
  {
    id: "getBoard",
    method: "GET",
    path: "/boards/{boardId}",
    minRole: "viewer",
    idempotent: false,
    response: "http.schema.json#/$defs/board",
  },
  {
    id: "renameBoard",
    method: "PATCH",
    path: "/boards/{boardId}",
    minRole: "editor",
    idempotent: true,
    also: "Body carries expectedEpoch and expectedSeq.",
    request: "http.schema.json#/$defs/renameBoardRequest",
    response: "http.schema.json#/$defs/board",
  },
  {
    id: "createSession",
    method: "POST",
    path: "/boards/{boardId}/sessions",
    minRole: "viewer",
    idempotent: false,
    also: "Returns a single-use, short-lived WS ticket.",
    response: "http.schema.json#/$defs/sessionTicket",
  },
  {
    id: "getMyHistory",
    method: "GET",
    path: "/boards/{boardId}/history/me",
    minRole: "editor",
    idempotent: false,
    also: "Returns only the authenticated actor's current-epoch targets. Private, no-store.",
    response: "http.schema.json#/$defs/myHistoryResponse",
  },
  {
    id: "getState",
    method: "GET",
    path: "/boards/{boardId}/state",
    minRole: "viewer",
    idempotent: false,
    also: "Query epoch and seq select a frozen checkpoint.",
    response: "checkpoint.schema.json",
    query: [
      { name: "epoch", required: true, minimum: 1 },
      { name: "seq", required: true, minimum: 0 },
    ],
  },
  {
    id: "importScene",
    method: "POST",
    path: "/boards/{boardId}/import",
    minRole: "owner",
    idempotent: true,
    also: "Board must be empty and every referenced asset ready.",
    request: "scene.schema.json",
  },
  {
    id: "reserveAsset",
    method: "POST",
    path: "/boards/{boardId}/assets",
    minRole: "editor",
    idempotent: true,
    request: "http.schema.json#/$defs/reserveAssetRequest",
    response: "http.schema.json#/$defs/assetReservation",
  },
  {
    id: "putAssetContent",
    method: "PUT",
    path: "/boards/{boardId}/assets/{assetId}/content",
    minRole: "editor",
    idempotent: true,
    also: "Validates room scope, digest, size and media type.",
  },
  {
    id: "getAsset",
    method: "GET",
    path: "/boards/{boardId}/assets/{assetId}",
    minRole: "viewer",
    idempotent: false,
    also: "Rechecks room membership and image export policy for both variants while both serve the stored original.",
    query: [
      { name: "variant", required: false, values: ["preview", "original"], default: "preview" },
    ],
  },
  {
    id: "listInvites",
    method: "GET",
    path: "/boards/{boardId}/invites",
    minRole: "owner",
    idempotent: false,
    also:
      "[draft] Returns non-secret descriptions. Use UNAUTHENTICATED for missing or invalid " +
      "identity, PERMISSION_DENIED for insufficient role, and NOT_FOUND for an undisclosable " +
      "board.",
    response: "http.schema.json#/$defs/listInvitesResponse",
  },
  {
    id: "createInvite",
    method: "POST",
    path: "/boards/{boardId}/invites",
    minRole: "owner",
    idempotent: true,
    also:
      "[draft] Require an expiry in the future. Omitted maxUses means one. Only this authorized " +
      "creation response contains the secret. Under the room lock, persist the invite and " +
      "creation receipt together and increment acl_rev. Recheck authorization before replay. " +
      "Do not store the plaintext secret. Use VALIDATION for malformed input or non-future expiry, " +
      "ID_REUSE for a changed body under the same key, UNAUTHENTICATED for missing or invalid " +
      "identity, PERMISSION_DENIED for insufficient role, and NOT_FOUND for an undisclosable board.",
    request: "http.schema.json#/$defs/createInviteRequest",
    response: "http.schema.json#/$defs/createInviteResponse",
  },
  {
    id: "revokeInvite",
    method: "DELETE",
    path: "/boards/{boardId}/invites/{inviteId}",
    minRole: "owner",
    idempotent: true,
    also:
      "[draft] Lock the room and increment acl_rev on the first revocation. Repeat revocations " +
      "keep the original time. Existing memberships are unaffected. Use UNAUTHENTICATED for " +
      "missing or invalid identity, PERMISSION_DENIED for insufficient role, and NOT_FOUND for " +
      "an absent or undisclosable board or invite.",
    response: "http.schema.json#/$defs/revokeInviteResponse",
  },
  {
    id: "redeemInvite",
    method: "POST",
    path: "/invites/redeem",
    minRole: "authenticated",
    idempotent: true,
    also:
      "[draft] Accept the secret only in the JSON body. Keep it out of logs and errors. Under " +
      "the room lock, check live expiry, revocation and use limit. Atomically consume one use, " +
      "grant membership and increment acl_rev. An authorized receipt replay never consumes " +
      "another use or recreates a removed membership. Use VALIDATION for malformed input, " +
      "UNAUTHENTICATED for missing or invalid identity, NOT_FOUND for an unknown, expired, " +
      "revoked, exhausted or undisclosable invite, CONFLICT for an existing membership on a new " +
      "redemption, and ID_REUSE for a changed body under the same key.",
    request: "http.schema.json#/$defs/redeemInviteRequest",
    response: "http.schema.json#/$defs/redeemInviteResponse",
  },
  {
    id: "listMembers",
    method: "GET",
    path: "/boards/{boardId}/members",
    minRole: "viewer",
    idempotent: false,
    also:
      "[draft] Returns member descriptions. Use UNAUTHENTICATED for missing or invalid identity, " +
      "PERMISSION_DENIED for insufficient role, and NOT_FOUND for an undisclosable board.",
    response: "http.schema.json#/$defs/listMembersResponse",
  },
  {
    id: "setMemberRole",
    method: "PATCH",
    path: "/boards/{boardId}/members/{memberId}",
    minRole: "owner",
    idempotent: true,
    also:
      "[draft] Check the last-owner invariant under the room lock and increment acl_rev on a " +
      "role change. Use RULE_VIOLATION if no owner would remain, VALIDATION for malformed input, " +
      "ID_REUSE for a changed body under the same key, UNAUTHENTICATED for missing or invalid " +
      "identity, PERMISSION_DENIED for insufficient role, and NOT_FOUND for an absent or " +
      "undisclosable board or member.",
    request: "http.schema.json#/$defs/setMemberRoleRequest",
    response: "http.schema.json#/$defs/setMemberRoleResponse",
  },
  {
    id: "removeMember",
    method: "DELETE",
    path: "/boards/{boardId}/members/{memberId}",
    minRole: "owner",
    idempotent: true,
    also:
      "[draft] Check the last-owner invariant under the room lock. On removal increment acl_rev " +
      "and disconnect the member. Use RULE_VIOLATION if no owner would remain, UNAUTHENTICATED " +
      "for missing or invalid identity, PERMISSION_DENIED for insufficient role, and NOT_FOUND " +
      "for an absent or undisclosable board or member.",
    response: "http.schema.json#/$defs/removeMemberResponse",
  },
  {
    id: "listThreads",
    method: "GET",
    path: "/boards/{boardId}/threads",
    minRole: "viewer",
    idempotent: false,
    response: "http.schema.json#/$defs/listThreadsResponse",
  },
  {
    id: "createThread",
    method: "POST",
    path: "/boards/{boardId}/threads",
    minRole: "commenter",
    idempotent: true,
    request: "http.schema.json#/$defs/createThreadRequest",
    response: "http.schema.json#/$defs/threadResponse",
  },
  {
    id: "setThreadState",
    method: "PATCH",
    path: "/boards/{boardId}/threads/{threadId}",
    minRole: "commenter",
    idempotent: true,
    also: "A commenter may resolve or reopen only threads they started.",
    request: "http.schema.json#/$defs/setThreadStateRequest",
    response: "http.schema.json#/$defs/threadResponse",
  },
  {
    id: "createComment",
    method: "POST",
    path: "/boards/{boardId}/threads/{threadId}/comments",
    minRole: "commenter",
    idempotent: true,
    request: "http.schema.json#/$defs/commentWriteRequest",
    response: "http.schema.json#/$defs/commentResponse",
  },
  {
    id: "editComment",
    method: "PATCH",
    path: "/boards/{boardId}/threads/{threadId}/comments/{commentId}",
    minRole: "commenter",
    idempotent: true,
    also: "Author only.",
    request: "http.schema.json#/$defs/commentWriteRequest",
    response: "http.schema.json#/$defs/commentResponse",
  },
  {
    id: "deleteComment",
    method: "DELETE",
    path: "/boards/{boardId}/threads/{threadId}/comments/{commentId}",
    minRole: "commenter",
    idempotent: true,
    also: "Author only.",
    response: "http.schema.json#/$defs/deleteCommentResponse",
  },
  {
    id: "listVersions",
    method: "GET",
    path: "/boards/{boardId}/versions",
    minRole: "viewer",
    idempotent: false,
    response: "http.schema.json#/$defs/listVersionsResponse",
  },
  {
    id: "createVersion",
    method: "POST",
    path: "/boards/{boardId}/versions",
    minRole: "editor",
    idempotent: true,
    request: "http.schema.json#/$defs/createVersionRequest",
    requestOptional: true,
    response: "http.schema.json#/$defs/createVersionResponse",
  },
  {
    id: "previewRestore",
    method: "GET",
    path: "/boards/{boardId}/versions/{versionId}/preview",
    minRole: "owner",
    idempotent: false,
    response: "http.schema.json#/$defs/previewRestoreResponse",
  },
  {
    id: "restoreVersion",
    method: "POST",
    path: "/boards/{boardId}/versions/{versionId}/restore",
    minRole: "owner",
    idempotent: true,
    also: "Body carries the preview's expectedEpoch and expectedSeq. A stale baseline returns 409.",
    request: "http.schema.json#/$defs/restoreRequest",
    response: "http.schema.json#/$defs/restoreVersionResponse",
  },
  {
    id: "listActivity",
    method: "GET",
    path: "/boards/{boardId}/activity",
    minRole: "viewer",
    idempotent: false,
    also: "Query `after` is an opaque cursor. Empty string on the first request. Query `objectId` limits entries to that object.",
    query: [
      { name: "after", required: false, text: true, default: "" },
      { name: "objectId", required: false, text: true },
    ],
    response: "http.schema.json#/$defs/listActivityResponse",
  },
] as const satisfies readonly Operation[];

export type OperationId = (typeof OPERATIONS)[number]["id"];

/** HTTP status for each problem code. [arch p17] */
export const PROBLEM_STATUS = {
  VALIDATION: 400,
  RULE_VIOLATION: 422,
  UNAUTHENTICATED: 401,
  PERMISSION_DENIED: 403,
  NOT_FOUND: 404,
  DELETED: 404,
  CONFLICT: 409,
  ID_REUSE: 409,
  STALE_EPOCH: 409,
  INCOMPATIBLE_VERSION: 409,
  TOO_LARGE: 413,
  QUOTA: 413,
  RATE_LIMITED: 429,
  UNAVAILABLE: 503,
} as const;

/** [draft, storage.sql] Invitations cannot grant ownership. */
export type InviteRole = Exclude<Role, "owner">;

/** [draft] Public invite metadata. Timestamps are integer epoch milliseconds. */
export interface InviteDescription {
  readonly inviteId: Id;
  readonly role: InviteRole;
  readonly expiresAt: number;
  readonly maxUses: number;
  readonly useCount: number;
  readonly revokedAt: number | null;
}

/** [draft] Within a board, memberId is the member's actor ID. */
export interface MemberDescription {
  readonly memberId: Id;
  readonly role: Role;
}

/** TypeScript form of the bodies in `schemas/http.schema.json`. [arch p17, product p24; field names are draft] */
/** [draft] World point or stable target in this room's current scene. */
export type ThreadAnchor =
  | { readonly kind: "point"; readonly at: Point }
  | { readonly kind: "node"; readonly nodeId: Id }
  | { readonly kind: "part"; readonly nodeId: Id; readonly partId: Id };

/** [draft] Visible comment. Timestamps are epoch milliseconds. */
export interface CommentDescription {
  readonly id: Id;
  readonly authorId: Id;
  readonly body: string;
  readonly createdAt: number;
  readonly editedAt: number | null;
}

/** [draft] Discussion is independent of canvas versions. */
export interface ThreadDescription {
  readonly id: Id;
  readonly anchor: ThreadAnchor;
  readonly lastWorld: Point;
  readonly targetMissing: boolean;
  readonly createdBy: Id;
  readonly createdAt: number;
  readonly resolvedAt: number | null;
  readonly comments: readonly CommentDescription[];
}

/** [draft] Named checkpoint metadata. createdAt is epoch milliseconds. */
export interface VersionSummary {
  readonly versionId: Id;
  readonly boardId: Id;
  readonly name: string;
  readonly checkpointId: Id;
  readonly epoch: number;
  readonly seq: number;
  readonly createdBy: Id;
  readonly createdAt: number;
  readonly restoredFrom: Id | null;
  readonly assetIds: readonly Id[];
}

/** [draft] Durable activity metadata. at is epoch milliseconds. */
export interface ActivityEntry {
  readonly id: Id;
  readonly actor: Actor;
  readonly at: number;
  readonly kind: "commit" | "restore" | "version";
  readonly affected: readonly Id[];
  readonly outcome: "applied" | "partial" | "noop";
  /** The optional history description submitted with a commit. */
  readonly description?: string;
}

/** Maximum retained undo/redo entries per actor stack. Shared by the server and client copy. [R-25] */
export const HISTORY_STACK_LIMIT = 100;

export type HistoryHead =
  | { readonly kind: "target"; readonly txnId: string }
  | {
      readonly kind: "unavailable";
      readonly reason: "empty" | "expired" | "new-epoch";
    };

export interface HttpBodies {
  readonly myHistoryResponse: {
    readonly boardId: Id;
    readonly actorId: Id;
    readonly epoch: number;
    readonly asOfSeq: number;
    readonly revision: number;
    readonly undo: HistoryHead;
    readonly redo: HistoryHead;
  };
  readonly health: { readonly status: "ok" | "degraded" };
  readonly demoSessionRequest: { readonly identity: string };
  readonly demoSession: {
    readonly token: string;
    readonly actor: Actor;
    readonly expiresAt: number;
  };
  readonly createBoardRequest: { readonly title: string };
  readonly exportPolicy: ExportPolicy;
  readonly board: {
    readonly boardId: Id;
    readonly title: string;
    readonly epoch: number;
    readonly head: number;
    readonly role: Role;
    readonly capabilities: readonly Capability[];
    readonly exportPolicy: ExportPolicy;
    readonly assets: readonly SceneAsset[];
  };
  readonly renameBoardRequest: {
    readonly title: string;
    readonly expectedEpoch: number;
    readonly expectedSeq: number;
  };
  readonly sessionTicket: {
    readonly ticket: string;
    readonly expiresAt: number;
    readonly channels: { readonly ws: string };
    readonly epoch: number;
    readonly head: number;
    readonly role: Role;
  };
  readonly reserveAssetRequest: {
    readonly assetId: Id;
    readonly sha256: Sha256;
    readonly mediaType: string;
    readonly bytes: number;
    readonly name?: string;
    readonly preview?: {
      readonly sha256: Sha256;
      readonly mediaType: string;
      readonly bytes: number;
    };
  };
  readonly assetReservation: {
    readonly assetId: Id;
    readonly status: "pending" | "ready";
    readonly contentPath: string;
    readonly previewContentPath?: string;
  };
  /** [draft] Non-secret invitation descriptions for the board. */
  readonly listInvitesResponse: { readonly invites: readonly InviteDescription[] };
  /** [draft] expiresAt is epoch milliseconds. maxUses defaults to one. */
  readonly createInviteRequest: {
    readonly role: InviteRole;
    readonly expiresAt: number;
    readonly maxUses?: number;
  };
  /** [draft] This is the only response body that contains the secret. */
  readonly createInviteResponse: { readonly invite: InviteDescription; readonly secret: string };
  /** [draft] revokedAt is the original revocation time in epoch milliseconds. */
  readonly revokeInviteResponse: { readonly inviteId: Id; readonly revokedAt: number };
  /** [draft] The secret is sent in the JSON body. */
  readonly redeemInviteRequest: { readonly secret: string };
  /** [draft] The role granted to the authenticated redeemer. */
  readonly redeemInviteResponse: { readonly boardId: Id; readonly role: InviteRole };
  /** [draft] The current membership list. */
  readonly listMembersResponse: { readonly members: readonly MemberDescription[] };
  /** [draft] The desired role, subject to the last-owner rule. */
  readonly setMemberRoleRequest: { readonly role: Role };
  /** [draft] The member and resulting role. */
  readonly setMemberRoleResponse: { readonly member: MemberDescription };
  /** [draft] The member ID removed from this board. */
  readonly removeMemberResponse: { readonly memberId: Id };
  /** [draft] All room threads and their visible comments. */
  readonly listThreadsResponse: { readonly threads: readonly ThreadDescription[] };
  /** [draft] Creates a thread and its initial comment together. */
  readonly createThreadRequest: { readonly anchor: ThreadAnchor; readonly body: string };
  /** [draft] The new or updated thread. */
  readonly threadResponse: { readonly thread: ThreadDescription };
  /** [draft] Explicitly resolve or reopen. */
  readonly setThreadStateRequest: { readonly resolved: boolean };
  /** [draft] Plain text for creating or editing a comment. */
  readonly commentWriteRequest: { readonly body: string };
  /** [draft] The new or updated comment. */
  readonly commentResponse: { readonly comment: CommentDescription };
  /** [draft] Stable identity removed from discussion reads. */
  readonly deleteCommentResponse: { readonly commentId: Id };
  /** [draft] Ordered newest first. null marks the final page. */
  readonly listActivityResponse: {
    readonly entries: readonly ActivityEntry[];
    readonly next: string | null;
  };
  readonly listVersionsResponse: { readonly versions: readonly VersionSummary[] };
  /** [draft] A missing or blank name uses the server's default. */
  readonly createVersionRequest: { readonly name?: string };
  readonly createVersionResponse: { readonly version: VersionSummary };
  readonly previewRestoreResponse: {
    readonly version: VersionSummary;
    readonly expectedEpoch: number;
    readonly expectedSeq: number;
    /** Origin-relative path to the selected version's checkpoint. */
    readonly stateUrl: string;
  };
  readonly restoreVersionResponse: {
    readonly versionId: Id;
    readonly epoch: number;
    readonly head: number;
  };
  readonly restoreRequest: { readonly expectedEpoch: number; readonly expectedSeq: number };
}
export const HTTP_BODY_NAMES = [
  "myHistoryResponse",
  "health",
  "demoSessionRequest",
  "demoSession",
  "createBoardRequest",
  "exportPolicy",
  "board",
  "renameBoardRequest",
  "sessionTicket",
  "reserveAssetRequest",
  "assetReservation",
  "listInvitesResponse",
  "createInviteRequest",
  "createInviteResponse",
  "revokeInviteResponse",
  "redeemInviteRequest",
  "redeemInviteResponse",
  "listMembersResponse",
  "setMemberRoleRequest",
  "setMemberRoleResponse",
  "removeMemberResponse",
  "listThreadsResponse",
  "createThreadRequest",
  "threadResponse",
  "setThreadStateRequest",
  "commentWriteRequest",
  "commentResponse",
  "deleteCommentResponse",
  "listActivityResponse",
  "listVersionsResponse",
  "createVersionRequest",
  "createVersionResponse",
  "previewRestoreResponse",
  "restoreRequest",
  "restoreVersionResponse",
] as const satisfies readonly (keyof HttpBodies)[];
