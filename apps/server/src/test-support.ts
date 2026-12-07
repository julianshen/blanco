import { emptyPostgresImage } from "./testing/postgres-fixture.config.ts";
import { PGlite } from "@electric-sql/pglite";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import type { RawData } from "ws";
import type { ClientFrame, HttpBodies, Problem, ReadyFrame, ServerFrame } from "@blanco/model";
import type { Config } from "./config.ts";
import type { Clock } from "./http.ts";
import type { RunningServer } from "./server.ts";
import { startServer } from "./server.ts";
import { PgliteStorage, type StoragePort } from "./storage.ts";
import type { RuleSet } from "@blanco/rules";
import { createValidators, type BodyName } from "./validation.ts";
import type { AssetStore } from "./assets.ts";

export const ALLOWED_ORIGIN = "http://allowed.example";

export function expectSchema(server: RunningServer, name: BodyName, value: unknown): void {
  const result = server.validators.validate(name, value);
  assert.ok(result.ok, `${name}: ${result.errors}`);
}

export function expectProblem(server: RunningServer, value: unknown): Problem {
  expectSchema(server, "problem", value);
  return value as Problem;
}

export function manualClock(start = 1_000_000): {
  readonly clock: Clock;
  advance(ms: number): void;
} {
  let now = start;
  return {
    clock: { now: () => now },
    advance(ms) {
      now += ms;
    },
  };
}

// Each isolated test file shares the read-only inputs, never a mutable database.
const [validators, emptyCluster] = await Promise.all([createValidators(), emptyPostgresImage()]);

export function emptyTestStorage(): PgliteStorage {
  return new PgliteStorage(new PGlite({ loadDataDir: emptyCluster }));
}

export async function startTestServer(
  options: {
    readonly config?: Partial<Config>;
    readonly clock?: Clock;
    readonly storage?: StoragePort;
    readonly rules?: RuleSet;
    readonly assetStore?: AssetStore;
  } = {},
): Promise<RunningServer> {
  const databaseUrl = options.config?.databaseUrl ?? "memory://";
  const storage = options.storage ?? (databaseUrl === "memory://" ? emptyTestStorage() : undefined);
  try {
    const assetDir = await mkdtemp(join(tmpdir(), "blanco-assets-"));
    return await startServer({
      validators,
      config: {
        port: 0,
        host: "127.0.0.1",
        publicApiBase: "/api/v1",
        databaseUrl: "memory://",
        demoIdentityEnabled: true,
        allowedOrigins: [ALLOWED_ORIGIN],
        ticketTtlMs: 60_000,
        tokenTtlMs: 60_000,
        assetDir,
        inviteSecretKey: "test-invite-secret-key",
        ...options.config,
      },
      ...(options.clock ? { clock: options.clock } : {}),
      ...(storage ? { storage } : {}),
      ...(options.rules ? { rules: options.rules } : {}),
      ...(options.assetStore ? { assetStore: options.assetStore } : {}),
    });
  } catch (error) {
    // No RunningServer exists to release the fixture if startup fails.
    await storage?.close();
    throw error;
  }
}

// Keep ownership of pending startup even if Vitest times out the hook awaiting it.
export function testServerFixture(): {
  start(options?: Parameters<typeof startTestServer>[0]): Promise<RunningServer>;
  close(): Promise<void>;
} {
  let startup: Promise<RunningServer> | undefined;
  return {
    start(options?: Parameters<typeof startTestServer>[0]) {
      startup = startTestServer(options);
      return startup;
    },
    async close() {
      const started = await startup?.catch(() => undefined);
      await started?.close();
    },
  };
}

