import { createIndexedDbPendingStore } from "@blanco/local";
import { makeImagePreview } from "./image-preview";
import {
  PROBLEM_CODES,
  type Checkpoint,
  type HttpBodies,
  type Id,
  type JsonValue,
  type ProblemCode,
  type Result,
} from "@blanco/model";
import type { collectRuleSet } from "@blanco/editor";
import {
  createSharedAdapter,
  createWebSocketTransport,
  type AssetTransport,
  type SharedClientSession,
} from "@blanco/shared-client";

type Rules = Extract<ReturnType<typeof collectRuleSet>, { ok: true }>["value"];

export const demoIdentities = {
  ian: "Ian",
  yuki: "Yuki",
  viewer: "Vera",
  commenter: "Cora",
} as const;
export type DemoIdentity = keyof typeof demoIdentities;

export function isDemoIdentity(value: string): value is DemoIdentity {
  return Object.hasOwn(demoIdentities, value);
}

function problem(code: ProblemCode, message: string, retryable = false): Result<never> {
  return { ok: false, problem: { code, message, requestId: "demo-shared", retryable } };
}

/** [draft] Direct board links select an identity. The server decides actual membership. */
export interface SharedRoute {
  readonly origin: string;
  readonly identity: DemoIdentity;
  readonly room: string | null;
}

export function sharedRoute(url: URL): SharedRoute {
  const target = url.searchParams.get("server");
  const server = new URL(target ?? url.origin);
  if (
    (server.protocol !== "http:" && server.protocol !== "https:") ||
    server.pathname !== "/" ||
    server.username ||
    server.password ||
    server.search ||
    server.hash
  ) {
    throw new Error("Server must be an HTTP or HTTPS origin");
  }
  const identity = url.searchParams.get("identity") ?? "ian";
  if (!isDemoIdentity(identity)) {
    throw new Error("Choose Ian, Yuki, viewer, or commenter");
  }
  return {
    origin: server.origin,
    identity,
    room: url.searchParams.get("room"),
  };
}

export function sharedLink(url: URL, identity: DemoIdentity, room?: string): string {
  const next = sharedEntry(url);
  if (room !== undefined) next.searchParams.set("room", room);
  next.searchParams.set("identity", identity);
  return next.href;
}

function sharedEntry(url: URL): URL {
  const next = new URL(url.pathname, url.origin);
  next.searchParams.set("shared", "1");
  const server = url.searchParams.get("server");
  if (server !== null) next.searchParams.set("server", server);
  return next;
}

/** [draft] The fragment keeps the bearer secret out of navigation requests and referrers. */
export function inviteLink(url: URL, secret: string): string {
  const next = sharedEntry(url);
  next.searchParams.set("join", "1");
  next.hash = new URLSearchParams({ invite: secret }).toString();
  return next.href;
}

export function inviteSecret(hash: string): string | null {
  return new URLSearchParams(hash.slice(1)).get("invite");
}

