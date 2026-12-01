import { emptyHistory, historyHead } from "./history-heads.ts";
import { isDeepStrictEqual } from "node:util";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { canonicalDigestSync, LIMITS } from "@blanco/model";
import type { IncomingMessage, ServerResponse } from "node:http";
import type {
  Actor,
  CommentDescription,
  ExportPolicy,
  HttpBodies,
  Problem,
  Role,
  Scene,
} from "@blanco/model";
import type { Config } from "./config.ts";
import type { Auth } from "./auth.ts";
import { bearerToken, DEMO_IDENTITIES } from "./auth.ts";
import type {
  BoardRecord,
  CheckpointInput,
  DiscussionChange,
  IdempotencyInput,
  InviteRecord,
  StoragePort,
  VersionRecord,
} from "./storage.ts";
import { ACTIVITY_PAGE_SIZE } from "./storage.ts";
import type { SubmitService } from "./submit.ts";
import type { AclBus, ResetBus, ResourceBus } from "./events.ts";
import { statePath } from "./recovery.ts";
import { versionSummary } from "./versions.ts";
import type { Validators } from "./validation.ts";
import { SERVER_CAPABILITIES } from "./capabilities.ts";
import { problem, statusFor } from "./problems.ts";
import type { AssetStore } from "./assets.ts";
import { imageSize, isAssetMediaType } from "./assets.ts";

import type { RuleSet } from "@blanco/rules";
import { projectThreadPositions, threadAnchorResolver } from "./thread-anchors.ts";

export const API_PREFIX = "/api/v1";
const TENANT_ID = "demo";
const BOARD_CREATE_ROUTE = "POST /boards";
const DEFAULT_EXPORT_POLICY: ExportPolicy = {
  native: "viewer",
  image: "viewer",
  clipboard: "viewer",
};
const MAX_BODY_BYTES = 1024 * 1024;
const BOARD_WS_PATH = /^\/api\/v1\/boards\/([^/]+)\/ws$/;
const BOARD_PATH = /^\/api\/v1\/boards\/([^/]+)$/;
const SESSIONS_PATH = /^\/api\/v1\/boards\/([^/]+)\/sessions$/;
const STATE_PATH = /^\/api\/v1\/boards\/([^/]+)\/state$/;
const HISTORY_PATH = /^\/api\/v1\/boards\/([^/]+)\/history\/me$/;
const ACTIVITY_PATH = /^\/api\/v1\/boards\/([^/]+)\/activity$/;
const VERSIONS_PATH = /^\/api\/v1\/boards\/([^/]+)\/versions$/;
const VERSION_PREVIEW_PATH = /^\/api\/v1\/boards\/([^/]+)\/versions\/([^/]+)\/preview$/;
const VERSION_RESTORE_PATH = /^\/api\/v1\/boards\/([^/]+)\/versions\/([^/]+)\/restore$/;
const VERSION_CREATE_ROUTE = "POST /boards/{boardId}/versions";
const VERSION_RESTORE_ROUTE = "POST /boards/{boardId}/versions/{versionId}/restore";
const INVITES_PATH = /^\/api\/v1\/boards\/([^/]+)\/invites$/;
const INVITE_PATH = /^\/api\/v1\/boards\/([^/]+)\/invites\/([^/]+)$/;
const REDEEM_PATH = /^\/api\/v1\/invites\/redeem$/;
const MEMBERS_PATH = /^\/api\/v1\/boards\/([^/]+)\/members$/;
const MEMBER_PATH = /^\/api\/v1\/boards\/([^/]+)\/members\/([^/]+)$/;
const DISCUSSION_PATH =
  /^\/api\/v1\/boards\/([^/]+)\/threads(?:\/([^/]+)(?:(\/comments)(?:\/([^/]+))?)?)?$/;
const ASSETS_PATH = /^\/api\/v1\/boards\/([^/]+)\/assets$/;
const ASSET_CONTENT_PATH = /^\/api\/v1\/boards\/([^/]+)\/assets\/([^/]+)\/content$/;
const ASSET_PATH = /^\/api\/v1\/boards\/([^/]+)\/assets\/([^/]+)$/;
const INVITE_CREATE_ROUTE = "POST /boards/{boardId}/invites";
const INVITE_REDEEM_ROUTE = "POST /invites/redeem";
const MEMBER_ROLE_ROUTE = "PATCH /boards/{boardId}/members/{memberId}";
const MEMBER_REMOVE_ROUTE = "DELETE /boards/{boardId}/members/{memberId}";
const CORS_METHODS = "GET, POST, PUT, PATCH, DELETE, OPTIONS";
const CORS_HEADERS = "authorization, content-type, idempotency-key";

export interface Clock {
  now(): number;
}

export interface HttpDeps {
  readonly config: Config;
  readonly storage: StoragePort;
  readonly validators: Validators;
  readonly auth: Auth;
  readonly clock: Clock;
  readonly newId: () => string;
  readonly submit: SubmitService;
  readonly resetBus: ResetBus;
  readonly aclBus: AclBus;
  readonly resourceBus: ResourceBus;
  readonly rules: RuleSet;
  readonly assetStore: AssetStore;
}

type BodyResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly status: number; readonly problem: Problem };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown,
  cacheControl = "no-store",
): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": cacheControl,
  });
  response.end(payload);
}

function sendProblem(response: ServerResponse, body: Problem): void {
  sendJson(response, statusFor(body.code), body);
}

function requestId(newId: () => string): string {
  return newId();
}

function originAllowed(request: IncomingMessage, config: Config): boolean {
  const origin = request.headers.origin;
  if (origin === undefined) return true;
  return config.allowedOrigins.includes(origin);
}

function authenticate(request: IncomingMessage, deps: HttpDeps): Actor | undefined {
  const token = bearerToken(request.headers.authorization);
  if (token === undefined) return undefined;
  return deps.auth.verify(token, deps.clock.now())?.actor;
}

function boardResponse(board: BoardRecord, role: Role): HttpBodies["board"] {
  return {
    boardId: board.id,
    title: board.title,
    epoch: board.epoch,
    head: board.head,
    role,
    capabilities: [...SERVER_CAPABILITIES],
    exportPolicy: board.exportPolicy,
    assets: [],
  };
}

function wsPath(boardId: string): string {
  return `${API_PREFIX}/boards/${encodeURIComponent(boardId)}/ws`;
}

function readJsonBody(
  request: IncomingMessage,
  limit: number,
  id: string,
  allowEmpty = false,
): Promise<BodyResult> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let tooLarge = false;
    request.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > limit) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (tooLarge) {
        resolve({
          ok: false,
          status: statusFor("TOO_LARGE"),
          problem: problem("TOO_LARGE", "Request body is too large", id),
        });
        return;
      }
      if (total === 0) {
        if (allowEmpty) {
          resolve({ ok: true, value: undefined });
          return;
        }
        resolve({
          ok: false,
          status: statusFor("VALIDATION"),
          problem: problem("VALIDATION", "A JSON body is required", id),
        });
        return;
      }
      try {
        resolve({ ok: true, value: JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown });
      } catch {
        resolve({
          ok: false,
          status: statusFor("VALIDATION"),
          problem: problem("VALIDATION", "The body is not valid JSON", id),
        });
      }
    });
    request.on("error", () => {
      resolve({
        ok: false,
        status: statusFor("VALIDATION"),
        problem: problem("VALIDATION", "The request body could not be read", id),
      });
    });
  });
}

type BytesResult =
  | { readonly ok: true; readonly value: Uint8Array }
  | { readonly ok: false; readonly status: number; readonly problem: Problem };

