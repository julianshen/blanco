import { expect, it, vi } from "vitest";
import { LIMITS } from "@blanco/model";
import type { Problem } from "@blanco/model";
import { PgliteStorage } from "./storage.ts";
import {
  ALLOWED_ORIGIN,
  attemptUpgrade,
  closeSocket,
  connect,
  createBoard,
  demoSession,
  expectProblem,
  expectReady,
  expectSchema,
  issueTicket,
  nextFrame,
  recordFrames,
  request,
  sendClientFrame,
  startTestServer,
  waitClosed,
  waitOpen,
  withConsumeTicket,
  withCreateBoard,
  withGetBoard,
} from "./test-support.ts";

function hello(ticket: string): Parameters<typeof sendClientFrame>[2] {
  return { t: "hello", ticket, protocol: 2, epoch: 0, since: 0 };
}

async function gatedCreateServer(): Promise<{
  readonly server: Awaited<ReturnType<typeof startTestServer>>;
  release(): void;
}> {
  const base = new PgliteStorage("memory://");
  let arrivals = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const gated = withCreateBoard(base, async (input) => {
    arrivals += 1;
    if (arrivals === 2) release();
    await gate;
    return base.createBoard(input);
  });
  return { server: await startTestServer({ storage: gated }), release };
}

it("TASK49-01: concurrent creates with the same body replay one response", async () => {
  const { server } = await gatedCreateServer();
  try {
    const session = await demoSession(server);
    const send = () =>
      request(server, "POST", "/api/v1/boards", {
        token: session.token,
        body: { title: "Same" },
        headers: { "idempotency-key": "race-same" },
      });
    const [first, second] = await Promise.all([send(), send()]);
    expect([first.status, second.status].sort()).toEqual([201, 201]);
    expectSchema(server, "board", first.body);
    expectSchema(server, "board", second.body);
    expect((first.body as { boardId: string }).boardId).toBe(
      (second.body as { boardId: string }).boardId,
    );
  } finally {
    await server.close();
  }
});

it("TASK49-01: concurrent creates with different bodies return one board and ID_REUSE", async () => {
  const { server } = await gatedCreateServer();
  try {
    const session = await demoSession(server);
    const send = (title: string) =>
      request(server, "POST", "/api/v1/boards", {
        token: session.token,
        body: { title },
        headers: { "idempotency-key": "race-different" },
      });
    const [first, second] = await Promise.all([send("One"), send("Two")]);
    expect([first.status, second.status].sort()).toEqual([201, 409]);
    const winner = first.status === 201 ? first : second;
    const loser = first.status === 409 ? first : second;
    expectSchema(server, "board", winner.body);
    expect((loser.body as Problem).code).toBe("ID_REUSE");
  } finally {
    await server.close();
  }
});