function delegate(base: StoragePort): StoragePort {
  return {
    init: () => base.init(),
    close: () => base.close(),
    ping: () => base.ping(),
    findIdempotency: (tenantId, actorId, route, requestKey) =>
      base.findIdempotency(tenantId, actorId, route, requestKey),
    createBoard: (input) => base.createBoard(input),
    getBoard: (boardId) => base.getBoard(boardId),
    getMember: (boardId, actorId) => base.getMember(boardId, actorId),
    upsertMember: (boardId, actorId, role) => base.upsertMember(boardId, actorId, role),
    listInvites: (boardId) => base.listInvites(boardId),
    getInvite: (boardId, inviteId) => base.getInvite(boardId, inviteId),
    findInviteBySecretHash: (secretHash) => base.findInviteBySecretHash(secretHash),
    createInvite: (input) => base.createInvite(input),
    revokeInvite: (boardId, inviteId, now) => base.revokeInvite(boardId, inviteId, now),
    redeemInvite: (input) => base.redeemInvite(input),
    listMembers: (boardId) => base.listMembers(boardId),
    setMemberRole: (input) => base.setMemberRole(input),
    removeMember: (input) => base.removeMember(input),
    listThreads: (boardId, threadId) => base.listThreads(boardId, threadId),
    listThreadPositions: (boardId) => base.listThreadPositions(boardId),
    writeDiscussion: (boardId, change, receipt) => base.writeDiscussion(boardId, change, receipt),
    issueTicket: (input) => base.issueTicket(input),
    consumeTicket: (ticketHash, boardId, now) => base.consumeTicket(ticketHash, boardId, now),
    getReceipt: (boardId, txnId) => base.getReceipt(boardId, txnId),
    findCommit: (boardId, txnId) => base.findCommit(boardId, txnId),
    loadCommits: (boardId, epoch) => base.loadCommits(boardId, epoch),
    loadTombstones: (boardId, epoch) => base.loadTombstones(boardId, epoch),
    loadPrivateState: (boardId, epoch) => base.loadPrivateState(boardId, epoch),
    getLatestCheckpoint: (boardId, epoch) => base.getLatestCheckpoint(boardId, epoch),
    getCheckpoint: (boardId, epoch, seq) => base.getCheckpoint(boardId, epoch, seq),
    putCheckpoint: (input) => base.putCheckpoint(input),
    reserveAsset: (input) => base.reserveAsset(input),
    getAsset: (boardId, assetId) => base.getAsset(boardId, assetId),
    markAssetOriginalStored: (boardId, assetId, width, height) =>
      base.markAssetOriginalStored(boardId, assetId, width, height),
    markAssetPreviewStored: (boardId, assetId) => base.markAssetPreviewStored(boardId, assetId),
    createVersion: (input) => base.createVersion(input),
    listVersions: (boardId) => base.listVersions(boardId),
    listActivity: (boardId, after, objectId) => base.listActivity(boardId, after, objectId),
    getVersion: (boardId, versionId) => base.getVersion(boardId, versionId),
    restoreVersion: (input) => base.restoreVersion(input),
    recordHistoryLink: (input) => base.recordHistoryLink(input),
    getHistoryLink: (boardId, txnId) => base.getHistoryLink(boardId, txnId),
    loadActorHistory: (boardId, epoch, actorId) => base.loadActorHistory(boardId, epoch, actorId),
    readHistorySnapshot: (boardId, actorId) => base.readHistorySnapshot(boardId, actorId),
    commit: (input) => base.commit(input),
    storeRejectedReceipt: (input) => base.storeRejectedReceipt(input),
  };
}

export function withCreateBoard(
  base: StoragePort,
  createBoard: StoragePort["createBoard"],
): StoragePort {
  return { ...delegate(base), createBoard };
}

export function withConsumeTicket(
  base: StoragePort,
  consumeTicket: StoragePort["consumeTicket"],
): StoragePort {
  return { ...delegate(base), consumeTicket };
}

export function withGetBoard(base: StoragePort, getBoard: StoragePort["getBoard"]): StoragePort {
  return { ...delegate(base), getBoard };
}

export function withCommit(base: StoragePort, commit: StoragePort["commit"]): StoragePort {
  return { ...delegate(base), commit };
}

export function withSetMemberRole(
  base: StoragePort,
  setMemberRole: StoragePort["setMemberRole"],
): StoragePort {
  return { ...delegate(base), setMemberRole };
}

/** Delegate to a storage that outlives a server; the server's close leaves the base open. */
export function withRetainedStorage(base: StoragePort): StoragePort {
  return { ...delegate(base), close: () => Promise.resolve() };
}

export async function tempDatabase(): Promise<string> {
  return await mkdtemp(join(tmpdir(), "blanco-server-"));
}

export interface RequestOptions {
  readonly token?: string;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
  readonly origin?: string | null;
}

export interface HttpResult {
  readonly status: number;
  readonly body: unknown;
  readonly headers: Readonly<Record<string, string>>;
}

