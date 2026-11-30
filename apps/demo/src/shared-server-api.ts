import { createIndexedDbPendingStore } from "@blanco/local";
import {
  PROBLEM_CODES,
  type Checkpoint,
  type HttpBodies,
  type ProblemCode,
  type Result,
} from "@blanco/model";
import type { collectRuleSet } from "@blanco/editor";
import type { Session } from "@blanco/session";
import { createSharedAdapter, createWebSocketTransport } from "@blanco/shared-client";

type Rules = Extract<ReturnType<typeof collectRuleSet>, { ok: true }>["value"];

const identities = ["ian", "yuki", "viewer", "commenter"] as const;
export type DemoIdentity = (typeof identities)[number];

function problem(code: ProblemCode, message: string, retryable = false): Result<never> {
  return { ok: false, problem: { code, message, requestId: "demo-shared", retryable } };
}

/** [draft] Role links select a demo identity. The server always decides actual membership. */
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
  if (!identities.some((allowed) => allowed === identity)) {
    throw new Error("Choose Ian, Yuki, viewer, or commenter");
  }
  return {
    origin: server.origin,
    identity: identity as DemoIdentity,
    room: url.searchParams.get("room"),
  };
}

export function sharedLink(url: URL, identity: DemoIdentity, room?: string): string {
  const next = new URL(url.pathname, url.origin);
  next.searchParams.set("shared", "1");
  if (room !== undefined) next.searchParams.set("room", room);
  next.searchParams.set("identity", identity);
  const server = url.searchParams.get("server");
  if (server !== null) next.searchParams.set("server", server);
  return next.href;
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
  readonly body?: unknown;
  readonly key?: string;
  readonly signal?: AbortSignal;
}

interface SharedApi {
  signIn(): Promise<Result<HttpBodies["demoSession"]>>;
  authorized<T>(path: string, options?: ApiOptions): Promise<Result<T>>;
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
  ): Promise<Result<T>> {
    const { body, key, signal } = options;
    try {
      const response = await fetch(scopedUrl(origin, path), {
        method: body === undefined ? "GET" : "POST",
        headers: {
          ...(bearer === undefined ? {} : { Authorization: `Bearer ${bearer}` }),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(key === undefined ? {} : { "Idempotency-Key": key }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: signal === undefined ? lifetime : AbortSignal.any([lifetime, signal]),
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
      });
      const value: unknown = await response.json();
      if (response.ok) return { ok: true, value: value as T };
      const error = record(value);
      const code = PROBLEM_CODES.find((choice) => choice === error?.["code"]);
      return problem(
        code ?? "UNAVAILABLE",
        typeof error?.["message"] === "string"
          ? error["message"]
          : "The server refused the request",
        response.status >= 500 || error?.["retryable"] === true,
      );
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

  async function authorized<T>(path: string, options?: ApiOptions): Promise<Result<T>> {
    const result = await request<T>(path, options, token);
    if (result.ok || result.problem.code !== "UNAUTHENTICATED") return result;
    // The reference server signs tokens with a per-process secret. A restart invalidates them.
    const renewed = await signIn();
    return renewed.ok ? request<T>(path, options, renewed.value.token) : renewed;
  }

  return { signIn, authorized };
}

export async function openSharedBoard(
  route: ReturnType<typeof sharedRoute>,
  room: string,
  rules: Rules,
  signal: AbortSignal,
): Promise<Result<Session>> {
  const { origin, identity } = route;
  const api = sharedApi(origin, identity, signal);
  const auth = await api.signIn();
  if (!auth.ok) return auth;
  const path = `/api/v1/boards/${encodeURIComponent(room)}`;
  const board = await api.authorized<HttpBodies["board"]>(path);
  if (!board.ok) return board;
  return createSharedAdapter({
    actor: auth.value.actor,
    exportPolicy: board.value.exportPolicy,
    rules,
    transport: createWebSocketTransport(),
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
