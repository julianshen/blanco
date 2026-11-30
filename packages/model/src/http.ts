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
import type { Id, SceneAsset, Sha256 } from "./scene";
import type { Actor, Capability, Role } from "./wire";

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
  /** JSON success body, in the same form. Absent when not drafted or not JSON. */
  readonly response?: string;
  /** Integer query parameters. [draft] */
  readonly query?: readonly {
    readonly name: string;
    readonly required: boolean;
    readonly minimum: number;
  }[];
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
    also: "Rechecks the effective role and export policy on every read.",
  },
  {
    id: "listInvites",
    method: "GET",
    path: "/boards/{boardId}/invites",
    minRole: "owner",
    idempotent: false,
  },
  {
    id: "createInvite",
    method: "POST",
    path: "/boards/{boardId}/invites",
    minRole: "owner",
    idempotent: true,
    also: "Only this response contains the secret.",
  },
  {
    id: "revokeInvite",
    method: "DELETE",
    path: "/boards/{boardId}/invites/{inviteId}",
    minRole: "owner",
    idempotent: true,
  },
  {
    id: "redeemInvite",
    method: "POST",
    path: "/invites/redeem",
    minRole: "authenticated",
    idempotent: true,
  },
  {
    id: "listMembers",
    method: "GET",
    path: "/boards/{boardId}/members",
    minRole: "viewer",
    idempotent: false,
  },
  {
    id: "setMemberRole",
    method: "PATCH",
    path: "/boards/{boardId}/members/{memberId}",
    minRole: "owner",
    idempotent: true,
    also: "At least one owner must remain.",
  },
  {
    id: "removeMember",
    method: "DELETE",
    path: "/boards/{boardId}/members/{memberId}",
    minRole: "owner",
    idempotent: true,
    also: "At least one owner must remain.",
  },
  {
    id: "listThreads",
    method: "GET",
    path: "/boards/{boardId}/threads",
    minRole: "viewer",
    idempotent: false,
  },
  {
    id: "createThread",
    method: "POST",
    path: "/boards/{boardId}/threads",
    minRole: "commenter",
    idempotent: true,
  },
  {
    id: "setThreadState",
    method: "PATCH",
    path: "/boards/{boardId}/threads/{threadId}",
    minRole: "commenter",
    idempotent: true,
    also: "A commenter may resolve or reopen only threads they started.",
  },
  {
    id: "createComment",
    method: "POST",
    path: "/boards/{boardId}/threads/{threadId}/comments",
    minRole: "commenter",
    idempotent: true,
  },
  {
    id: "editComment",
    method: "PATCH",
    path: "/boards/{boardId}/threads/{threadId}/comments/{commentId}",
    minRole: "commenter",
    idempotent: true,
    also: "Author only.",
  },
  {
    id: "deleteComment",
    method: "DELETE",
    path: "/boards/{boardId}/threads/{threadId}/comments/{commentId}",
    minRole: "commenter",
    idempotent: true,
    also: "Author only.",
  },
  {
    id: "listVersions",
    method: "GET",
    path: "/boards/{boardId}/versions",
    minRole: "viewer",
    idempotent: false,
  },
  {
    id: "createVersion",
    method: "POST",
    path: "/boards/{boardId}/versions",
    minRole: "editor",
    idempotent: true,
  },
  {
    id: "previewRestore",
    method: "GET",
    path: "/boards/{boardId}/versions/{versionId}/preview",
    minRole: "owner",
    idempotent: false,
  },
  {
    id: "restoreVersion",
    method: "POST",
    path: "/boards/{boardId}/versions/{versionId}/restore",
    minRole: "owner",
    idempotent: true,
    also: "Body carries the preview's expectedEpoch and expectedSeq. A stale baseline returns 409.",
    request: "http.schema.json#/$defs/restoreRequest",
  },
  {
    id: "listActivity",
    method: "GET",
    path: "/boards/{boardId}/activity",
    minRole: "viewer",
    idempotent: false,
    also: "Query `after` is an opaque cursor. Empty string on the first request.",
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

/** TypeScript form of the bodies in `schemas/http.schema.json`. [arch p17, product p24; field names are draft] */
export interface HttpBodies {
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
  };
  readonly assetReservation: {
    readonly assetId: Id;
    readonly status: "pending" | "ready";
    readonly contentPath: string;
  };
  readonly restoreRequest: { readonly expectedEpoch: number; readonly expectedSeq: number };
}
export const HTTP_BODY_NAMES = [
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
  "restoreRequest",
] as const satisfies readonly (keyof HttpBodies)[];