function readRawBody(request: IncomingMessage, limit: number, id: string): Promise<BytesResult> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let tooLarge = false;
    request.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > limit) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (tooLarge) {
        resolve({
          ok: false,
          status: statusFor("TOO_LARGE"),
          problem: problem("TOO_LARGE", "The asset is too large", id),
        });
        return;
      }
      resolve({ ok: true, value: new Uint8Array(Buffer.concat(chunks)) });
    });
    request.on("error", () => {
      resolve({
        ok: false,
        status: statusFor("VALIDATION"),
        problem: problem("VALIDATION", "The asset could not be read", id),
      });
    });
  });
}

function sendBytes(
  response: ServerResponse,
  status: number,
  bytes: Uint8Array,
  mediaType: string,
): void {
  response.writeHead(status, {
    "content-type": mediaType,
    "content-length": String(bytes.byteLength),
    "cache-control": "private, max-age=60",
  });
  response.end(Buffer.from(bytes));
}

function unauthenticated(id: string): Problem {
  return problem("UNAUTHENTICATED", "A bearer token is required", id);
}

function notFound(id: string): Problem {
  return problem("NOT_FOUND", "Board not found", id);
}

async function requireBoard(
  deps: HttpDeps,
  boardId: string,
  actor: Actor,
): Promise<{ readonly board: BoardRecord; readonly role: Role } | undefined> {
  const board = await deps.storage.getBoard(boardId);
  if (!board) return undefined;
  const member = await deps.storage.getMember(boardId, actor.id);
  return member ? { board, role: member.role } : undefined;
}

type OwnerAuthorization = "ok" | "not-found" | "denied";

/** Re-read the caller's membership and role at the authorization boundary. */
async function authorizeOwner(
  deps: HttpDeps,
  boardId: string,
  actor: Actor,
): Promise<OwnerAuthorization> {
  const board = await deps.storage.getBoard(boardId);
  if (!board) return "not-found";
  const member = await deps.storage.getMember(boardId, actor.id);
  if (!member) return "not-found";
  return roleAtLeast(member.role, "owner") ? "ok" : "denied";
}

async function health(deps: HttpDeps, response: ServerResponse): Promise<void> {
  const healthy = await deps.storage.ping();
  sendJson(response, 200, { status: healthy ? "ok" : "degraded" } satisfies HttpBodies["health"]);
}

async function demoSession(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
): Promise<void> {
  if (!deps.config.demoIdentityEnabled) {
    sendProblem(response, problem("NOT_FOUND", "Demo identities are disabled", id));
    return;
  }
  const body = await readJsonBody(request, MAX_BODY_BYTES, id);
  if (!body.ok) {
    sendProblem(response, body.problem);
    return;
  }
  const valid = deps.validators.validate("demoSessionRequest", body.value);
  if (!valid.ok || !record(body.value) || typeof body.value["identity"] !== "string") {
    sendProblem(response, problem("VALIDATION", "The request body is invalid", id));
    return;
  }
  const identityId = body.value["identity"];
  const identity = DEMO_IDENTITIES.find((candidate) => candidate.id === identityId);
  if (!identity) {
    sendProblem(response, problem("NOT_FOUND", "Unknown demo identity", id));
    return;
  }
  const now = deps.clock.now();
  const token = deps.auth.issue(
    { id: identity.id, name: identity.name },
    now,
    deps.config.tokenTtlMs,
  );
  sendJson(response, 200, {
    token,
    actor: { id: identity.id, name: identity.name },
    expiresAt: now + deps.config.tokenTtlMs,
  } satisfies HttpBodies["demoSession"]);
}

async function createBoard(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const keyHeader = request.headers["idempotency-key"];
  if (typeof keyHeader !== "string" || keyHeader.trim().length === 0 || keyHeader.length > 128) {
    sendProblem(response, problem("VALIDATION", "Idempotency-Key is required", id));
    return;
  }
  const key = keyHeader.trim();
  const body = await readJsonBody(request, MAX_BODY_BYTES, id);
  if (!body.ok) {
    sendProblem(response, body.problem);
    return;
  }
  const valid = deps.validators.validate("createBoardRequest", body.value);
  if (!valid.ok || !record(body.value) || typeof body.value["title"] !== "string") {
    sendProblem(response, problem("VALIDATION", "The request body is invalid", id));
    return;
  }
  const title = body.value["title"];
  const digest = createHash("sha256").update(JSON.stringify({ title })).digest();
  const board: BoardRecord = {
    id: deps.newId(),
    tenantId: TENANT_ID,
    title,
    epoch: 1,
    head: 0,
    aclRev: 0,
    rulesVersion: "blanco.core@1",
    engine: "yjs-v1",
    exportPolicy: DEFAULT_EXPORT_POLICY,
  };
  const created = boardResponse(board, "owner");
  const outcome = await deps.storage.createBoard({
    id: board.id,
    tenantId: TENANT_ID,
    title,
    ownerId: actor.id,
    rulesVersion: board.rulesVersion,
    engine: board.engine,
    exportPolicy: board.exportPolicy,
    idempotency: {
      tenantId: TENANT_ID,
      actorId: actor.id,
      route: BOARD_CREATE_ROUTE,
      requestKey: key,
      payloadDigest: digest,
      status: 201,
      response: created,
    },
  });
  if (outcome.kind === "conflict") {
    sendProblem(
      response,
      problem("ID_REUSE", "The idempotency key was used with another body", id),
    );
    return;
  }
  sendJson(response, outcome.status, outcome.response);
}

async function getBoard(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const found = await requireBoard(deps, boardId, actor);
  if (!found) {
    sendProblem(response, notFound(id));
    return;
  }
  sendJson(response, 200, boardResponse(found.board, found.role));
}

async function getMyHistory(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const snapshot = await deps.storage.readHistorySnapshot(boardId, actor.id);
  if (!snapshot) {
    sendProblem(response, notFound(id));
    return;
  }
  if (!roleAtLeast(snapshot.role, "editor")) {
    sendProblem(response, problem("PERMISSION_DENIED", "Role cannot read personal history", id));
    return;
  }
  const { undo, redo, revision } = snapshot.history ?? emptyHistory();
  const newEpoch = snapshot.epoch > 1 && !snapshot.history;
  const body: HttpBodies["myHistoryResponse"] = {
    boardId,
    actorId: actor.id,
    epoch: snapshot.epoch,
    asOfSeq: snapshot.head,
    revision,
    undo: historyHead(undo, newEpoch),
    redo: historyHead(redo, newEpoch),
  };
  sendJson(response, 200, body, "private, no-store");
}

async function createSession(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const found = await requireBoard(deps, boardId, actor);
  if (!found) {
    sendProblem(response, notFound(id));
    return;
  }
  const ticket = randomBytes(32).toString("base64url");
  const expiresAt = deps.clock.now() + deps.config.ticketTtlMs;
  await deps.storage.issueTicket({
    ticketHash: createHash("sha256").update(ticket).digest(),
    boardId,
    actorId: actor.id,
    expiresAt: new Date(expiresAt),
  });
  sendJson(response, 201, {
    ticket,
    expiresAt,
    channels: { ws: wsPath(boardId) },
    epoch: found.board.epoch,
    head: found.board.head,
    role: found.role,
  } satisfies HttpBodies["sessionTicket"]);
}

function roleAtLeast(role: Role, minimum: Role): boolean {
  const rank: Record<Role, number> = { viewer: 0, commenter: 1, editor: 2, owner: 3 };
  return rank[role] >= rank[minimum];
}

function idempotencyKey(request: IncomingMessage): string | undefined {
  const value = request.headers["idempotency-key"];
  if (typeof value !== "string") return undefined;
  const key = value.trim();
  return key.length === 0 || key.length > 128 ? undefined : key;
}

function bodyDigest(value: unknown): Uint8Array {
  return createHash("sha256")
    .update(JSON.stringify(value ?? {}))
    .digest();
}

function sameDigest(left: Uint8Array, right: Uint8Array): boolean {
  return Buffer.from(left).equals(Buffer.from(right));
}

function storedInviteId(value: unknown): string | undefined {
  if (!record(value)) return undefined;
  const id = value["inviteId"];
  return typeof id === "string" ? id : undefined;
}

