import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import type { ClientFrame, Problem, ServerFrame, SubmitFrame } from "@blanco/model";
import type { RunningServer } from "./server.ts";
import {
  ALLOWED_ORIGIN,
  attemptUpgrade,
  closeSocket,
  collectUntil,
  connect,
  createBoard,
  demoSession,
  expectProblem,
  expectReady,
  expectSchema,
  issueTicket,
  manualClock,
  nextFrame,
  recordFrames,
  request,
  sendClientFrame,
  startTestServer,
  testServerFixture,
  tempDatabase,
  waitClosed,
  waitOpen,
} from "./test-support.ts";
import { removeFixtureDirectory } from "./testing/remove-fixture-directory.ts";

const SUBMIT: SubmitFrame = {
  t: "submit",
  txn: {
    boardId: "unused",
    epoch: 1,
    baseSeq: 0,
    id: "txn-1",
    ops: [{ op: "field.set", target: "node", id: "n1", path: ["title"], value: "x" }],
  },
};

function hello(ticket: string): ClientFrame {
  return { t: "hello", ticket, protocol: 2, epoch: 0, since: 0 };
}

interface IsolationFrames {
  readonly a1: readonly ServerFrame["t"][];
  readonly a2: readonly ServerFrame["t"][];
  readonly b: readonly ServerFrame["t"][];
}

async function runIsolation(
  server: RunningServer,
  beforeClose?: () => Promise<void>,
): Promise<IsolationFrames> {
  const session = await demoSession(server, "ian");
  const first = await createBoard(server, session.token, "A");
  const second = await createBoard(server, session.token, "B");
  const firstTicket = await issueTicket(server, session.token, first.board.boardId);
  const secondTicket = await issueTicket(server, session.token, first.board.boardId);
  const secondBoardTicket = await issueTicket(server, session.token, second.board.boardId);
  const a1 = connect(server, first.board.boardId);
  const a2 = connect(server, first.board.boardId);
  const b = connect(server, second.board.boardId);
  const recorders: ReturnType<typeof recordFrames>[] = [];
  try {
    for (const [socket, ticket] of [
      [a1, firstTicket],
      [a2, secondTicket],
      [b, secondBoardTicket],
    ] as const) {
      await waitOpen(socket);
      sendClientFrame(server, socket, hello(ticket.ticket));
      await expectReady(server, socket);
    }
    const a1Rec = recordFrames(server, a1);
    const a2Rec = recordFrames(server, a2);
    const bRec = recordFrames(server, b);
    recorders.push(a1Rec, a2Rec, bRec);
    sendClientFrame(server, a1, {
      ...SUBMIT,
      txn: { ...SUBMIT.txn, boardId: first.board.boardId },
    });
    await a1Rec.waitFor((frames) => frames.some((frame) => frame.t === "reject"));
    const pongs = (frames: readonly ServerFrame[]): number =>
      frames.filter((frame) => frame.t === "pong").length;
    for (const [socket, nonce] of [
      [a1, "a1-1"],
      [a2, "a2-1"],
      [b, "b-1"],
    ] as const)
      sendClientFrame(server, socket, { t: "ping", nonce });
    await Promise.all([
      a1Rec.waitFor((frames) => pongs(frames) >= 1),
      a2Rec.waitFor((frames) => pongs(frames) >= 1),
      bRec.waitFor((frames) => pongs(frames) >= 1),
    ]);
    for (const [socket, nonce] of [
      [a1, "a1-2"],
      [a2, "a2-2"],
      [b, "b-2"],
    ] as const)
      sendClientFrame(server, socket, { t: "ping", nonce });
    await Promise.all([
      a1Rec.waitFor((frames) => pongs(frames) >= 2),
      a2Rec.waitFor((frames) => pongs(frames) >= 2),
      bRec.waitFor((frames) => pongs(frames) >= 2),
    ]);
    await beforeClose?.();
    await server.close();
    await Promise.all([waitClosed(a1), waitClosed(a2), waitClosed(b)]);
    return {
      a1: a1Rec.frames.map((frame) => frame.t),
      a2: a2Rec.frames.map((frame) => frame.t),
      b: bRec.frames.map((frame) => frame.t),
    };
  } finally {
    for (const recorder of recorders) recorder.stop();
    await closeSocket(a1);
    await closeSocket(a2);
    await closeSocket(b);
  }
}

