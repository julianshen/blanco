import { createHash } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { LIMITS } from "@blanco/model";
import type { ClientFrame, Problem, ProblemCode, Role, ServerFrame } from "@blanco/model";
import { DEMO_IDENTITIES } from "./auth.ts";
import { SERVER_CAPABILITIES } from "./capabilities.ts";
import type { Config } from "./config.ts";
import type { StoragePort } from "./storage.ts";
import type { Validators } from "./validation.ts";
import type { Clock } from "./http.ts";
import { BOARD_WS_PATH } from "./http.ts";
import { problem } from "./problems.ts";
import type { SubmitService } from "./submit.ts";
import type { AclBus, ResetBus } from "./events.ts";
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
}

interface SessionState {
  readonly boardId: string;
  actorId?: string;
  actorName?: string;
  role?: Role;
  phase: "new" | "handshaking" | "ready";
  queue: Promise<void>;
}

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

function closeWithProblem(
  socket: WebSocket,
  code: ProblemCode,
  message: string,
  requestId: string,
): void {
  sendFrame(socket, { t: "error", problem: problem(code, message, requestId) });
  socket.close(1008, code);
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

  const stopAcl = deps.aclBus.subscribe(({ boardId, actorId, role }) => {
    for (const client of rooms.get(boardId) ?? []) {
      const state = states.get(client);
      if (state?.actorId !== actorId) continue;
      if (role === null) {
        sendFrame(client, { t: "role.changed", role: null });
        client.close(1008, "Access removed");
        leave(client);
      } else {
        state.role = role;
        sendFrame(client, { t: "role.changed", role });
      }
    }
  });

  const leave = (socket: WebSocket): void => {
    const state = states.get(socket);
    if (!state) return;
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
          sendFrame(socket, {
            t: "welcome",
            epoch: board.epoch,
            head: board.head,
            role: member.role,
            capabilities: [...SERVER_CAPABILITIES],
            engine: board.engine,
            rulesVersion: board.rulesVersion,
            actor: { id: consumed.actorId, name: state.actorName },
            sessionId: deps.newId(),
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
            sendFrame(socket, {
              t: "commit",
              epoch: commit.epoch,
              seq: commit.seq,
              txnId: commit.txnId,
              actor: { id: commit.actorId, name: actorName(commit.actorId) },
              at: commit.at,
              ops: commit.ops,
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
      case "presence.set":
        return;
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
      const state: SessionState = { boardId, phase: "new", queue: Promise.resolve() };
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
      server.off("upgrade", onUpgrade);
      for (const socket of wss.clients) socket.close(1001, "Server shutting down");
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