function inviteDescription(invite: InviteRecord) {
  return {
    inviteId: invite.id,
    role: invite.role,
    expiresAt: invite.expiresAt,
    maxUses: invite.maxUses,
    useCount: invite.useCount,
    revokedAt: invite.revokedAt,
  };
}

function inviteSecret(config: Config, id: string): string {
  return createHmac("sha256", config.inviteSecretKey).update(id).digest("base64url");
}

function inviteSecretHash(secret: string): Uint8Array {
  return createHash("sha256").update(secret).digest();
}

function idempotency(
  actor: Actor,
  route: string,
  key: string,
  digest: Uint8Array,
  status: number,
  response: unknown,
): IdempotencyInput {
  return {
    tenantId: TENANT_ID,
    actorId: actor.id,
    route,
    requestKey: key,
    payloadDigest: digest,
    status,
    response,
  };
}

async function state(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
  url: URL,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const found = await requireBoard(deps, boardId, actor);
  if (!found) {
    sendProblem(response, notFound(id));
    return;
  }
  const epoch = Number(url.searchParams.get("epoch"));
  const seq = Number(url.searchParams.get("seq"));
  if (!Number.isSafeInteger(epoch) || !Number.isSafeInteger(seq) || epoch < 1 || seq < 0) {
    sendProblem(response, problem("VALIDATION", "epoch and seq are required", id));
    return;
  }
  const checkpoint = await deps.storage.getCheckpoint(boardId, epoch, seq);
  if (!checkpoint) {
    sendProblem(response, problem("NOT_FOUND", "No checkpoint at that epoch and seq", id));
    return;
  }
  sendJson(response, 200, checkpoint.document);
}

async function listActivity(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
  url: URL,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  await deps.submit.withRoomLock(boardId, async () => {
    if (!(await requireBoard(deps, boardId, actor))) {
      sendProblem(response, notFound(id));
      return;
    }
    const cursor = url.searchParams.get("after") ?? "";
    const objectId = url.searchParams.get("objectId");
    const after =
      cursor.length <= 26 && /^[A-Za-z0-9_-]*$/.test(cursor)
        ? Buffer.from(cursor, "base64url").toString("utf8")
        : "";
    if (
      (cursor !== "" &&
        (!/^[1-9][0-9]{0,18}$/.test(after) ||
          BigInt(after) > 9_223_372_036_854_775_807n ||
          Buffer.from(after).toString("base64url") !== cursor)) ||
      (objectId !== null &&
        (objectId.length === 0 || objectId.length > 128 || objectId.includes("\0")))
    ) {
      sendProblem(response, problem("VALIDATION", "Invalid activity query", id));
      return;
    }
    const rows = await deps.storage.listActivity(boardId, after || null, objectId);
    const page = rows.slice(0, ACTIVITY_PAGE_SIZE);
    const last = page.at(-1);
    sendJson(response, 200, {
      entries: page.map(({ entry }) => entry),
      next:
        rows.length > page.length && last ? Buffer.from(last.order).toString("base64url") : null,
    } satisfies HttpBodies["listActivityResponse"]);
  });
}

function restoredObjects(before: Scene, after: Scene): readonly string[] {
  const prior = new Map([...before.nodes, ...before.edges].map((item) => [item.id, item]));
  const changed: string[] = [];
  for (const item of [...after.nodes, ...after.edges]) {
    if (!isDeepStrictEqual(prior.get(item.id), item)) changed.push(item.id);
    prior.delete(item.id);
  }
  return [...changed, ...prior.keys()];
}

async function listVersions(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const found = await requireBoard(deps, boardId, actor);
  if (!found) {
    sendProblem(response, notFound(id));
    return;
  }
  const versions = await deps.storage.listVersions(boardId);
  sendJson(response, 200, {
    versions: versions.map(versionSummary),
  } satisfies HttpBodies["listVersionsResponse"]);
}

async function createVersion(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const key = idempotencyKey(request);
  if (!key) {
    sendProblem(response, problem("VALIDATION", "Idempotency-Key is required", id));
    return;
  }
  const found = await requireBoard(deps, boardId, actor);
  if (!found) {
    sendProblem(response, notFound(id));
    return;
  }
  if (!roleAtLeast(found.role, "editor")) {
    sendProblem(response, problem("PERMISSION_DENIED", "Role cannot create versions", id));
    return;
  }
  const body = await readJsonBody(request, MAX_BODY_BYTES, id, true);
  if (!body.ok) {
    sendProblem(response, body.problem);
    return;
  }
  const requestedName =
    body.value !== undefined && record(body.value) && typeof body.value["name"] === "string"
      ? body.value["name"].trim()
      : "";
  const digest = bodyDigest(body.value);
  const result = await deps.submit.withRoomLock(boardId, async () => {
    const board = await deps.storage.getBoard(boardId);
    if (!board) return { kind: "not-found" as const };
    const checkpoint = await deps.submit.ensureCheckpoint(boardId);
    const versions = await deps.storage.listVersions(boardId);
    const version: VersionRecord = {
      id: deps.newId(),
      boardId,
      checkpointId: checkpoint.id,
      name: requestedName || `Version ${String(versions.length + 1)}`,
      assetIds: checkpoint.document.scene.assets.map((asset) => asset.id),
      createdBy: actor.id,
      restoredFrom: null,
      createdAt: deps.clock.now(),
      epoch: checkpoint.epoch,
      seq: checkpoint.seq,
    };
    const payload = {
      version: versionSummary(version),
    } satisfies HttpBodies["createVersionResponse"];
    return await deps.storage.createVersion({
      version,
      activity: { id, actor, at: version.createdAt, kind: "version", affected: [] },
      idempotency: {
        tenantId: TENANT_ID,
        actorId: actor.id,
        route: VERSION_CREATE_ROUTE.replace("{boardId}", boardId),
        requestKey: key,
        payloadDigest: digest,
        status: 201,
        response: payload,
      },
    });
  });
  if (result.kind === "not-found") {
    sendProblem(response, notFound(id));
    return;
  }
  if (result.kind === "replayed") {
    sendJson(response, result.status, result.response);
    return;
  }
  if (result.kind === "conflict") {
    sendProblem(
      response,
      problem("ID_REUSE", "The idempotency key was used with another body", id),
    );
    return;
  }
  deps.resourceBus.publish({ boardId, kind: "activity", id });
  deps.resourceBus.publish({ boardId, kind: "version", id: result.version.id });
  sendJson(response, 201, {
    version: versionSummary(result.version),
  } satisfies HttpBodies["createVersionResponse"]);
}

async function previewVersion(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
  versionId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const found = await requireBoard(deps, boardId, actor);
  if (!found) {
    sendProblem(response, notFound(id));
    return;
  }
  if (!roleAtLeast(found.role, "owner")) {
    sendProblem(response, problem("PERMISSION_DENIED", "Only an owner can preview a restore", id));
    return;
  }
  const version = await deps.storage.getVersion(boardId, versionId);
  if (!version) {
    sendProblem(response, problem("NOT_FOUND", "Version not found", id));
    return;
  }
  const board = await deps.storage.getBoard(boardId);
  if (!board) {
    sendProblem(response, notFound(id));
    return;
  }
  sendJson(response, 200, {
    version: versionSummary(version),
    expectedEpoch: board.epoch,
    expectedSeq: board.head,
    stateUrl: statePath(boardId, version.epoch, version.seq),
  } satisfies HttpBodies["previewRestoreResponse"]);
}

