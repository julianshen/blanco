import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { LIMITS, PROBLEM_CODES, PROBLEM_RETRYABLE } from "@blanco/model";
import type { ClientFrame, Problem } from "@blanco/model";
import type { RunningServer } from "./server.ts";
import { problem } from "./problems.ts";
import {
  collectUntil,
  connect,
  createBoard,
  demoSession,
  expectSchema,
  issueTicket,
  manualClock,
  nextFrame,
  recordFrames,
  request,
  sendClientFrame,
  testServerFixture,
  waitClosed,
  waitOpen,
} from "./test-support.ts";

function hello(ticket: string): ClientFrame {
  return { t: "hello", ticket, protocol: 2, epoch: 0, since: 0 };
}

async function room(
  server: RunningServer,
  identity = "ian",
): Promise<{
  readonly token: string;
  readonly boardId: string;
  readonly ticket: string;
  readonly socket: WebSocket;
}> {
  const session = await demoSession(server, identity);
  const { board } = await createBoard(server, session.token);
  const ticket = await issueTicket(server, session.token, board.boardId);
  const socket = connect(server, board.boardId);
  await waitOpen(socket);
  return { token: session.token, boardId: board.boardId, ticket: ticket.ticket, socket };
}

async function expectProblemClose(
  server: RunningServer,
  socket: WebSocket,
  trigger: () => void,
): Promise<Problem> {
  const closed = waitClosed(socket);
  trigger();
  const frame = await nextFrame(server, socket);
  expect(frame.t).toBe("error");
  const body = (frame as { readonly problem: Problem }).problem;
  expect(body.retryable).toBe(PROBLEM_RETRYABLE[body.code]);
  const result = await closed;
  expect(result.code).toBe(body.retryable ? 1011 : 1008);
  expect(result.reason).toBe(body.code);
  return body;
}

