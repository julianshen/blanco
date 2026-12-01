import { createHash } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { LIMITS } from "@blanco/model";
import type {
  ClientFrame,
  PresenceFrame,
  Problem,
  ProblemCode,
  Role,
  ServerFrame,
} from "@blanco/model";
import { DEMO_IDENTITIES } from "./auth.ts";
import { SERVER_CAPABILITIES } from "./capabilities.ts";
import type { Config } from "./config.ts";
import type { StoragePort } from "./storage.ts";
import type { Validators } from "./validation.ts";
import type { Clock } from "./http.ts";
import { BOARD_WS_PATH } from "./http.ts";
import { problem } from "./problems.ts";
import { commitAssets, type SubmitService } from "./submit.ts";
import type { AclBus, ResetBus, ResourceBus } from "./events.ts";
import { statePath } from "./recovery.ts";

export interface WsDeps {
  readonly config: Config;
  readonly storage: StoragePort;
  readonly validators: Validators;
  readonly clock: Clock;
  readonly newId: () => string;
  readonly submit: SubmitService;
  readonly resetBus: ResetBus;
  readonly aclBus: AclBus;
  readonly resourceBus: ResourceBus;
}

interface SessionState {
  readonly boardId: string;
  actorId?: string;
  actorName?: string;
  role?: Role;
  sessionId?: string;
  phase: "new" | "handshaking" | "ready";
  queue: Promise<void>;
  presenceWindow: number[];
  pendingPresence?: PresenceFrame | undefined;
  presenceRateTimer?: ReturnType<typeof setTimeout> | undefined;
  presenceActive: boolean;
  presenceTimer?: ReturnType<typeof setTimeout> | undefined;
  readonly outboundPresence: Map<string, PresenceFrame>;
  presenceDrainTimer?: ReturnType<typeof setTimeout> | undefined;
}

const PRESENCE_WINDOW_MS = 1_000;
const PRESENCE_DRAIN_POLL_MS = 20;

function actorName(id: string): string {
  return DEMO_IDENTITIES.find((identity) => identity.id === id)?.name ?? id;
}

function originAllowed(request: IncomingMessage, config: Config): boolean {
  const origin = request.headers.origin;
  if (origin === undefined) return true;
  return config.allowedOrigins.includes(origin);
}

function sendFrame(socket: WebSocket, frame: ServerFrame): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(frame));
}

const CLOSE_GOING_AWAY = 1001;
const CLOSE_POLICY_VIOLATION = 1008;
const CLOSE_INTERNAL_ERROR = 1011;

function closeWithProblem(
  socket: WebSocket,
  code: ProblemCode,
  message: string,
  requestId: string,
): void {
  const body = problem(code, message, requestId);
  sendFrame(socket, { t: "error", problem: body });
  socket.close(body.retryable ? CLOSE_INTERNAL_ERROR : CLOSE_POLICY_VIOLATION, code);
}

function rejectUpgrade(socket: Duplex): void {
  socket.write("HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n");
  socket.destroy();
}

function rejectUpgradeWithProblem(socket: Duplex, body: Problem): void {
  const payload = JSON.stringify(body);
  socket.write(
    `HTTP/1.1 403 Forbidden\r\ncontent-type: application/json; charset=utf-8\r\ncontent-length: ${String(Buffer.byteLength(payload))}\r\nconnection: close\r\n\r\n${payload}`,
  );
  socket.destroy();
}

export interface WebSocketGateway {
  close(): Promise<void>;
  /** Test and diagnostic accessor for the sockets currently joined to a room. */
  roomSize(boardId: string): number;
}