async function restoreVersion(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
  versionId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const key = idempotencyKey(request);
  if (!key) {
    sendProblem(response, problem("VALIDATION", "Idempotency-Key is required", id));
    return;
  }
  const found = await requireBoard(deps, boardId, actor);
  if (!found) {
    sendProblem(response, notFound(id));
    return;
  }
  if (!roleAtLeast(found.role, "owner")) {
    sendProblem(response, problem("PERMISSION_DENIED", "Only an owner can restore", id));
    return;
  }
  const body = await readJsonBody(request, MAX_BODY_BYTES, id);
  if (!body.ok) {
    sendProblem(response, body.problem);
    return;
  }
  const valid = deps.validators.validate("restoreRequest", body.value);
  if (!valid.ok || !record(body.value)) {
    sendProblem(response, problem("VALIDATION", "The request body is invalid", id));
    return;
  }
  const expectedEpoch = body.value["expectedEpoch"];
  const expectedSeq = body.value["expectedSeq"];
  if (typeof expectedEpoch !== "number" || typeof expectedSeq !== "number") {
    sendProblem(response, problem("VALIDATION", "The request body is invalid", id));
    return;
  }
  const digest = bodyDigest(body.value);
  const route = VERSION_RESTORE_ROUTE.replace("{boardId}", boardId).replace(
    "{versionId}",
    versionId,
  );
  const prior = await deps.storage.findIdempotency(TENANT_ID, actor.id, route, key);
  if (prior) {
    if (!Buffer.from(prior.payloadDigest).equals(Buffer.from(digest))) {
      sendProblem(
        response,
        problem("ID_REUSE", "The idempotency key was used with another body", id),
      );
      return;
    }
    sendJson(response, prior.status, prior.response);
    return;
  }
  const result = await deps.submit.withRoomLock(boardId, async () => {
    const existing = await deps.storage.findIdempotency(TENANT_ID, actor.id, route, key);
    if (existing) {
      if (!Buffer.from(existing.payloadDigest).equals(Buffer.from(digest)))
        return { kind: "conflict" as const };
      return {
        kind: "replayed" as const,
        status: existing.status,
        response: existing.response,
      };
    }
    const board = await deps.storage.getBoard(boardId);
    if (!board) return { kind: "not-found" as const };
    const version = await deps.storage.getVersion(boardId, versionId);
    if (!version) return { kind: "not-found" as const };
    if (board.epoch !== expectedEpoch || board.head !== expectedSeq)
      return { kind: "conflict" as const };
    const target = await deps.storage.getCheckpoint(boardId, version.epoch, version.seq);
    if (!target) return { kind: "not-found" as const };
    const preRestore = await deps.submit.ensureCheckpoint(boardId);
    const newEpoch = board.epoch + 1;
    const restoredScene = {
      ...target.document.scene,
      nodes: target.document.scene.nodes.map((node) =>
        node.type === "blanco.workshop.round"
          ? { ...node, props: { ...node.props, closed: true } }
          : node,
      ),
    };
    const document = {
      ...target.document,
      scene: restoredScene,
      epoch: newEpoch,
      seq: 0,
      digest: canonicalDigestSync(restoredScene),
    };
    const checkpoint: CheckpointInput = {
      id: deps.newId(),
      boardId,
      epoch: newEpoch,
      seq: 0,
      digest: document.digest,
      private: true,
      document,
    };
    const payload = {
      versionId: version.id,
      epoch: newEpoch,
      head: 0,
    } satisfies HttpBodies["restoreVersionResponse"];
    const threadPositions = projectThreadPositions(
      await deps.storage.listThreadPositions(boardId),
      restoredScene,
      deps.rules,
    );
    const restored = await deps.storage.restoreVersion({
      boardId,
      expectedEpoch,
      expectedSeq,
      newEpoch,
      checkpoint,
      threadPositions,
      activity: {
        id,
        actor,
        at: deps.clock.now(),
        kind: "restore",
        affected: restoredObjects(preRestore.document.scene, restoredScene),
      },
      preRestoreVersion: {
        id: deps.newId(),
        boardId,
        checkpointId: preRestore.id,
        name: "Before restore",
        assetIds: preRestore.document.scene.assets.map((asset) => asset.id),
        createdBy: actor.id,
        restoredFrom: version.id,
        createdAt: deps.clock.now(),
        epoch: preRestore.epoch,
        seq: preRestore.seq,
      },
      idempotency: {
        tenantId: TENANT_ID,
        actorId: actor.id,
        route,
        requestKey: key,
        payloadDigest: digest,
        status: 200,
        response: payload,
      },
    });
    if (restored.kind === "restored") {
      deps.resourceBus.publish({ boardId, kind: "activity", id });
      deps.resetBus.publish({
        boardId,
        epoch: newEpoch,
        seq: 0,
        stateUrl: statePath(boardId, newEpoch, 0),
      });
      for (const { id } of threadPositions)
        deps.resourceBus.publish({ boardId, kind: "thread", id });
    }
    return restored;
  });
  if (result.kind === "not-found") {
    sendProblem(response, problem("NOT_FOUND", "Version not found", id));
    return;
  }
  if (result.kind === "conflict") {
    sendProblem(response, problem("CONFLICT", "The board changed since the preview", id));
    return;
  }
  if (result.kind === "replayed") {
    sendJson(response, result.status, result.response);
    return;
  }
  sendJson(response, 200, {
    versionId,
    epoch: result.epoch,
    head: result.head,
  } satisfies HttpBodies["restoreVersionResponse"]);
}

async function listInvites(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const found = await requireBoard(deps, boardId, actor);
  if (!found) {
    sendProblem(response, notFound(id));
    return;
  }
  if (!roleAtLeast(found.role, "owner")) {
    sendProblem(response, problem("PERMISSION_DENIED", "Only an owner can list invites", id));
    return;
  }
  const invites = await deps.storage.listInvites(boardId);
  sendJson(response, 200, {
    invites: invites.map(inviteDescription),
  } satisfies HttpBodies["listInvitesResponse"]);
}

async function createInvite(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const key = idempotencyKey(request);
  if (!key) {
    sendProblem(response, problem("VALIDATION", "Idempotency-Key is required", id));
    return;
  }
  const body = await readJsonBody(request, MAX_BODY_BYTES, id);
  if (!body.ok) {
    sendProblem(response, body.problem);
    return;
  }
  const valid = deps.validators.validate("createInviteRequest", body.value);
  if (
    !valid.ok ||
    !record(body.value) ||
    typeof body.value["role"] !== "string" ||
    typeof body.value["expiresAt"] !== "number"
  ) {
    sendProblem(response, problem("VALIDATION", "The request body is invalid", id));
    return;
  }
  const role = body.value["role"] as HttpBodies["createInviteRequest"]["role"];
  const expiresAt = body.value["expiresAt"];
  const maxUses = body.value["maxUses"] ?? 1;
  if (typeof maxUses !== "number" || !Number.isSafeInteger(maxUses) || maxUses < 1) {
    sendProblem(response, problem("VALIDATION", "The request body is invalid", id));
    return;
  }
  const digest = bodyDigest(body.value);
  const route = INVITE_CREATE_ROUTE.replace("{boardId}", boardId);
  const result = await deps.submit.withRoomLock(boardId, async () => {
    const authorization = await authorizeOwner(deps, boardId, actor);
    if (authorization !== "ok") return { kind: "auth" as const, reason: authorization };
    const prior = await deps.storage.findIdempotency(TENANT_ID, actor.id, route, key);
    if (prior) {
      if (!sameDigest(prior.payloadDigest, digest)) return { kind: "reuse" as const };
      const inviteId = storedInviteId(prior.response);
      const invite =
        inviteId === undefined ? undefined : await deps.storage.getInvite(boardId, inviteId);
      return invite ? { kind: "replay" as const, invite } : { kind: "not-found" as const };
    }
    const now = deps.clock.now();
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= now)
      return { kind: "validation" as const, message: "Expiry must be in the future" };
    const inviteId = deps.newId();
    const secret = inviteSecret(deps.config, inviteId);
    const created = await deps.storage.createInvite({
      invite: {
        id: inviteId,
        boardId,
        role,
        secretHash: inviteSecretHash(secret),
        maxUses,
        expiresAt,
        createdBy: actor.id,
        createdAt: now,
      },
      idempotency: idempotency(actor, route, key, digest, 201, { inviteId }),
    });
    if (created.kind === "conflict") return { kind: "reuse" as const };
    return { kind: "created" as const, invite: created.invite, secret };
  });
  if (result.kind === "auth") {
    if (result.reason === "not-found") sendProblem(response, notFound(id));
    else
      sendProblem(response, problem("PERMISSION_DENIED", "Only an owner can create invites", id));
    return;
  }
  if (result.kind === "validation") {
    sendProblem(response, problem("VALIDATION", result.message, id));
    return;
  }
  if (result.kind === "reuse") {
    sendProblem(
      response,
      problem("ID_REUSE", "The idempotency key was used with another body", id),
    );
    return;
  }
  if (result.kind === "not-found") {
    sendProblem(response, problem("NOT_FOUND", "Invite not found", id));
    return;
  }
  const secret = "secret" in result ? result.secret : inviteSecret(deps.config, result.invite.id);
  sendJson(response, 201, {
    invite: inviteDescription(result.invite),
    secret,
  } satisfies HttpBodies["createInviteResponse"]);
}