describe("TASK-49 demo server skeleton", () => {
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

  it("B-01: health reports status only", async () => {
    const result = await request(server, "GET", "/api/v1/health");
    expect(result.status).toBe(200);
    expectSchema(server, "health", result.body);
    expect(result.body).toEqual({ status: "ok" });
  });

  it("B-01: demo identities issue tokens only when the flag is on", async () => {
    const session = await demoSession(server, "ian");
    expect(session.actor).toEqual({ id: "ian", name: "Ian" });
    expect(session.token.length).toBeGreaterThan(0);
    expect(session.expiresAt).toBeGreaterThan(time.clock.now());

    const unknown = await request(server, "POST", "/api/v1/demo/sessions", {
      body: { identity: "nobody" },
    });
    expect(unknown.status).toBe(404);
    expect(expectProblem(server, unknown.body).code).toBe("NOT_FOUND");

    const disabled = await startTestServer({ config: { demoIdentityEnabled: false } });
    try {
      const refused = await request(disabled, "POST", "/api/v1/demo/sessions", {
        body: { identity: "ian" },
      });
      expect(refused.status).toBe(404);
      expect(expectProblem(disabled, refused.body).code).toBe("NOT_FOUND");
    } finally {
      await disabled.close();
    }
  });

  it("B-01: board creation is idempotent for one key and conflicts for another body", async () => {
    const session = await demoSession(server, "ian");
    const first = await createBoard(server, session.token, "One", "same-key");
    const second = await createBoard(server, session.token, "One", "same-key");
    expect(second.board).toEqual(first.board);

    const conflict = await request(server, "POST", "/api/v1/boards", {
      token: session.token,
      body: { title: "Two" },
      headers: { "idempotency-key": "same-key" },
    });
    expect(conflict.status).toBe(409);
    expect(expectProblem(server, conflict.body).code).toBe("ID_REUSE");

    const other = await createBoard(server, session.token, "One", "other-key");
    expect(other.board.boardId).not.toBe(first.board.boardId);
  });

  it("A-05: every board route checks membership and reports the caller's role", async () => {
    const owner = await demoSession(server, "ian");
    const { board } = await createBoard(server, owner.token, "Roles");
    await server.storage.upsertMember(board.boardId, "yuki", "editor");
    await server.storage.upsertMember(board.boardId, "viewer", "viewer");
    await server.storage.upsertMember(board.boardId, "commenter", "commenter");

    for (const [identity, role] of [
      ["ian", "owner"],
      ["yuki", "editor"],
      ["viewer", "viewer"],
      ["commenter", "commenter"],
    ] as const) {
      const session = await demoSession(server, identity);
      const read = await request(server, "GET", `/api/v1/boards/${board.boardId}`, {
        token: session.token,
      });
      expect(read.status).toBe(200);
      expectSchema(server, "board", read.body);
      expect((read.body as { role: string }).role).toBe(role);

      const ticket = await issueTicket(server, session.token, board.boardId);
      expect(ticket.role).toBe(role);
    }

    const outsider = await demoSession(server, "viewer");
    const privateBoard = await createBoard(server, owner.token, "Private");
    const deniedRead = await request(
      server,
      "GET",
      `/api/v1/boards/${privateBoard.board.boardId}`,
      {
        token: outsider.token,
      },
    );
    expect(deniedRead.status).toBe(404);
    expect(expectProblem(server, deniedRead.body).code).toBe("NOT_FOUND");

    const deniedTicket = await request(
      server,
      "POST",
      `/api/v1/boards/${privateBoard.board.boardId}/sessions`,
      { token: outsider.token },
    );
    expect(deniedTicket.status).toBe(404);
    expect(expectProblem(server, deniedTicket.body).code).toBe("NOT_FOUND");

    const anonymous = await request(server, "GET", `/api/v1/boards/${board.boardId}`);
    expect(anonymous.status).toBe(401);
    expect(expectProblem(server, anonymous.body).code).toBe("UNAUTHENTICATED");

    const invalid = await request(server, "GET", `/api/v1/boards/${board.boardId}`, {
      token: "not-a-token",
    });
    expect(invalid.status).toBe(401);
    expect(expectProblem(server, invalid.body).code).toBe("UNAUTHENTICATED");
  });

  it("arch p22: the Origin allowlist covers HTTP and the upgrade", async () => {
    const bad = await request(server, "GET", "/api/v1/health", { origin: "http://evil.example" });
    expect(bad.status).toBe(403);
    expect(expectProblem(server, bad.body).code).toBe("PERMISSION_DENIED");

    const session = await demoSession(server, "ian");
    const { board } = await createBoard(server, session.token);
    const rejected = await attemptUpgrade(server, board.boardId, "http://evil.example");
    expect(rejected.status).toBe(403);
    expect(expectProblem(server, JSON.parse(rejected.body)).code).toBe("PERMISSION_DENIED");
  });

  it("A-05: a ticket is single use and expires on the injected clock", async () => {
    const session = await demoSession(server, "ian");
    const { board } = await createBoard(server, session.token);

    const first = await issueTicket(server, session.token, board.boardId);
    const socket = connect(server, board.boardId);
    try {
      await waitOpen(socket);
      sendClientFrame(server, socket, hello(first.ticket));
      const ready = await expectReady(server, socket);
      expect(ready.epoch).toBe(1);
      expect(ready.seq).toBe(0);
    } finally {
      await closeSocket(socket);
    }

    const reused = connect(server, board.boardId);
    try {
      await waitOpen(reused);
      sendClientFrame(server, reused, hello(first.ticket));
      const frame = await nextFrame(server, reused);
      expect(frame.t).toBe("error");
      expect((frame as { problem: Problem }).problem.code).toBe("UNAUTHENTICATED");
      await waitClosed(reused);
    } finally {
      await closeSocket(reused);
    }

    const expiring = await issueTicket(server, session.token, board.boardId);
    time.advance(server.config.ticketTtlMs + 1);
    const expired = connect(server, board.boardId);
    try {
      await waitOpen(expired);
      sendClientFrame(server, expired, hello(expiring.ticket));
      const frame = await nextFrame(server, expired);
      expect(frame.t).toBe("error");
      expect((frame as { problem: Problem }).problem.code).toBe("UNAUTHENTICATED");
      await waitClosed(expired);
    } finally {
      await closeSocket(expired);
    }
  });

  it("A-05: a ticket for another board and a missing hello are refused", async () => {
    const session = await demoSession(server, "ian");
    const first = await createBoard(server, session.token, "First");
    const second = await createBoard(server, session.token, "Second");
    const otherTicket = await issueTicket(server, session.token, second.board.boardId);

    const wrongBoard = connect(server, first.board.boardId);
    try {
      await waitOpen(wrongBoard);
      sendClientFrame(server, wrongBoard, hello(otherTicket.ticket));
      const frame = await nextFrame(server, wrongBoard);
      expect(frame.t).toBe("error");
      expect((frame as { problem: Problem }).problem.code).toBe("UNAUTHENTICATED");
      await waitClosed(wrongBoard);
    } finally {
      await closeSocket(wrongBoard);
    }

    const noHello = connect(server, first.board.boardId);
    try {
      await waitOpen(noHello);
      sendClientFrame(server, noHello, { t: "ping", nonce: "n" });
      const frame = await nextFrame(server, noHello);
      expect(frame.t).toBe("error");
      expect((frame as { problem: Problem }).problem.code).toBe("UNAUTHENTICATED");
      await waitClosed(noHello);
    } finally {
      await closeSocket(noHello);
    }
  });

  it("B-02: a socket for board A never receives a frame for board B", async () => {
    const frames = await runIsolation(server);
    expect(frames.a1).toEqual(["reject", "pong", "pong"]);
    expect(frames.a2).toEqual(["pong", "pong"]);
    expect(frames.b).toEqual(["pong", "pong"]);
  });

  it("B-02: catches a timer-deferred cross-room rejection", async () => {
    const send = Reflect.get<WebSocket, "send">(WebSocket.prototype, "send");
    let rejectFrame: string | undefined;
    let delivered!: () => void;
    const leaked = new Promise<void>((resolve) => {
      delivered = resolve;
    });
    const transport = vi.spyOn(WebSocket.prototype, "send").mockImplementation(function (
      this: WebSocket,
      data,
      options,
      callback,
    ) {
      send.call(this, data, options, callback);
      if (typeof data !== "string") return;
      const frame = JSON.parse(data) as { t?: string; nonce?: string };
      if (frame.t === "reject") rejectFrame = data;
      if (frame.t === "pong" && frame.nonce === "b-2" && rejectFrame !== undefined) {
        const deferred = rejectFrame;
        setTimeout(() => {
          send.call(this, deferred, {}, () => {
            delivered();
          });
        }, 10);
      }
    });
    try {
      const frames = await runIsolation(server, () => leaked);
      expect(frames.a2).toEqual(["pong", "pong"]);
      expect(frames.b).toEqual(["pong", "pong", "reject"]);
    } finally {
      transport.mockRestore();
    }
  });

  it("S2: an invalid submit is rejected and never acknowledged", async () => {
    const session = await demoSession(server, "ian");
    const { board } = await createBoard(server, session.token);
    const ticket = await issueTicket(server, session.token, board.boardId);
    const socket = connect(server, board.boardId);
    try {
      await waitOpen(socket);
      sendClientFrame(server, socket, hello(ticket.ticket));
      await expectReady(server, socket);
      sendClientFrame(server, socket, {
        ...SUBMIT,
        txn: { ...SUBMIT.txn, boardId: board.boardId },
      });
      sendClientFrame(server, socket, { t: "ping", nonce: "after-submit" });
      const frames = await collectUntil(server, socket, (frame) => frame.t === "pong");
      expect(frames.map((frame) => frame.t)).toEqual(["reject", "pong"]);
      const reject = frames[0] as { readonly txnId: string; readonly problem: Problem };
      expect(reject.txnId).toBe("txn-1");
      expect(reject.problem.code).toBe("NOT_FOUND");
    } finally {
      await closeSocket(socket);
    }
  });

  it("arch p18: an invalid frame closes with a registry problem", async () => {
    const session = await demoSession(server, "ian");
    const { board } = await createBoard(server, session.token);
    const socket = connect(server, board.boardId);
    try {
      await waitOpen(socket);
      socket.send("not json");
      const frame = await nextFrame(server, socket);
      expect(frame.t).toBe("error");
      expect((frame as { problem: Problem }).problem.code).toBe("VALIDATION");
      await waitClosed(socket);
    } finally {
      await closeSocket(socket);
    }
  });

  it("B-01: the draft schemas reject malformed bodies", async () => {
    expect(server.validators.validate("createBoardRequest", {}).ok).toBe(false);
    expect(server.validators.validate("health", { status: "bad" }).ok).toBe(false);
    expect(server.validators.validate("clientFrame", { t: "nope" }).ok).toBe(false);

    const session = await demoSession(server, "ian");
    const invalid = await request(server, "POST", "/api/v1/boards", {
      token: session.token,
      body: { title: "" },
      headers: { "idempotency-key": "bad-body" },
    });
    expect(invalid.status).toBe(400);
    expect(expectProblem(server, invalid.body).code).toBe("VALIDATION");
  });

  it("Operations: graceful shutdown closes open sockets", async () => {
    const session = await demoSession(server, "ian");
    const { board } = await createBoard(server, session.token);
    const ticket = await issueTicket(server, session.token, board.boardId);
    const socket = connect(server, board.boardId);
    try {
      await waitOpen(socket);
      sendClientFrame(server, socket, hello(ticket.ticket));
      await expectReady(server, socket);
      const closed = waitClosed(socket);
      await server.close();
      expect((await closed).code).toBe(1001);
    } finally {
      await closeSocket(socket);
    }
  });

  it("B-04: a restart keeps boards in the same PGlite directory", async () => {
    const directory = await tempDatabase();
    const config = {
      databaseUrl: directory,
      allowedOrigins: [ALLOWED_ORIGIN],
      demoIdentityEnabled: true,
      ticketTtlMs: 60_000,
      tokenTtlMs: 60_000,
    };
    const first = await startTestServer({ config });
    const boardId = await (async () => {
      try {
        const session = await demoSession(first, "ian");
        const created = await createBoard(first, session.token, "Persisted");
        return created.board.boardId;
      } finally {
        await first.close();
      }
    })();

    const second = await startTestServer({ config });
    try {
      const session = await demoSession(second, "ian");
      const read = await request(second, "GET", `/api/v1/boards/${boardId}`, {
        token: session.token,
      });
      expect(read.status).toBe(200);
      expectSchema(second, "board", read.body);
      expect((read.body as { title: string }).title).toBe("Persisted");
      expect((read.body as { role: string }).role).toBe("owner");
    } finally {
      await second.close();
      await removeFixtureDirectory(directory);
    }
  });
});