describe("OC-04 close codes and retryability", () => {
  const fixture = testServerFixture();
  let server: RunningServer;
  let time: ReturnType<typeof manualClock>;

  beforeEach(async () => {
    time = manualClock();
    server = await fixture.start({ clock: time.clock });
  });

  afterEach(async () => {
    await fixture.close();
  });

  it("OC-04: every problem code has a default retryable flag", () => {
    for (const code of PROBLEM_CODES) expect(typeof PROBLEM_RETRYABLE[code], code).toBe("boolean");
    expect(Object.keys(PROBLEM_RETRYABLE).sort()).toEqual([...PROBLEM_CODES].sort());
  });

  it("OC-04: a problem builder uses the default unless an explicit value overrides it", () => {
    expect(problem("UNAVAILABLE", "down", "r").retryable).toBe(true);
    expect(problem("PERMISSION_DENIED", "no", "r").retryable).toBe(false);
    expect(problem("UNAVAILABLE", "down", "r", undefined, false).retryable).toBe(false);
    expect(problem("PERMISSION_DENIED", "no", "r", undefined, true).retryable).toBe(true);
  });

  it("OC-04: invalid JSON closes with 1008 and VALIDATION", async () => {
    const { socket } = await room(server);
    try {
      const body = await expectProblemClose(server, socket, () => {
        socket.send("not json");
      });
      expect(body.code).toBe("VALIDATION");
    } finally {
      socket.terminate();
    }
  });

  it("OC-04: an invalid frame closes with 1008 and VALIDATION", async () => {
    const { socket } = await room(server);
    try {
      const body = await expectProblemClose(server, socket, () => {
        socket.send(JSON.stringify({ t: "nope" }));
      });
      expect(body.code).toBe("VALIDATION");
    } finally {
      socket.terminate();
    }
  });

  it("OC-04: a binary frame closes with 1008 and VALIDATION", async () => {
    const { socket } = await room(server);
    try {
      const body = await expectProblemClose(server, socket, () => {
        socket.send(Buffer.from([1, 2, 3]));
      });
      expect(body.code).toBe("VALIDATION");
    } finally {
      socket.terminate();
    }
  });

  it("OC-04: an oversized frame closes with 1008 and TOO_LARGE", async () => {
    const { socket } = await room(server);
    try {
      const body = await expectProblemClose(server, socket, () => {
        socket.send("x".repeat(LIMITS.frameBytes + 1));
      });
      expect(body.code).toBe("TOO_LARGE");
    } finally {
      socket.terminate();
    }
  });

  it("OC-04: protocol 1 closes with 1008 and INCOMPATIBLE_VERSION", async () => {
    const { socket, ticket } = await room(server);
    try {
      const body = await expectProblemClose(server, socket, () => {
        socket.send(JSON.stringify({ ...hello(ticket), protocol: 1 }));
      });
      expect(body.code).toBe("INCOMPATIBLE_VERSION");
    } finally {
      socket.terminate();
    }
  });

  it("OC-04: a frame before hello closes with 1008 and UNAUTHENTICATED", async () => {
    const { socket } = await room(server);
    try {
      const body = await expectProblemClose(server, socket, () => {
        sendClientFrame(server, socket, { t: "ping", nonce: "early" });
      });
      expect(body.code).toBe("UNAUTHENTICATED");
    } finally {
      socket.terminate();
    }
  });

  it("OC-04: an expired ticket closes with 1008 and UNAUTHENTICATED", async () => {
    const { socket, ticket } = await room(server);
    try {
      time.advance(server.config.ticketTtlMs + 1);
      const body = await expectProblemClose(server, socket, () => {
        sendClientFrame(server, socket, hello(ticket));
      });
      expect(body.code).toBe("UNAUTHENTICATED");
    } finally {
      socket.terminate();
    }
  });

  it("OC-04: a removed member closes with 1008 and PERMISSION_DENIED", async () => {
    const owner = await demoSession(server, "ian");
    const { board } = await createBoard(server, owner.token);
    await server.storage.upsertMember(board.boardId, "yuki", "editor");
    const yuki = await demoSession(server, "yuki");
    const ticket = await issueTicket(server, yuki.token, board.boardId);
    await server.storage.removeMember({ boardId: board.boardId, memberId: "yuki" });
    const socket = connect(server, board.boardId);
    await waitOpen(socket);
    try {
      const body = await expectProblemClose(server, socket, () => {
        sendClientFrame(server, socket, hello(ticket.ticket));
      });
      expect(body.code).toBe("PERMISSION_DENIED");
    } finally {
      socket.terminate();
    }
  });

  it("OC-04: an unexpected handler failure closes with 1011 and retryable UNAVAILABLE", async () => {
    const { socket, ticket } = await room(server);
    const spy = vi.spyOn(server.storage, "loadCommits").mockRejectedValue(new Error("boom"));
    try {
      const body = await expectProblemClose(server, socket, () => {
        sendClientFrame(server, socket, hello(ticket));
      });
      expect(body.code).toBe("UNAVAILABLE");
      expect(body.retryable).toBe(true);
    } finally {
      spy.mockRestore();
      socket.terminate();
    }
  });

  it("OC-04: access removal sends role.changed null then closes with 1008", async () => {
    const owner = await demoSession(server, "ian");
    const { board } = await createBoard(server, owner.token);
    await server.storage.upsertMember(board.boardId, "yuki", "editor");
    const yuki = await demoSession(server, "yuki");
    const ticket = await issueTicket(server, yuki.token, board.boardId);
    const socket = connect(server, board.boardId);
    await waitOpen(socket);
    sendClientFrame(server, socket, hello(ticket.ticket));
    await collectUntil(server, socket, (frame) => frame.t === "ready");
    const recorder = recordFrames(server, socket);
    const closed = waitClosed(socket);
    try {
      const removal = await request(
        server,
        "DELETE",
        `/api/v1/boards/${board.boardId}/members/yuki`,
        { token: owner.token },
      );
      expect(removal.status).toBe(200);
      await recorder.waitFor((frames) =>
        frames.some((frame) => frame.t === "role.changed" && frame.role === null),
      );
      expect(await closed).toEqual({ code: 1008, reason: "Access removed" });
    } finally {
      recorder.stop();
      socket.terminate();
    }
  });

  it("OC-04: shutdown closes with 1001 and a going-away reason", async () => {
    const { socket, ticket } = await room(server);
    sendClientFrame(server, socket, hello(ticket));
    await collectUntil(server, socket, (frame) => frame.t === "ready");
    const closed = waitClosed(socket);
    await server.close();
    expect(await closed).toEqual({ code: 1001, reason: "Server shutting down" });
  });

  it("OC-04: an oversized presence error frame stays open and is not retryable", async () => {
    const { socket, ticket } = await room(server);
    try {
      sendClientFrame(server, socket, hello(ticket));
      await collectUntil(server, socket, (frame) => frame.t === "ready");
      sendClientFrame(server, socket, {
        t: "presence.set",
        value: {
          device: "desktop",
          selection: Array.from({ length: 1_000 }, (_, index) => `node-${String(index)}`),
        },
      });
      const frame = await nextFrame(server, socket);
      expect(frame.t).toBe("error");
      const body = (frame as { readonly problem: Problem }).problem;
      expect(body.code).toBe("TOO_LARGE");
      expect(body.retryable).toBe(false);
      expect(socket.readyState).toBe(WebSocket.OPEN);
    } finally {
      socket.terminate();
    }
  });

  it("OC-04: builds valid client frames for the fixtures above", () => {
    expectSchema(server, "clientFrame", hello("ticket"));
  });
});