async function revokeInvite(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
  inviteId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const result = await deps.submit.withRoomLock(boardId, async () => {
    const authorization = await authorizeOwner(deps, boardId, actor);
    if (authorization !== "ok") return { kind: "auth" as const, reason: authorization };
    return await deps.storage.revokeInvite(boardId, inviteId, deps.clock.now());
  });
  if (result.kind === "auth") {
    if (result.reason === "not-found") sendProblem(response, notFound(id));
    else
      sendProblem(response, problem("PERMISSION_DENIED", "Only an owner can revoke invites", id));
    return;
  }
  if (result.kind === "not-found") {
    sendProblem(response, problem("NOT_FOUND", "Invite not found", id));
    return;
  }
  sendJson(response, 200, {
    inviteId,
    revokedAt: result.revokedAt,
  } satisfies HttpBodies["revokeInviteResponse"]);
}

async function redeemInvite(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const key = idempotencyKey(request);
  if (!key) {
    sendProblem(response, problem("VALIDATION", "Idempotency-Key is required", id));
    return;
  }
  const body = await readJsonBody(request, MAX_BODY_BYTES, id);
  if (!body.ok) {
    sendProblem(response, body.problem);
    return;
  }
  const valid = deps.validators.validate("redeemInviteRequest", body.value);
  if (!valid.ok || !record(body.value) || typeof body.value["secret"] !== "string") {
    sendProblem(response, problem("VALIDATION", "The request body is invalid", id));
    return;
  }
  const digest = bodyDigest(body.value);
  const route = INVITE_REDEEM_ROUTE;
  const prior = await deps.storage.findIdempotency(TENANT_ID, actor.id, route, key);
  if (prior) {
    if (!sameDigest(prior.payloadDigest, digest)) {
      sendProblem(
        response,
        problem("ID_REUSE", "The idempotency key was used with another body", id),
      );
      return;
    }
    sendJson(response, 200, prior.response);
    return;
  }
  const secretHash = inviteSecretHash(body.value["secret"]);
  const preliminary = await deps.storage.findInviteBySecretHash(secretHash);
  if (!preliminary) {
    sendProblem(response, problem("NOT_FOUND", "Invite not found", id));
    return;
  }
  const boardId = preliminary.boardId;
  const result = await deps.submit.withRoomLock(boardId, async () => {
    const inLock = await deps.storage.findIdempotency(TENANT_ID, actor.id, route, key);
    if (inLock) {
      if (!sameDigest(inLock.payloadDigest, digest)) return { kind: "reuse" as const };
      return { kind: "replayed" as const, response: inLock.response };
    }
    return await deps.storage.redeemInvite({
      boardId,
      secretHash,
      actorId: actor.id,
      now: deps.clock.now(),
      idempotency: idempotency(actor, route, key, digest, 200, {
        boardId,
        role: preliminary.role,
      }),
    });
  });
  if (result.kind === "reuse" || result.kind === "id-reuse") {
    sendProblem(
      response,
      problem("ID_REUSE", "The idempotency key was used with another body", id),
    );
    return;
  }
  if (result.kind === "invalid") {
    sendProblem(response, problem("NOT_FOUND", "Invite not found", id));
    return;
  }
  if (result.kind === "existing-member") {
    sendProblem(response, problem("CONFLICT", "Already a member of this board", id));
    return;
  }
  if (result.kind === "replayed") {
    sendJson(response, 200, result.response);
    return;
  }
  sendJson(response, 200, {
    boardId: result.boardId,
    role: result.role,
  } satisfies HttpBodies["redeemInviteResponse"]);
}

async function listMembers(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const found = await requireBoard(deps, boardId, actor);
  if (!found) {
    sendProblem(response, notFound(id));
    return;
  }
  const members = await deps.storage.listMembers(boardId);
  sendJson(response, 200, {
    members: members.map(({ actorId, role }) => ({ memberId: actorId, role })),
  } satisfies HttpBodies["listMembersResponse"]);
}

async function setMemberRole(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
  memberId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const key = idempotencyKey(request);
  const body = await readJsonBody(request, MAX_BODY_BYTES, id);
  if (!body.ok) {
    sendProblem(response, body.problem);
    return;
  }
  const valid = deps.validators.validate("setMemberRoleRequest", body.value);
  if (!valid.ok || !record(body.value) || typeof body.value["role"] !== "string") {
    sendProblem(response, problem("VALIDATION", "The request body is invalid", id));
    return;
  }
  const role = body.value["role"] as Role;
  const digest = bodyDigest(body.value);
  const route = MEMBER_ROLE_ROUTE.replace("{boardId}", boardId).replace("{memberId}", memberId);
  const result = await deps.submit.withRoomLock(boardId, async () => {
    const authorization = await authorizeOwner(deps, boardId, actor);
    if (authorization !== "ok") return { kind: "auth" as const, reason: authorization };
    if (key) {
      const prior = await deps.storage.findIdempotency(TENANT_ID, actor.id, route, key);
      if (prior) {
        if (!sameDigest(prior.payloadDigest, digest)) return { kind: "reuse" as const };
        return { kind: "replayed" as const, response: prior.response };
      }
    }
    const updated = await deps.storage.setMemberRole({
      boardId,
      memberId,
      role,
      ...(key
        ? {
            idempotency: idempotency(actor, route, key, digest, 200, {
              member: { memberId, role },
            }),
          }
        : {}),
    });
    if (updated.kind === "updated" && updated.changed)
      deps.aclBus.publish({ boardId, actorId: memberId, role });
    return updated;
  });
  if (result.kind === "auth") {
    if (result.reason === "not-found") sendProblem(response, notFound(id));
    else sendProblem(response, problem("PERMISSION_DENIED", "Only an owner can change roles", id));
    return;
  }
  if (result.kind === "reuse" || result.kind === "id-reuse") {
    sendProblem(
      response,
      problem("ID_REUSE", "The idempotency key was used with another body", id),
    );
    return;
  }
  if (result.kind === "not-found") {
    sendProblem(response, problem("NOT_FOUND", "Member not found", id));
    return;
  }
  if (result.kind === "last-owner") {
    sendProblem(response, problem("RULE_VIOLATION", "At least one owner is required", id));
    return;
  }
  if (result.kind === "replayed") {
    sendJson(response, 200, result.response);
    return;
  }
  sendJson(response, 200, {
    member: { memberId, role },
  } satisfies HttpBodies["setMemberRoleResponse"]);
}