function scopedUrl(origin: string, path: string): URL {
  const url = new URL(path, origin);
  if (url.origin !== origin || url.username || url.password || !url.pathname.startsWith("/api/v1/"))
    throw new Error("Invalid server URL");
  return url;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

interface ApiOptions {
  readonly method?: "PATCH" | "DELETE" | "PUT";
  readonly body?: unknown;
  readonly file?: Blob;
  readonly key?: string;
  readonly signal?: AbortSignal;
}

interface SharedApi {
  signIn(): Promise<Result<HttpBodies["demoSession"]>>;
  authorized<T>(path: string, options?: ApiOptions): Promise<Result<T>>;
  readonly assets: AssetTransport;
}

function discussionCalls(api: SharedApi, boardPath: string) {
  return (operation: string, input: JsonValue): Promise<Result<JsonValue>> => {
    const threads = `${boardPath}/threads`;
    const data = record(input);
    const key = data?.["key"];
    const body = data?.["body"];
    if (operation === "listThreads") return api.authorized(threads);
    if (typeof key !== "string")
      return Promise.resolve(
        problem("VALIDATION", "The discussion request needs an idempotency key"),
      );
    if (operation === "createThread") return api.authorized(threads, { body, key });
    if (typeof data?.["threadId"] !== "string")
      return Promise.resolve(problem("VALIDATION", "The discussion request needs a thread ID"));
    const thread = `${threads}/${encodeURIComponent(data["threadId"])}`;
    if (operation === "setThreadState")
      return api.authorized(thread, { method: "PATCH", body, key });
    const comments = `${thread}/comments`;
    if (operation === "createComment") return api.authorized(comments, { body, key });
    if (typeof data["commentId"] !== "string")
      return Promise.resolve(problem("VALIDATION", "The discussion request needs a comment ID"));
    const comment = `${comments}/${encodeURIComponent(data["commentId"])}`;
    if (operation === "editComment") return api.authorized(comment, { method: "PATCH", body, key });
    if (operation === "deleteComment") return api.authorized(comment, { method: "DELETE", key });
    return Promise.resolve(problem("UNAVAILABLE", "The shared resource operation is unavailable"));
  };
}

function listActivity(api: SharedApi, path: string, input: JsonValue): Promise<Result<JsonValue>> {
  const options = record(input);
  const after = options?.["after"];
  const objectId = options?.["objectId"];
  const query = new URLSearchParams({ after: typeof after === "string" ? after : "" });
  if (typeof objectId === "string") query.set("objectId", objectId);
  return api.authorized(`${path}/activity?${query.toString()}`);
}

function versionCalls(api: SharedApi, boardPath: string) {
  const versions = `${boardPath}/versions`;
  return (operation: string, input: JsonValue): Promise<Result<JsonValue>> => {
    const data = record(input);
    const versionId = data?.["versionId"];
    const key = data?.["key"];
    if (operation === "listVersions") return api.authorized(versions);
    if (operation === "createVersion" && typeof key === "string") {
      return api.authorized(versions, { body: data?.["body"], key });
    }
    if (operation === "readVersionCheckpoint") {
      const stateUrl = data?.["stateUrl"];
      if (typeof stateUrl === "string" && stateUrl.startsWith(`${boardPath}/state?`)) {
        return api.authorized(stateUrl);
      }
      return Promise.resolve(problem("VALIDATION", "Invalid version checkpoint URL"));
    }
    if (typeof versionId !== "string") {
      return Promise.resolve(problem("VALIDATION", "A version ID is required"));
    }
    const target = `${versions}/${encodeURIComponent(versionId)}`;
    if (operation === "previewRestore") return api.authorized(`${target}/preview`);
    if (operation === "restoreVersion" && typeof key === "string") {
      return api.authorized(`${target}/restore`, { body: data?.["body"], key });
    }
    return Promise.resolve(problem("VALIDATION", "Invalid version request"));
  };
}

export function sharedApi(
  origin: string,
  identity: DemoIdentity,
  lifetime: AbortSignal,
): SharedApi {
  let token: string | undefined;
  async function request<T>(
    path: string,
    options: ApiOptions = {},
    bearer?: string,
    decode: (response: Response) => Promise<T> = (response) => response.json() as Promise<T>,
  ): Promise<Result<T>> {
    const { method, body, file, key, signal } = options;
    try {
      const response = await fetch(scopedUrl(origin, path), {
        method: method ?? (body === undefined ? "GET" : "POST"),
        headers: {
          ...(bearer === undefined ? {} : { Authorization: `Bearer ${bearer}` }),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(file === undefined ? {} : { "Content-Type": file.type }),
          ...(key === undefined ? {} : { "Idempotency-Key": key }),
        },
        ...(file === undefined
          ? body === undefined
            ? {}
            : { body: JSON.stringify(body) }
          : { body: file }),
        signal: signal === undefined ? lifetime : AbortSignal.any([lifetime, signal]),
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
      });
      if (response.ok) return { ok: true, value: await decode(response) };
      const value: unknown = await response.json();
      const error = record(value);
      const code = PROBLEM_CODES.find((choice) => choice === error?.["code"]);
      if (!code || typeof error?.["message"] !== "string" || typeof error["requestId"] !== "string")
        return problem("UNAVAILABLE", "The server refused the request", response.status >= 500);
      const affected: unknown = error["affected"];
      return {
        ok: false,
        problem: {
          code,
          message: error["message"],
          requestId: error["requestId"],
          retryable: error["retryable"] === true,
          ...(Array.isArray(affected) &&
          affected.every((id): id is string => typeof id === "string")
            ? { affected }
            : {}),
        },
      };
    } catch {
      return problem("UNAVAILABLE", "Could not reach the shared board server", true);
    }
  }

  async function signIn(): Promise<Result<HttpBodies["demoSession"]>> {
    const auth = await request<HttpBodies["demoSession"]>("/api/v1/demo/sessions", {
      body: { identity },
    });
    if (auth.ok) token = auth.value.token;
    return auth;
  }

  async function authorized<T>(
    path: string,
    options?: ApiOptions,
    decode?: (response: Response) => Promise<T>,
  ): Promise<Result<T>> {
    const result = await request<T>(path, options, token, decode);
    if (result.ok || result.problem.code !== "UNAUTHENTICATED") return result;
    // The reference server signs tokens with a per-process secret. A restart invalidates them.
    const renewed = await signIn();
    return renewed.ok ? request<T>(path, options, renewed.value.token, decode) : renewed;
  }

  const assetPath = (boardId: Id): string => `/api/v1/boards/${encodeURIComponent(boardId)}/assets`;
  return {
    signIn,
    authorized,
    assets: {
      reserve: (boardId, body, key, signal) =>
        authorized(assetPath(boardId), { body, key, signal }),
      put: (boardId, assetId, file, signal, variant = "original") =>
        authorized(
          `${assetPath(boardId)}/${encodeURIComponent(assetId)}/content${variant === "preview" ? "?variant=preview" : ""}`,
          { method: "PUT", file, signal },
          () => Promise.resolve(),
        ),
      read: (boardId, assetId, variant, signal) =>
        authorized(
          `${assetPath(boardId)}/${encodeURIComponent(assetId)}?variant=${variant}`,
          { signal },
          (response) => response.blob(),
        ),
    },
  };
}

export async function openSharedBoard(
  route: ReturnType<typeof sharedRoute>,
  room: string,
  rules: Rules,
  signal: AbortSignal,
): Promise<Result<SharedClientSession>> {
  const { origin, identity } = route;
  const api = sharedApi(origin, identity, signal);
  const auth = await api.signIn();
  if (!auth.ok) return auth;
  const path = `/api/v1/boards/${encodeURIComponent(room)}`;
  const board = await api.authorized<HttpBodies["board"]>(path);
  if (!board.ok) return board;
  const discussion = discussionCalls(api, path);
  const versions = versionCalls(api, path);
  return createSharedAdapter({
    actor: auth.value.actor,
    memberName: (id) => (isDemoIdentity(id) ? demoIdentities[id] : undefined),
    exportPolicy: board.value.exportPolicy,
    rules,
    transport: createWebSocketTransport(),
    assetTransport: api.assets,
    makePreview: makeImagePreview,
    http: (operation, input) => {
      if (operation === "listActivity") return listActivity(api, path, input);
      return [
        "listVersions",
        "createVersion",
        "previewRestore",
        "restoreVersion",
        "readVersionCheckpoint",
      ].includes(operation)
        ? versions(operation, input)
        : discussion(operation, input);
    },
    pendingStore: createIndexedDbPendingStore({
      factory: indexedDB,
      name: `blanco-shared:${origin}`,
    }),
    async issueTicket() {
      const ticket = await api.authorized<HttpBodies["sessionTicket"]>(`${path}/sessions`, {
        body: {},
      });
      if (!ticket.ok) return ticket;
      try {
        const url = scopedUrl(origin, ticket.value.channels.ws);
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        return { ok: true, value: { url: url.href, ticket: ticket.value.ticket } };
      } catch {
        return problem("VALIDATION", "The server returned an invalid WebSocket URL");
      }
    },
    getMyHistory: (boardId, historySignal) =>
      api.authorized<HttpBodies["myHistoryResponse"]>(
        `/api/v1/boards/${encodeURIComponent(boardId)}/history/me`,
        { signal: historySignal },
      ),
    fetchState: (url, stateSignal) => api.authorized<Checkpoint>(url, { signal: stateSignal }),
    newId: () => crypto.randomUUID(),
    clock: {
      now: () => Date.now(),
      schedule(delay, run) {
        const timer = setTimeout(run, delay);
        return () => {
          clearTimeout(timer);
        };
      },
    },
    random: Math.random,
  }).open({ boardId: room, signal });
}