export async function request(
  server: RunningServer,
  method: string,
  path: string,
  options: RequestOptions = {},
): Promise<HttpResult> {
  const headers: Record<string, string> = {};
  const origin = options.origin === undefined ? ALLOWED_ORIGIN : options.origin;
  if (origin !== null) headers["origin"] = origin;
  if (options.token !== undefined) headers["authorization"] = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  for (const [key, value] of Object.entries(options.headers ?? {})) headers[key] = value;
  const response = await fetch(`${server.url}${path}`, {
    method,
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text.length === 0 ? undefined : (JSON.parse(text) as unknown),
    headers: Object.fromEntries(response.headers.entries()),
  };
}

export async function demoSession(
  server: RunningServer,
  identity = "ian",
): Promise<HttpBodies["demoSession"]> {
  const body = { identity };
  expectSchema(server, "demoSessionRequest", body);
  const result = await request(server, "POST", "/api/v1/demo/sessions", { body });
  assert.equal(result.status, 200);
  expectSchema(server, "demoSession", result.body);
  return result.body as HttpBodies["demoSession"];
}

export async function createBoard(
  server: RunningServer,
  token: string,
  title = "Board",
  key = `key-${randomUUID()}`,
): Promise<{ readonly board: HttpBodies["board"]; readonly key: string }> {
  const body = { title };
  expectSchema(server, "createBoardRequest", body);
  const result = await request(server, "POST", "/api/v1/boards", {
    token,
    body,
    headers: { "idempotency-key": key },
  });
  assert.equal(result.status, 201);
  expectSchema(server, "board", result.body);
  return { board: result.body as HttpBodies["board"], key };
}

export async function issueTicket(
  server: RunningServer,
  token: string,
  boardId: string,
): Promise<HttpBodies["sessionTicket"]> {
  const result = await request(server, "POST", `/api/v1/boards/${boardId}/sessions`, { token });
  assert.equal(result.status, 201);
  expectSchema(server, "sessionTicket", result.body);
  return result.body as HttpBodies["sessionTicket"];
}

export function connect(
  server: RunningServer,
  boardId: string,
  origin: string | null = ALLOWED_ORIGIN,
): WebSocket {
  const url = `ws://127.0.0.1:${String(server.port)}/api/v1/boards/${encodeURIComponent(boardId)}/ws`;
  return origin === null ? new WebSocket(url) : new WebSocket(url, { origin });
}

export async function waitOpen(socket: WebSocket): Promise<void> {
  if (socket.readyState === WebSocket.OPEN) return;
  await new Promise<void>((resolve, reject) => {
    const onOpen = (): void => {
      cleanup();
      resolve();
    };
    const onError = (error: Error): void => {
      cleanup();
      reject(error);
    };
    const cleanup = (): void => {
      socket.off("open", onOpen);
      socket.off("error", onError);
    };
    socket.on("open", onOpen);
    socket.on("error", onError);
  });
}

export function sendClientFrame(
  server: RunningServer,
  socket: WebSocket,
  frame: ClientFrame,
): void {
  expectSchema(server, "clientFrame", frame);
  socket.send(JSON.stringify(frame));
}

export function collectUntil(
  server: RunningServer,
  socket: WebSocket,
  predicate: (frame: ServerFrame) => boolean,
  timeoutMs = 5_000,
): Promise<ServerFrame[]> {
  return new Promise<ServerFrame[]>((resolve, reject) => {
    const frames: ServerFrame[] = [];
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Timed out waiting for a server frame"));
    }, timeoutMs);
    const cleanup = (): void => {
      clearTimeout(timer);
      socket.off("message", onMessage);
      socket.off("close", onClose);
      socket.off("error", onError);
    };
    const onMessage = (data: RawData): void => {
      try {
        const text = Array.isArray(data)
          ? Buffer.concat(data).toString("utf8")
          : Buffer.from(data as ArrayBuffer).toString("utf8");
        const parsed: unknown = JSON.parse(text);
        expectSchema(server, "serverFrame", parsed);
        const frame = parsed as ServerFrame;
        frames.push(frame);
        if (predicate(frame)) {
          cleanup();
          resolve(frames);
        }
      } catch (error) {
        cleanup();
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    };
    const onClose = (): void => {
      cleanup();
      reject(new Error(`Socket closed after ${String(frames.length)} frame(s)`));
    };
    const onError = (error: Error): void => {
      cleanup();
      reject(error);
    };
    socket.on("message", onMessage);
    socket.on("close", onClose);
    socket.on("error", onError);
  });
}

export async function nextFrame(server: RunningServer, socket: WebSocket): Promise<ServerFrame> {
  const frames = await collectUntil(server, socket, () => true);
  const first = frames[0];
  if (!first) throw new Error("No frame received");
  return first;
}

export async function expectReady(server: RunningServer, socket: WebSocket): Promise<ReadyFrame> {
  const frames = await collectUntil(server, socket, (frame) => frame.t === "ready");
  const frame = frames.find((candidate) => candidate.t === "ready");
  if (!frame) throw new Error("No ready frame received");
  return frame;
}