async function removeMember(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
  memberId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const key = idempotencyKey(request);
  const route = MEMBER_REMOVE_ROUTE.replace("{boardId}", boardId).replace("{memberId}", memberId);
  const digest = bodyDigest(undefined);
  const result = await deps.submit.withRoomLock(boardId, async () => {
    const authorization = await authorizeOwner(deps, boardId, actor);
    if (authorization !== "ok") return { kind: "auth" as const, reason: authorization };
    if (key) {
      const prior = await deps.storage.findIdempotency(TENANT_ID, actor.id, route, key);
      if (prior) {
        if (!sameDigest(prior.payloadDigest, digest)) return { kind: "reuse" as const };
        return { kind: "replayed" as const, response: prior.response };
      }
    }
    const removed = await deps.storage.removeMember({
      boardId,
      memberId,
      ...(key ? { idempotency: idempotency(actor, route, key, digest, 200, { memberId }) } : {}),
    });
    if (removed.kind === "removed") deps.aclBus.publish({ boardId, actorId: memberId, role: null });
    return removed;
  });
  if (result.kind === "auth") {
    if (result.reason === "not-found") sendProblem(response, notFound(id));
    else
      sendProblem(response, problem("PERMISSION_DENIED", "Only an owner can remove members", id));
    return;
  }
  if (result.kind === "reuse" || result.kind === "id-reuse") {
    sendProblem(
      response,
      problem("ID_REUSE", "The idempotency key was used with another body", id),
    );
    return;
  }
  if (result.kind === "not-found") {
    sendProblem(response, problem("NOT_FOUND", "Member not found", id));
    return;
  }
  if (result.kind === "last-owner") {
    sendProblem(response, problem("RULE_VIOLATION", "At least one owner is required", id));
    return;
  }
  if (result.kind === "replayed") {
    sendJson(response, 200, result.response);
    return;
  }
  sendJson(response, 200, { memberId } satisfies HttpBodies["removeMemberResponse"]);
}

type DiscussionRoute =
  | { readonly operation: "listThreads" | "createThread"; readonly boardId: string }
  | {
      readonly operation: "setThreadState" | "createComment";
      readonly boardId: string;
      readonly threadId: string;
    }
  | {
      readonly operation: "editComment" | "deleteComment";
      readonly boardId: string;
      readonly threadId: string;
      readonly commentId: string;
    };

function discussionRoute(path: string, method: string | undefined): DiscussionRoute | undefined {
  const match = DISCUSSION_PATH.exec(path);
  if (!match) return undefined;
  const [, board, thread, replies, comment] = match;
  if (!board) return undefined;
  const boardId = decodeURIComponent(board);
  if (thread === undefined) {
    if (method === "GET") return { operation: "listThreads", boardId };
    if (method === "POST") return { operation: "createThread", boardId };
    return undefined;
  }
  const threadId = decodeURIComponent(thread);
  if (replies === undefined)
    return method === "PATCH" ? { operation: "setThreadState", boardId, threadId } : undefined;
  if (comment === undefined)
    return method === "POST" ? { operation: "createComment", boardId, threadId } : undefined;
  const commentId = decodeURIComponent(comment);
  if (method === "PATCH") return { operation: "editComment", boardId, threadId, commentId };
  if (method === "DELETE") return { operation: "deleteComment", boardId, threadId, commentId };
  return undefined;
}

async function handleDiscussion(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  requestId: string,
  route: DiscussionRoute,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(requestId));
    return;
  }
  const { boardId, operation } = route;
  const minimum = operation === "listThreads" ? "viewer" : "commenter";
  const authorization = async (): Promise<Role | undefined> => {
    const found = await requireBoard(deps, boardId, actor);
    if (!found) sendProblem(response, notFound(requestId));
    else if (!roleAtLeast(found.role, minimum))
      sendProblem(
        response,
        problem("PERMISSION_DENIED", "Role cannot change discussion", requestId),
      );
    else return found.role;
    return undefined;
  };

  if (operation === "listThreads") {
    await deps.submit.withRoomLock(boardId, async () => {
      if (!(await authorization())) return;
      const threads = await deps.storage.listThreads(boardId);
      sendJson(response, 200, { threads } satisfies HttpBodies["listThreadsResponse"]);
    });
    return;
  }

  if (!(await authorization())) return;
  const key = idempotencyKey(request);
  if ((operation === "createThread" || operation === "createComment") && !key) {
    sendProblem(response, problem("VALIDATION", "Idempotency-Key is required", requestId));
    return;
  }
  let input: unknown;
  if (operation !== "deleteComment") {
    const body = await readJsonBody(request, MAX_BODY_BYTES, requestId);
    if (!body.ok) {
      sendProblem(response, body.problem);
      return;
    }
    const schema =
      operation === "createThread"
        ? "createThreadRequest"
        : operation === "setThreadState"
          ? "setThreadStateRequest"
          : "commentWriteRequest";
    if (!deps.validators.validate(schema, body.value).ok) {
      sendProblem(response, problem("VALIDATION", "The discussion body is invalid", requestId));
      return;
    }
    input = body.value;
  }
  const threadId = "threadId" in route ? route.threadId : null;
  const commentId = "commentId" in route ? route.commentId : null;
  const routeKey = JSON.stringify([operation, boardId, threadId, commentId]);
  const digest = bodyDigest(input);

  await deps.submit.withRoomLock(boardId, async () => {
    const role = await authorization();
    if (!role) return;
    const thread =
      threadId === null ? undefined : (await deps.storage.listThreads(boardId, threadId))[0];
    if (threadId !== null && !thread) {
      sendProblem(response, problem("NOT_FOUND", "Thread not found", requestId));
      return;
    }
    if (
      thread &&
      operation === "setThreadState" &&
      role === "commenter" &&
      thread.createdBy !== actor.id
    ) {
      sendProblem(
        response,
        problem("PERMISSION_DENIED", "Only the starter can change this thread", requestId),
      );
      return;
    }
    if (key) {
      const prior = await deps.storage.findIdempotency(TENANT_ID, actor.id, routeKey, key);
      if (prior) {
        if (sameDigest(prior.payloadDigest, digest))
          sendJson(response, prior.status, prior.response);
        else
          sendProblem(
            response,
            problem("ID_REUSE", "The idempotency key was used with another body", requestId),
          );
        return;
      }
    }

    const persist = async (
      change: DiscussionChange,
      status: number,
      payload: unknown,
      notices: readonly { readonly kind: "thread" | "comment"; readonly id: string }[],
    ): Promise<void> => {
      await deps.storage.writeDiscussion(
        boardId,
        change,
        key ? idempotency(actor, routeKey, key, digest, status, payload) : undefined,
      );
      for (const notice of notices) deps.resourceBus.publish({ boardId, ...notice });
      sendJson(response, status, payload);
    };
    const now = deps.clock.now();
    const newComment = (body: string): CommentDescription => ({
      id: deps.newId(),
      authorId: actor.id,
      body,
      createdAt: now,
      editedAt: null,
    });

    if (operation === "createThread") {
      const { anchor, body } = input as HttpBodies["createThreadRequest"];
      const lastWorld =
        anchor.kind === "point"
          ? anchor.at
          : threadAnchorResolver(await deps.submit.currentScene(boardId), deps.rules)(anchor);
      if (!lastWorld) {
        sendProblem(response, problem("NOT_FOUND", "Thread target not found", requestId));
        return;
      }
      if (!Number.isFinite(lastWorld.x) || !Number.isFinite(lastWorld.y)) {
        sendProblem(response, problem("VALIDATION", "The anchor must be finite", requestId));
        return;
      }
      const next = {
        id: deps.newId(),
        anchor,
        lastWorld,
        targetMissing: false,
        createdBy: actor.id,
        createdAt: now,
        resolvedAt: null,
      };
      const first = newComment(body);
      await persist(
        { kind: "thread.create", thread: next, first },
        201,
        { thread: { ...next, comments: [first] } } satisfies HttpBodies["threadResponse"],
        [
          { kind: "thread", id: next.id },
          { kind: "comment", id: first.id },
        ],
      );
      return;
    }

    if (!thread) return;
    if (operation === "setThreadState") {
      const { resolved } = input as HttpBodies["setThreadStateRequest"];
      const resolvedAt = resolved ? (thread.resolvedAt ?? now) : null;
      await persist(
        { kind: "thread.state", threadId: thread.id, resolvedAt },
        200,
        { thread: { ...thread, resolvedAt } } satisfies HttpBodies["threadResponse"],
        resolvedAt === thread.resolvedAt ? [] : [{ kind: "thread", id: thread.id }],
      );
      return;
    }
    if (operation === "createComment") {
      const comment = newComment((input as HttpBodies["commentWriteRequest"]).body);
      await persist(
        { kind: "comment.create", threadId: thread.id, comment },
        201,
        { comment } satisfies HttpBodies["commentResponse"],
        [{ kind: "comment", id: comment.id }],
      );
      return;
    }

    const comment = thread.comments.find(({ id }) => id === commentId);
    if (!comment) {
      sendProblem(response, problem("NOT_FOUND", "Comment not found", requestId));
      return;
    }
    if (comment.authorId !== actor.id) {
      sendProblem(
        response,
        problem("PERMISSION_DENIED", "Only the author can change this comment", requestId),
      );
      return;
    }
    const notices = [{ kind: "comment", id: comment.id }] as const;
    if (operation === "deleteComment") {
      await persist(
        {
          kind: "comment.delete",
          threadId: thread.id,
          commentId: comment.id,
          authorId: actor.id,
          now,
        },
        200,
        { commentId: comment.id } satisfies HttpBodies["deleteCommentResponse"],
        notices,
      );
    } else {
      const updated = {
        ...comment,
        body: (input as HttpBodies["commentWriteRequest"]).body,
        editedAt: now,
      };
      await persist(
        { kind: "comment.edit", threadId: thread.id, comment: updated },
        200,
        { comment: updated } satisfies HttpBodies["commentResponse"],
        notices,
      );
    }
  });
}

