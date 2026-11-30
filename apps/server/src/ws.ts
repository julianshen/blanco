import { createHash } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { LIMITS } from "@blanco/model";
import type { ClientFrame, Problem, ProblemCode, ServerFrame } from "@blanco/model";
import type { Config } from "./config.ts";
import type { StoragePort } from "./storage.ts";
import type { Validators } from "./validation.ts";
import type { Clock } from "./http.ts";
import { BOARD_WS_PATH } from "./http.ts";
import { problem } from "./problems.ts";

/** Test-only injection point. Production starts the gateway without hooks. */
export interface WebSocketTestHooks {
  readonly onRejectedSubmit?: (event: {
    readonly senderBoardId: string;
    readonly frame: ServerFrame;
    readonly deliverToOtherRooms: (frame: ServerFrame) => void;
  }) => void;
}

export interface WsDeps {
  readonly config: Config;
  readonly storage: StoragePort;
  readonly validators: Validators;
  readonly clock: Clock;
  readonly newId: () => string;
  readonly hooks?: WebSocketTestHooks;
}

interface SessionState {
  readonly boardId: string;
  actorId?: string;
  phase: "new" | "handshaking" | "ready";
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
        const member = await deps.storage.getMember(state.boardId, consumed.actorId);
        const board = await deps.storage.getBoard(state.boardId);
        if (!member || !board) {
          closeWithProblem(socket, "PERMISSION_DENIED", "The actor is not a member", requestId);
          return;
        }
        if (socket.readyState !== WebSocket.OPEN) return;
        state.actorId = consumed.actorId;
        state.phase = "ready";
        join(state, socket);
        sendFrame(socket, { t: "ready", epoch: board.epoch, seq: board.head });
        return;
      }
      case "ping":
        sendFrame(socket, { t: "pong", nonce: typed.nonce });
        return;
      case "submit": {
        const reject: ServerFrame = {
          t: "reject",
          txnId: typed.txn.id,
          problem: problem("UNAVAILABLE", "submit is not implemented in the skeleton", requestId),
        };
        sendFrame(socket, reject);
        deps.hooks?.onRejectedSubmit?.({
          senderBoardId: state.boardId,
          frame: reject,
          deliverToOtherRooms: (frame) => {
            for (const [boardId, clients] of rooms) {
              if (boardId === state.boardId) continue;
              for (const client of clients) sendFrame(client, frame);
            }
          },
        });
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
      const state: SessionState = { boardId, phase: "new" };
      states.set(webSocket, state);
      webSocket.on("message", (data: Buffer, isBinary: boolean) => {
        void onMessage(webSocket, state, data, isBinary).catch(() => {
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