export function closeSocket(socket: WebSocket): Promise<void> {
  if (socket.readyState === WebSocket.CLOSED) return Promise.resolve();
  return new Promise<void>((resolve) => {
    socket.once("close", () => {
      resolve();
    });
    socket.close();
  });
}

export function waitClosed(socket: WebSocket): Promise<{ code: number; reason: string }> {
  if (socket.readyState === WebSocket.CLOSED) return Promise.resolve({ code: 1006, reason: "" });
  return new Promise((resolve) => {
    socket.once("close", (code, reason) => {
      resolve({ code, reason: reason.toString() });
    });
  });
}

export interface FrameRecorder {
  readonly frames: ServerFrame[];
  waitFor(
    predicate: (frames: readonly ServerFrame[]) => boolean,
    timeoutMs?: number,
  ): Promise<void>;
  stop(): void;
}

/** Activity notices are outside commit, acknowledgement and recovery ordering checks. */
export function withoutActivityNotices(frames: readonly ServerFrame[]): ServerFrame[] {
  return frames.filter((frame) => frame.t !== "resource.changed" || frame.kind !== "activity");
}

export function recordFrames(server: RunningServer, socket: WebSocket): FrameRecorder {
  const frames: ServerFrame[] = [];
  const waiters = new Set<() => void>();
  let failure: Error | undefined;
  let stopped = false;
  const notify = (): void => {
    for (const waiter of [...waiters]) waiter();
  };
  const onMessage = (data: RawData): void => {
    if (stopped) return;
    try {
      const text = Array.isArray(data)
        ? Buffer.concat(data).toString("utf8")
        : Buffer.from(data as ArrayBuffer).toString("utf8");
      const parsed: unknown = JSON.parse(text);
      expectSchema(server, "serverFrame", parsed);
      frames.push(parsed as ServerFrame);
    } catch (error) {
      failure = error instanceof Error ? error : new Error(String(error));
    }
    notify();
  };
  const onClose = (): void => {
    notify();
  };
  const onError = (error: Error): void => {
    failure ??= error;
    notify();
  };
  socket.on("message", onMessage);
  socket.on("close", onClose);
  socket.on("error", onError);
  return {
    frames,
    waitFor(predicate, timeoutMs = 5_000) {
      return new Promise<void>((resolve, reject) => {
        let finished = false;
        const finish = (error?: Error): void => {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          waiters.delete(check);
          if (error) reject(error);
          else resolve();
        };
        const check = (): void => {
          if (failure) {
            finish(failure);
            return;
          }
          if (predicate(frames)) finish();
        };
        const timer = setTimeout(() => {
          finish(new Error("Timed out waiting for recorded frames"));
        }, timeoutMs);
        waiters.add(check);
        check();
      });
    },
    stop() {
      stopped = true;
      socket.off("message", onMessage);
      socket.off("close", onClose);
      socket.off("error", onError);
      waiters.clear();
    },
  };
}

export interface UpgradeResult {
  readonly status: number;
  readonly body: string;
}

export function attemptUpgrade(
  server: RunningServer,
  boardId: string,
  origin: string | null,
): Promise<UpgradeResult> {
  const url = `ws://127.0.0.1:${String(server.port)}/api/v1/boards/${encodeURIComponent(boardId)}/ws`;
  return new Promise<UpgradeResult>((resolve, reject) => {
    const socket = origin === null ? new WebSocket(url) : new WebSocket(url, { origin });
    let finished = false;
    let seenResponse = false;
    const finish = (): void => {
      finished = true;
      clearTimeout(timer);
    };
    const timer = setTimeout(() => {
      if (finished) return;
      finish();
      socket.terminate();
      reject(new Error("Timed out waiting for the upgrade decision"));
    }, 5_000);
    socket.on("open", () => {
      if (finished) return;
      finish();
      socket.terminate();
      reject(new Error("WebSocket handshake was accepted with HTTP 101"));
    });
    socket.on("unexpected-response", (_request, response) => {
      seenResponse = true;
      let body = "";
      response.on("data", (chunk: Buffer) => {
        body += chunk.toString("utf8");
      });
      response.on("end", () => {
        if (finished) return;
        finish();
        socket.terminate();
        resolve({ status: response.statusCode ?? 0, body });
      });
    });
    socket.on("error", (error: Error) => {
      if (finished || seenResponse) return;
      finish();
      reject(error);
    });
  });
}
