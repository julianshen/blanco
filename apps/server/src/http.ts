import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Actor, Capability, ExportPolicy, HttpBodies, Problem, Role } from "@blanco/model";
import type { Config } from "./config.ts";
import type { Auth } from "./auth.ts";
import { bearerToken, DEMO_IDENTITIES } from "./auth.ts";
import type { BoardRecord, StoragePort } from "./storage.ts";
import type { Validators } from "./validation.ts";
import { problem, statusFor } from "./problems.ts";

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
const S1_CAPABILITIES: readonly Capability[] = [];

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
}

type BodyResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly status: number; readonly problem: Problem };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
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
    capabilities: [...S1_CAPABILITIES],
    exportPolicy: board.exportPolicy,
    assets: [],
  };
}

function wsPath(boardId: string): string {
  return `${API_PREFIX}/boards/${encodeURIComponent(boardId)}/ws`;
}

function readJsonBody(request: IncomingMessage, limit: number, id: string): Promise<BodyResult> {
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