export function attachWebSocket(server: Server, deps: WsDeps): WebSocketGateway {
  const wss = new WebSocketServer({ noServer: true });
  const rooms = new Map<string, Set<WebSocket>>();
  const states = new WeakMap<WebSocket, SessionState>();
  const stopReset = deps.resetBus.subscribe(({ boardId, epoch, seq, stateUrl }) => {
    for (const client of rooms.get(boardId) ?? []) {
      sendFrame(client, { t: "reset", epoch, seq, stateUrl });
      sendFrame(client, { t: "ready", epoch, seq });
    }
  });

  const stopResources = deps.resourceBus.subscribe(({ boardId, kind, id }) => {
    for (const client of rooms.get(boardId) ?? []) {
      sendFrame(client, { t: "resource.changed", kind, id });
    }
  });

  const stopAcl = deps.aclBus.subscribe(({ boardId, actorId, role }) => {
    for (const client of rooms.get(boardId) ?? []) {
      const state = states.get(client);
      if (state?.actorId !== actorId) continue;
      if (role === null) {
        sendFrame(client, { t: "role.changed", role: null });
        client.close(CLOSE_POLICY_VIOLATION, "Access removed");
        leave(client);
      } else {
        state.role = role;
        sendFrame(client, { t: "role.changed", role });
      }
    }
  });

  const flushOutboundPresence = (socket: WebSocket, state: SessionState): void => {
    if (socket.readyState !== WebSocket.OPEN) return;
    for (const [sessionId, frame] of state.outboundPresence) {
      if (socket.bufferedAmount > 0) break;
      state.outboundPresence.delete(sessionId);
      sendFrame(socket, frame);
    }
    if (state.outboundPresence.size === 0 || state.presenceDrainTimer !== undefined) return;
    // ws exposes the buffered byte count; retry once the reliable writes have drained.
    state.presenceDrainTimer = setTimeout(() => {
      state.presenceDrainTimer = undefined;
      flushOutboundPresence(socket, state);
    }, PRESENCE_DRAIN_POLL_MS);
    state.presenceDrainTimer.unref();
  };

  const relayPresence = (socket: WebSocket, boardId: string, frame: PresenceFrame): void => {
    for (const client of rooms.get(boardId) ?? []) {
      if (client === socket || client.readyState !== WebSocket.OPEN) continue;
      const peer = states.get(client);
      if (!peer) continue;
      peer.outboundPresence.set(frame.sessionId, frame);
      flushOutboundPresence(client, peer);
    }
  };

  const expirePresence = (socket: WebSocket, state: SessionState): void => {
    clearTimeout(state.presenceTimer);
    state.presenceTimer = undefined;
    clearTimeout(state.presenceRateTimer);
    state.presenceRateTimer = undefined;
    state.pendingPresence = undefined;
    if (!state.presenceActive) return;
    state.presenceActive = false;
    const actor = state.actorId;
    const sessionId = state.sessionId;
    if (actor === undefined || sessionId === undefined) return;
    relayPresence(socket, state.boardId, {
      t: "presence.set",
      actor: { id: actor, name: state.actorName ?? actor },
      sessionId,
      value: null,
    });
  };

  const flushPendingPresence = (socket: WebSocket, state: SessionState): void => {
    const frame = state.pendingPresence;
    if (!frame || socket.readyState !== WebSocket.OPEN) return;
    const now = deps.clock.now();
    state.presenceWindow = state.presenceWindow.filter((at) => now - at < PRESENCE_WINDOW_MS);
    const oldest = state.presenceWindow[0];
    if (oldest !== undefined && state.presenceWindow.length >= LIMITS.presencePerSecond) {
      state.presenceRateTimer ??= setTimeout(
        () => {
          state.presenceRateTimer = undefined;
          flushPendingPresence(socket, state);
        },
        oldest + PRESENCE_WINDOW_MS - now,
      );
      state.presenceRateTimer.unref();
      return;
    }
    clearTimeout(state.presenceRateTimer);
    state.presenceRateTimer = undefined;
    state.pendingPresence = undefined;
    state.presenceWindow.push(now);
    state.presenceActive = frame.value !== null;
    relayPresence(socket, state.boardId, frame);
  };

  const queuePresence = (socket: WebSocket, state: SessionState, frame: PresenceFrame): void => {
    state.pendingPresence = frame;
    clearTimeout(state.presenceTimer);
    state.presenceTimer = undefined;
    if (frame.value !== null) {
      state.presenceTimer = setTimeout(() => {
        expirePresence(socket, state);
      }, deps.config.presenceExpiryMs);
      state.presenceTimer.unref();
    }
    flushPendingPresence(socket, state);
  };

  const leave = (socket: WebSocket): void => {
    const state = states.get(socket);
    if (!state) return;
    expirePresence(socket, state);
    clearTimeout(state.presenceDrainTimer);
    state.presenceDrainTimer = undefined;
    state.outboundPresence.clear();
    const room = rooms.get(state.boardId);
    room?.delete(socket);
    if (room?.size === 0) rooms.delete(state.boardId);
  };

  const join = (state: SessionState, socket: WebSocket): void => {
    const room = rooms.get(state.boardId) ?? new Set<WebSocket>();
    room.add(socket);
    rooms.set(state.boardId, room);
  };

  const onMessage = async (
    socket: WebSocket,
    state: SessionState,
    data: Buffer,
    isBinary: boolean,
  ): Promise<void> => {
    const requestId = deps.newId();
    if (isBinary || data.byteLength > LIMITS.frameBytes) {
      closeWithProblem(
        socket,
        isBinary ? "VALIDATION" : "TOO_LARGE",
        isBinary ? "Frames must be UTF-8 JSON" : "The frame is too large",
        requestId,
      );
      return;
    }
    let frame: unknown;
    try {
      frame = JSON.parse(data.toString("utf8"));
    } catch {
      closeWithProblem(socket, "VALIDATION", "The frame is not valid JSON", requestId);
      return;
    }
    if (
      frame &&
      typeof frame === "object" &&
      "t" in frame &&
      frame.t === "hello" &&
      "protocol" in frame &&
      frame.protocol === 1
    ) {
      closeWithProblem(socket, "INCOMPATIBLE_VERSION", "Protocol 2 is required", requestId);
      return;
    }
    if (!deps.validators.validate("clientFrame", frame).ok) {
      closeWithProblem(socket, "VALIDATION", "The frame is invalid", requestId);
      return;
    }
    const typed = frame as ClientFrame;
    if (typed.t !== "hello" && state.phase !== "ready") {
      closeWithProblem(socket, "UNAUTHENTICATED", "hello must be the first frame", requestId);
      return;
    }
    switch (typed.t) {
      case "hello": {
        if (state.phase !== "new") {
          closeWithProblem(socket, "VALIDATION", "hello was already received", requestId);
          return;
        }
        state.phase = "handshaking";
        const ticketHash = createHash("sha256").update(typed.ticket).digest();
        const consumed = await deps.storage.consumeTicket(
          ticketHash,
          state.boardId,
          new Date(deps.clock.now()),
        );
        if (!consumed) {
          closeWithProblem(socket, "UNAUTHENTICATED", "Invalid or expired ticket", requestId);
          return;
        }
        // Catch-up and live publication use the same room lock.
        await deps.submit.withRoomLock(state.boardId, async () => {
          const member = await deps.storage.getMember(state.boardId, consumed.actorId);
          const board = await deps.storage.getBoard(state.boardId);
          if (!member || !board) {
            closeWithProblem(socket, "PERMISSION_DENIED", "The actor is not a member", requestId);
            return;
          }
          const commits = await deps.storage.loadCommits(state.boardId, board.epoch);
          const needsBaseline = typed.epoch !== board.epoch || typed.since > board.head;
          const cursor = needsBaseline ? 0 : typed.since;
          // Restoring a tombstoned ID requires the authoritative scene and tombstone set.
          // The same reset covers live and reconnecting clients without a new wire operation.
          const restoration = commits.findLast(
            (commit) => commit.seq > cursor && commit.restored.length > 0,
          );
          const checkpoint =
            needsBaseline || restoration
              ? await deps.submit.checkpointForReset(state.boardId, restoration?.seq)
              : undefined;
          if (socket.readyState !== WebSocket.OPEN) return;
          state.actorId = consumed.actorId;
          state.actorName = actorName(consumed.actorId);
          state.role = member.role;
          state.sessionId = deps.newId();
          sendFrame(socket, {
            t: "welcome",
            epoch: board.epoch,
            head: board.head,
            role: member.role,
            capabilities: [...SERVER_CAPABILITIES],
            engine: board.engine,
            rulesVersion: board.rulesVersion,
            actor: { id: consumed.actorId, name: state.actorName },
            sessionId: state.sessionId,
          });
          const since = checkpoint?.seq ?? cursor;
          if (checkpoint) {
            sendFrame(socket, {
              t: "reset",
              epoch: checkpoint.epoch,
              seq: checkpoint.seq,
              stateUrl: statePath(state.boardId, checkpoint.epoch, checkpoint.seq),
            });
          }
          for (const commit of commits) {
            if (commit.seq <= since) continue;
            const assets = await commitAssets(deps.storage, commit);
            sendFrame(socket, {
              t: "commit",
              epoch: commit.epoch,
              seq: commit.seq,
              txnId: commit.txnId,
              actor: { id: commit.actorId, name: actorName(commit.actorId) },
              at: commit.at,
              ops: commit.ops,
              ...(assets.length === 0 ? {} : { assets }),
              ...(commit.description === undefined ? {} : { description: commit.description }),
            });
          }
          sendFrame(socket, { t: "ready", epoch: board.epoch, seq: board.head });
          state.phase = "ready";
          join(state, socket);
        });
        return;
      }
      case "ping":
        sendFrame(socket, { t: "pong", nonce: typed.nonce });
        return;
      case "submit": {
        if (state.actorId === undefined) {
          closeWithProblem(socket, "UNAUTHENTICATED", "hello must complete first", requestId);
          return;
        }
        const outcome = await deps.submit.submit(
          {
            boardId: state.boardId,
            actor: { id: state.actorId, name: state.actorName ?? state.actorId },
            txn: typed.txn,
            requestId,
          },
          (commit) => {
            for (const client of rooms.get(state.boardId) ?? []) sendFrame(client, commit);
          },
        );
        sendFrame(socket, "ack" in outcome ? outcome.ack : outcome.reject);
        return;
      }
      case "presence.set": {
        if (socket.readyState !== WebSocket.OPEN) return;
        if (
          state.actorId === undefined ||
          state.actorName === undefined ||
          state.sessionId === undefined
        ) {
          closeWithProblem(socket, "UNAUTHENTICATED", "hello must complete first", requestId);
          return;
        }
        const bytes = Buffer.byteLength(JSON.stringify(typed.value), "utf8");
        if (bytes > LIMITS.presenceBytes) {
          sendFrame(socket, {
            t: "error",
            problem: problem("TOO_LARGE", "Presence exceeds 4 KiB", requestId),
          });
          return;
        }
        queuePresence(socket, state, {
          t: "presence.set",
          actor: { id: state.actorId, name: state.actorName },
          sessionId: state.sessionId,
          value: typed.value,
        });
        return;
      }
    }
  };

  const onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): void => {
    let boardId: string;
    try {
      const url = new URL(request.url ?? "/", "http://localhost");
      const match = BOARD_WS_PATH.exec(url.pathname);
      if (!match) {
        rejectUpgrade(socket);
        return;
      }
      boardId = decodeURIComponent(match[1] ?? "");
    } catch {
      rejectUpgrade(socket);
      return;
    }
    if (!originAllowed(request, deps.config)) {
      rejectUpgradeWithProblem(
        socket,
        problem("PERMISSION_DENIED", "Origin is not allowed", deps.newId()),
      );
      return;
    }
    wss.handleUpgrade(request, socket, head, (webSocket) => {
      const state: SessionState = {
        boardId,
        phase: "new",
        queue: Promise.resolve(),
        presenceWindow: [],
        presenceActive: false,
        outboundPresence: new Map(),
      };
      states.set(webSocket, state);
      webSocket.on("message", (data: Buffer, isBinary: boolean) => {
        state.queue = state.queue
          .then(() => onMessage(webSocket, state, data, isBinary))
          .catch(() => {
            try {
              closeWithProblem(
                webSocket,
                "UNAVAILABLE",
                "The request could not be completed",
                deps.newId(),
              );
            } catch {
              webSocket.terminate();
            }
          });
      });
      webSocket.on("close", () => {
        leave(webSocket);
      });
      webSocket.on("error", () => {
        leave(webSocket);
      });
    });
  };

  server.on("upgrade", onUpgrade);

  return {
    async close() {
      stopReset();
      stopAcl();
      stopResources();
      server.off("upgrade", onUpgrade);
      for (const socket of wss.clients) socket.close(CLOSE_GOING_AWAY, "Server shutting down");
      await new Promise<void>((resolve) => {
        wss.close(() => {
          resolve();
        });
      });
    },
    roomSize(boardId) {
      return rooms.get(boardId)?.size ?? 0;
    },
  };
}