it("TASK49-02: a second hello never produces a second ready", async () => {
  const base = new PgliteStorage("memory://");
  let calls = 0;
  let firstEntered!: () => void;
  const first = new Promise<void>((resolve) => {
    firstEntered = resolve;
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const gated = withConsumeTicket(base, async (hash, boardId, now) => {
    calls += 1;
    if (calls === 1) firstEntered();
    await gate;
    return base.consumeTicket(hash, boardId, now);
  });
  const server = await startTestServer({ storage: gated });
  try {
    const session = await demoSession(server);
    const { board } = await createBoard(server, session.token);
    const firstTicket = await issueTicket(server, session.token, board.boardId);
    const secondTicket = await issueTicket(server, session.token, board.boardId);
    const socket = connect(server, board.boardId);
    await waitOpen(socket);
    const recorder = recordFrames(server, socket);
    sendClientFrame(server, socket, hello(firstTicket.ticket));
    await first;
    sendClientFrame(server, socket, hello(secondTicket.ticket));
    release();
    await recorder.waitFor((frames) => frames.some((frame) => frame.t === "error"));
    await waitClosed(socket);
    const ready = recorder.frames.filter((frame) => frame.t === "ready");
    const errors = recorder.frames.filter((frame) => frame.t === "error");
    expect(ready).toHaveLength(1);
    expect(errors).toHaveLength(1);
    expect((errors[0] as { problem: Problem }).problem.code).toBe("VALIDATION");
    recorder.stop();
    await closeSocket(socket);

    const reused = connect(server, board.boardId);
    await waitOpen(reused);
    sendClientFrame(server, reused, hello(secondTicket.ticket));
    await expectReady(server, reused);
    await closeSocket(reused);
  } finally {
    await server.close();
  }
});

it("TASK49-09: a socket closed during the gated handshake leaves no room entry", async () => {
  const base = new PgliteStorage("memory://");
  let firstEntered!: () => void;
  const first = new Promise<void>((resolve) => {
    firstEntered = resolve;
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let boardRead!: () => void;
  const boardDone = new Promise<void>((resolve) => {
    boardRead = resolve;
  });
  const gated = withGetBoard(
    withConsumeTicket(base, async (hash, boardId, now) => {
      firstEntered();
      await gate;
      return base.consumeTicket(hash, boardId, now);
    }),
    async (boardId) => {
      const board = await base.getBoard(boardId);
      boardRead();
      return board;
    },
  );
  const server = await startTestServer({ storage: gated });
  try {
    const session = await demoSession(server);
    const { board } = await createBoard(server, session.token);
    const ticket = await issueTicket(server, session.token, board.boardId);
    const socket = connect(server, board.boardId);
    await waitOpen(socket);
    sendClientFrame(server, socket, hello(ticket.ticket));
    await first;
    socket.close();
    await waitClosed(socket);
    release();
    await boardDone;
    await new Promise((resolve) => setImmediate(resolve));
    expect(server.roomSize(board.boardId)).toBe(0);
    await closeSocket(socket);
  } finally {
    await server.close();
  }
});

it("TASK49-03: a disallowed Origin gets HTTP 403, never 101", async () => {
  const server = await startTestServer();
  try {
    const session = await demoSession(server);
    const { board } = await createBoard(server, session.token);
    const ticket = await issueTicket(server, session.token, board.boardId);
    const rejected = await attemptUpgrade(server, board.boardId, "http://evil.example");
    expect(rejected.status).toBe(403);
    expect(expectProblem(server, JSON.parse(rejected.body)).code).toBe("PERMISSION_DENIED");

    const approved = connect(server, board.boardId, ALLOWED_ORIGIN);
    await waitOpen(approved);
    sendClientFrame(server, approved, hello(ticket.ticket));
    await expectReady(server, approved);
    await closeSocket(approved);

    const noOriginTicket = await issueTicket(server, session.token, board.boardId);
    const noOrigin = connect(server, board.boardId, null);
    await waitOpen(noOrigin);
    sendClientFrame(server, noOrigin, hello(noOriginTicket.ticket));
    await expectReady(server, noOrigin);
    await closeSocket(noOrigin);
  } finally {
    await server.close();
  }
});

it("TASK49-04: a socket-storage fault is sanitized and only closes that socket", async () => {
  const base = new PgliteStorage("memory://");
  let fault = false;
  const faulty = withConsumeTicket(base, async (hash, boardId, now) => {
    if (fault) throw new Error("INTERNAL_MARKER");
    return base.consumeTicket(hash, boardId, now);
  });
  const server = await startTestServer({ storage: faulty });
  const logs: string[] = [];
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    logs.push(String(chunk));
    return true;
  });
  try {
    const session = await demoSession(server);
    const first = await createBoard(server, session.token, "Fault room");
    const second = await createBoard(server, session.token, "Healthy room");
    const firstTicket = await issueTicket(server, session.token, first.board.boardId);
    const secondTicket = await issueTicket(server, session.token, second.board.boardId);
    const healthy = connect(server, second.board.boardId);
    await waitOpen(healthy);
    sendClientFrame(server, healthy, hello(secondTicket.ticket));
    await expectReady(server, healthy);

    fault = true;
    const failing = connect(server, first.board.boardId);
    await waitOpen(failing);
    sendClientFrame(server, failing, hello(firstTicket.ticket));
    const error = await nextFrame(server, failing);
    expect(error.t).toBe("error");
    const problem = (error as { problem: Problem }).problem;
    expect(problem.code).toBe("UNAVAILABLE");
    expect(problem.message).not.toContain("INTERNAL_MARKER");
    await waitClosed(failing);
    await closeSocket(failing);
    fault = false;

    sendClientFrame(server, healthy, { t: "ping", nonce: "alive" });
    const pong = await nextFrame(server, healthy);
    expect(pong.t).toBe("pong");
    const health = await request(server, "GET", "/api/v1/health");
    expect(health.status).toBe(200);
    expect(logs.join("")).not.toContain("INTERNAL_MARKER");
    await closeSocket(healthy);
  } finally {
    stderr.mockRestore();
    await server.close();
  }
});

it("TASK49-05: the server ignores caller request ids", async () => {
  const server = await startTestServer();
  try {
    const session = await demoSession(server);
    const secret = session.token;
    const result = await request(server, "GET", "/api/v1/boards/missing", {
      token: session.token,
      headers: { "x-request-id": secret },
    });
    expect(result.status).toBe(404);
    const problem = expectProblem(server, result.body);
    expect(problem.requestId).not.toBe(secret);
    expect(JSON.stringify(result.body)).not.toContain(secret);
  } finally {
    await server.close();
  }
});

it("TASK49-06: the WebSocket frame limit follows LIMITS.frameBytes", async () => {
  const original = LIMITS.frameBytes;
  const server = await startTestServer();
  try {
    const session = await demoSession(server);
    const { board } = await createBoard(server, session.token);
    const ticket = await issueTicket(server, session.token, board.boardId);
    const socket = connect(server, board.boardId);
    await waitOpen(socket);
    sendClientFrame(server, socket, hello(ticket.ticket));
    await expectReady(server, socket);

    (LIMITS as { frameBytes: number }).frameBytes = 256;
    const base = JSON.stringify({ t: "ping", nonce: "x" });
    const exact = base + " ".repeat(256 - Buffer.byteLength(base));
    socket.send(exact);
    expect((await nextFrame(server, socket)).t).toBe("pong");
    const over = base + " ".repeat(257 - Buffer.byteLength(base));
    socket.send(over);
    const error = await nextFrame(server, socket);
    expect(error.t).toBe("error");
    expect((error as { problem: Problem }).problem.code).toBe("TOO_LARGE");
    await waitClosed(socket);
    await closeSocket(socket);
  } finally {
    (LIMITS as { frameBytes: number }).frameBytes = original;
    await server.close();
  }
});

it("TASK49-08: a board advertises the S3 and S4 capabilities", async () => {
  const server = await startTestServer();
  try {
    const session = await demoSession(server);
    const { board } = await createBoard(server, session.token);
    const result = await request(server, "GET", `/api/v1/boards/${board.boardId}`, {
      token: session.token,
    });
    expect(result.status).toBe(200);
    expectSchema(server, "board", result.body);
    expect((result.body as { capabilities: readonly string[] }).capabilities).toEqual([
      "offlineQueue",
      "history",
      "richTextMerge",
      "presence",
      "assets",
      "comments",
      "export",
    ]);
  } finally {
    await server.close();
  }
});