function assetContentPath(boardId: string, assetId: string): string {
  return `${API_PREFIX}/boards/${encodeURIComponent(boardId)}/assets/${encodeURIComponent(assetId)}/content`;
}

async function reserveAsset(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const found = await requireBoard(deps, boardId, actor);
  if (!found) {
    sendProblem(response, notFound(id));
    return;
  }
  if (!roleAtLeast(found.role, "editor")) {
    sendProblem(response, problem("PERMISSION_DENIED", "Role cannot upload assets", id));
    return;
  }
  const key = idempotencyKey(request);
  if (!key) {
    sendProblem(response, problem("VALIDATION", "Idempotency-Key is required", id));
    return;
  }
  const body = await readJsonBody(request, MAX_BODY_BYTES, id);
  if (!body.ok) {
    sendProblem(response, body.problem);
    return;
  }
  if (!deps.validators.validate("reserveAssetRequest", body.value).ok) {
    sendProblem(response, problem("VALIDATION", "The asset reservation is invalid", id));
    return;
  }
  const input = body.value as HttpBodies["reserveAssetRequest"];
  if (!isAssetMediaType(input.mediaType)) {
    sendProblem(
      response,
      problem("VALIDATION", "The media type is not supported", id, [input.assetId]),
    );
    return;
  }
  if (input.bytes > LIMITS.assetBytes) {
    sendProblem(response, problem("TOO_LARGE", "The asset is too large", id, [input.assetId]));
    return;
  }
  const result = await deps.storage.reserveAsset({
    boardId,
    actorId: actor.id,
    assetId: input.assetId,
    sha256: input.sha256,
    mediaType: input.mediaType,
    size: input.bytes,
    name: input.name ?? input.assetId,
    contentPath: assetContentPath(boardId, input.assetId),
    preview: input.preview,
    idempotency: idempotency(
      actor,
      `POST /boards/${boardId}/assets`,
      key,
      bodyDigest(body.value),
      201,
      undefined,
    ),
  });
  if (result.kind === "asset-conflict") {
    sendProblem(
      response,
      problem("CONFLICT", "The asset id was used with different upload metadata", id, [
        input.assetId,
      ]),
    );
    return;
  }
  if (result.kind === "preview-media-type") {
    sendProblem(
      response,
      problem("VALIDATION", "The preview media type is not supported", id, [input.assetId]),
    );
    return;
  }
  if (result.kind === "preview-too-large") {
    sendProblem(response, problem("TOO_LARGE", "The preview is too large", id, [input.assetId]));
    return;
  }
  if (result.kind === "id-reuse") {
    sendProblem(
      response,
      problem("ID_REUSE", "The idempotency key was used with another body", id),
    );
    return;
  }
  sendJson(response, result.status, result.response);
}

function assetVariant(
  variants: readonly string[],
  fallback: "original" | "preview",
): "original" | "preview" | undefined {
  const variant = variants[0] ?? fallback;
  return variants.length <= 1 && (variant === "preview" || variant === "original")
    ? variant
    : undefined;
}

async function putAssetContent(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
  assetId: string,
  variants: readonly string[],
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const found = await requireBoard(deps, boardId, actor);
  if (!found) {
    sendProblem(response, notFound(id));
    return;
  }
  if (!roleAtLeast(found.role, "editor")) {
    sendProblem(response, problem("PERMISSION_DENIED", "Role cannot upload assets", id));
    return;
  }
  const variant = assetVariant(variants, "original");
  if (!variant) {
    sendProblem(response, problem("VALIDATION", "Use asset variant preview or original", id));
    return;
  }
  const asset = await deps.storage.getAsset(boardId, assetId);
  if (!asset) {
    sendProblem(response, problem("NOT_FOUND", "Asset not found", id, [assetId]));
    return;
  }
  const content = variant === "preview" ? asset.preview : asset;
  if (!content) {
    sendProblem(response, problem("NOT_FOUND", "Asset preview was not reserved", id, [assetId]));
    return;
  }
  const body = await readRawBody(request, LIMITS.assetBytes, id);
  if (!body.ok) {
    sendProblem(response, body.problem);
    return;
  }
  const digest = createHash("sha256").update(body.value).digest("hex");
  const matches = digest === content.sha256 && body.value.byteLength === content.size;
  const stored =
    variant === "preview" ? asset.preview?.stored : asset.width > 0 && asset.height > 0;
  if (stored) {
    if (matches) {
      response.writeHead(204);
      response.end();
    } else {
      sendProblem(
        response,
        problem("CONFLICT", "The stored asset has different bytes", id, [assetId]),
      );
    }
    return;
  }
  if (!matches) {
    sendProblem(
      response,
      problem("VALIDATION", "The bytes do not match the reservation", id, [assetId]),
    );
    return;
  }
  const size = imageSize(content.mediaType, body.value);
  if (!size) {
    sendProblem(
      response,
      problem("VALIDATION", "The image dimensions are unreadable", id, [assetId]),
    );
    return;
  }
  try {
    await deps.assetStore.put(content.objectKey, body.value);
  } catch {
    sendProblem(
      response,
      problem("UNAVAILABLE", "The object store is unavailable", id, undefined, true),
    );
    return;
  }
  const saved =
    variant === "preview"
      ? await deps.storage.markAssetPreviewStored(boardId, assetId)
      : await deps.storage.markAssetOriginalStored(boardId, assetId, size.width, size.height);
  if (!saved) {
    sendProblem(response, problem("NOT_FOUND", "Asset not found", id, [assetId]));
    return;
  }
  response.writeHead(204);
  response.end();
}

function allowsStoredOriginalRead(role: Role, policy: ExportPolicy): boolean {
  return policy.native !== "none" && roleAtLeast(role, policy.native);
}

async function getAsset(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
  id: string,
  boardId: string,
  assetId: string,
  variants: readonly string[],
): Promise<void> {
  const actor = authenticate(request, deps);
  if (!actor) {
    sendProblem(response, unauthenticated(id));
    return;
  }
  const found = await requireBoard(deps, boardId, actor);
  if (!found) {
    sendProblem(response, notFound(id));
    return;
  }
  const variant = assetVariant(variants, "preview");
  if (!variant) {
    sendProblem(response, problem("VALIDATION", "Use asset variant preview or original", id));
    return;
  }
  const asset = await deps.storage.getAsset(boardId, assetId);
  const preview = variant === "preview" && asset?.preview?.stored ? asset.preview : undefined;
  if (!preview && !allowsStoredOriginalRead(found.role, found.board.exportPolicy)) {
    sendProblem(response, problem("PERMISSION_DENIED", "Export policy denies this image", id));
    return;
  }
  if (!asset) {
    sendProblem(response, problem("NOT_FOUND", "Asset not found", id, [assetId]));
    return;
  }
  if (!preview && (asset.width <= 0 || asset.height <= 0)) {
    sendProblem(response, problem("CONFLICT", "The asset is not ready", id, [assetId]));
    return;
  }
  const content = preview ?? asset;
  const bytes = await deps.assetStore.read(content.objectKey);
  if (!bytes) {
    sendProblem(
      response,
      problem("UNAVAILABLE", "The object store is unavailable", id, undefined, true),
    );
    return;
  }
  sendBytes(response, 200, bytes, content.mediaType);
}

async function handle(
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const id = requestId(deps.newId);
  if (!originAllowed(request, deps.config)) {
    sendProblem(response, problem("PERMISSION_DENIED", "Origin is not allowed", id));
    return;
  }
  const url = new URL(request.url ?? "/", "http://localhost");
  const method = request.method ?? "GET";
  const path = url.pathname;

  if (path === `${API_PREFIX}/health` && method === "GET") {
    await health(deps, response);
    return;
  }
  if (path === `${API_PREFIX}/demo/sessions` && method === "POST") {
    await demoSession(deps, request, response, id);
    return;
  }
  if (path === `${API_PREFIX}/boards` && method === "POST") {
    await createBoard(deps, request, response, id);
    return;
  }
  const sessions = SESSIONS_PATH.exec(path);
  if (sessions && method === "POST") {
    await createSession(deps, request, response, id, decodeURIComponent(sessions[1] ?? ""));
    return;
  }
  const historyRoute = HISTORY_PATH.exec(path);
  if (historyRoute && method === "GET") {
    await getMyHistory(deps, request, response, id, decodeURIComponent(historyRoute[1] ?? ""));
    return;
  }
  const stateRoute = STATE_PATH.exec(path);
  if (stateRoute && method === "GET") {
    await state(deps, request, response, id, decodeURIComponent(stateRoute[1] ?? ""), url);
    return;
  }
  const activityRoute = ACTIVITY_PATH.exec(path);
  if (activityRoute && method === "GET") {
    await listActivity(
      deps,
      request,
      response,
      id,
      decodeURIComponent(activityRoute[1] ?? ""),
      url,
    );
    return;
  }
  const versionsRoute = VERSIONS_PATH.exec(path);
  if (versionsRoute) {
    const boardId = decodeURIComponent(versionsRoute[1] ?? "");
    if (method === "GET") {
      await listVersions(deps, request, response, id, boardId);
      return;
    }
    if (method === "POST") {
      await createVersion(deps, request, response, id, boardId);
      return;
    }
  }
  const previewRoute = VERSION_PREVIEW_PATH.exec(path);
  if (previewRoute && method === "GET") {
    await previewVersion(
      deps,
      request,
      response,
      id,
      decodeURIComponent(previewRoute[1] ?? ""),
      decodeURIComponent(previewRoute[2] ?? ""),
    );
    return;
  }
  const restoreRoute = VERSION_RESTORE_PATH.exec(path);
  if (restoreRoute && method === "POST") {
    await restoreVersion(
      deps,
      request,
      response,
      id,
      decodeURIComponent(restoreRoute[1] ?? ""),
      decodeURIComponent(restoreRoute[2] ?? ""),
    );
    return;
  }
  const redeemRoute = REDEEM_PATH.exec(path);
  if (redeemRoute && method === "POST") {
    await redeemInvite(deps, request, response, id);
    return;
  }
  const invitesRoute = INVITES_PATH.exec(path);
  if (invitesRoute) {
    const boardId = decodeURIComponent(invitesRoute[1] ?? "");
    if (method === "GET") {
      await listInvites(deps, request, response, id, boardId);
      return;
    }
    if (method === "POST") {
      await createInvite(deps, request, response, id, boardId);
      return;
    }
  }
  const inviteRoute = INVITE_PATH.exec(path);
  if (inviteRoute && method === "DELETE") {
    await revokeInvite(
      deps,
      request,
      response,
      id,
      decodeURIComponent(inviteRoute[1] ?? ""),
      decodeURIComponent(inviteRoute[2] ?? ""),
    );
    return;
  }
  const membersRoute = MEMBERS_PATH.exec(path);
  if (membersRoute && method === "GET") {
    await listMembers(deps, request, response, id, decodeURIComponent(membersRoute[1] ?? ""));
    return;
  }
  const memberRoute = MEMBER_PATH.exec(path);
  if (memberRoute) {
    const boardId = decodeURIComponent(memberRoute[1] ?? "");
    const memberId = decodeURIComponent(memberRoute[2] ?? "");
    if (method === "PATCH") {
      await setMemberRole(deps, request, response, id, boardId, memberId);
      return;
    }
    if (method === "DELETE") {
      await removeMember(deps, request, response, id, boardId, memberId);
      return;
    }
  }
  const discussion = discussionRoute(path, method);
  if (discussion) {
    await handleDiscussion(deps, request, response, id, discussion);
    return;
  }
  const assetsRoute = ASSETS_PATH.exec(path);
  if (assetsRoute && method === "POST") {
    await reserveAsset(deps, request, response, id, decodeURIComponent(assetsRoute[1] ?? ""));
    return;
  }
  const contentRoute = ASSET_CONTENT_PATH.exec(path);
  if (contentRoute && method === "PUT") {
    await putAssetContent(
      deps,
      request,
      response,
      id,
      decodeURIComponent(contentRoute[1] ?? ""),
      decodeURIComponent(contentRoute[2] ?? ""),
      url.searchParams.getAll("variant"),
    );
    return;
  }
  const assetRoute = ASSET_PATH.exec(path);
  if (assetRoute && method === "GET") {
    await getAsset(
      deps,
      request,
      response,
      id,
      decodeURIComponent(assetRoute[1] ?? ""),
      decodeURIComponent(assetRoute[2] ?? ""),
      url.searchParams.getAll("variant"),
    );
    return;
  }
  const board = BOARD_PATH.exec(path);
  if (board && method === "GET") {
    await getBoard(deps, request, response, id, decodeURIComponent(board[1] ?? ""));
    return;
  }
  sendProblem(response, problem("NOT_FOUND", "No such route", id));
}

export function createHttpHandler(
  deps: HttpDeps,
): (request: IncomingMessage, response: ServerResponse) => void {
  return (request, response) => {
    const id = requestId(deps.newId);
    const origin = request.headers.origin;
    const allowed = origin !== undefined && deps.config.allowedOrigins.includes(origin);
    if (allowed) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Vary", "Origin");
    }
    if (request.method === "OPTIONS" && origin !== undefined) {
      if (!allowed) {
        sendProblem(response, problem("PERMISSION_DENIED", "Origin is not allowed", id));
        return;
      }
      response.writeHead(204, {
        "access-control-allow-origin": origin,
        "access-control-allow-methods": CORS_METHODS,
        "access-control-allow-headers": CORS_HEADERS,
        "access-control-max-age": "600",
        vary: "Origin",
      });
      response.end();
      return;
    }
    void handle(deps, request, response).catch(() => {
      if (!response.headersSent) {
        sendProblem(
          response,
          problem("UNAVAILABLE", "The request could not be completed", requestId(deps.newId)),
        );
      } else {
        response.end();
      }
    });
  };
}

export { BOARD_WS_PATH };
