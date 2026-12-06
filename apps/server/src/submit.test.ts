import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFile, rm } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { PGlite } from "@electric-sql/pglite";
import { applyOps, canonicalJson, sha256Utf8 } from "@blanco/model";
import { coreShapes } from "@blanco/rules";
import { kanbanShapes } from "@blanco/plugin-kanban/rules";
import type { ClientFrame, Problem, Scene, ServerFrame, SubmitOp, SubmitTxn } from "@blanco/model";
import type { RunningServer } from "./server.ts";
import { PgliteStorage } from "./storage.ts";
import {
  closeSocket,
  connect,
  createBoard,
  demoSession,
  expectReady,
  issueTicket,
  recordFrames,
  sendClientFrame,
  startTestServer,
  tempDatabase,
  waitClosed,
  waitOpen,
  withCommit,
  withGetBoard,
  withoutActivityNotices,
} from "./test-support.ts";

const rect = coreShapes.find(({ type }) => type === "core.rect");
if (!rect) throw new Error("Missing core rectangle");
const defaults = rect.defaults();

function node(id: string, parentId: string | null = null, order = "h") {
  return { ...defaults, id, type: "core.rect", v: 1, parentId, order, assetIds: [] };
}

function hello(ticket: string, epoch = 0, since = 0): ClientFrame {
  return { t: "hello", ticket, protocol: 2, epoch, since };
}

async function openEditor(server: RunningServer, boardId: string, ticket: string) {
  const socket = connect(server, boardId);
  await waitOpen(socket);
  sendClientFrame(server, socket, hello(ticket));
  await expectReady(server, socket);
  return socket;
}

async function board(server: RunningServer, title = "Submit") {
  const session = await demoSession(server, "ian");
  const created = await createBoard(server, session.token, title);
  const ticket = await issueTicket(server, session.token, created.board.boardId);
  const socket = await openEditor(server, created.board.boardId, ticket.ticket);
  return { session, boardId: created.board.boardId, socket };
}

function addTxn(boardId: string, id: string, nodeId: string, baseSeq = 0): SubmitTxn {
  return {
    boardId,
    epoch: 1,
    baseSeq,
    id,
    ops: [{ op: "node.add", node: node(nodeId) }],
  };
}

function kanbanNode(type: string, id: string, parentId: string | null, order = "h") {
  const shape = kanbanShapes.find((candidate) => candidate.type === type);
  if (!shape) throw new Error(`Missing ${type}`);
  return {
    ...shape.defaults(),
    id,
    type,
    v: 1,
    parentId,
    order,
    assetIds: [],
  };
}

async function submit(server: RunningServer, socket: ReturnType<typeof connect>, txn: SubmitTxn) {
  const recorder = recordFrames(server, socket);
  try {
    sendClientFrame(server, socket, { t: "submit", txn });
    await recorder.waitFor((frames) =>
      frames.some((frame) => frame.t === "ack" || frame.t === "reject"),
    );
    return { frames: withoutActivityNotices(recorder.frames) };
  } finally {
    recorder.stop();
  }
}

function types(frames: readonly ServerFrame[]): string[] {
  return frames.map((frame) => frame.t);
}

describe("S2 submit pipeline", () => {
  let server: RunningServer;

  let startup: Promise<RunningServer>;
  async function openServer(options?: Parameters<typeof startTestServer>[0]): Promise<void> {
    startup = startTestServer(options);
    server = await startup;
  }

  beforeEach(() => openServer());

  afterEach(async () => {
    // Startup can complete after Vitest has timed out the setup hook.
    const started = await startup.catch(() => undefined);
    await started?.close();
  });

  it("hard rule 9: the same submit twice commits once and replays the ack", async () => {
    const { boardId, socket } = await board(server);
    const txn = addTxn(boardId, "txn-1", "n1");
    try {
      const first = await submit(server, socket, txn);
      expect(types(first.frames)).toEqual(["commit", "ack"]);
      const ack = first.frames.find((frame) => frame.t === "ack");
      expect(ack).toMatchObject({ t: "ack", txnId: "txn-1", epoch: 1, seq: 1, outcome: "applied" });
      const second = await submit(server, socket, txn);
      expect(types(second.frames)).toEqual(["ack"]);
      expect(second.frames[0]).toEqual(ack);
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(1);
      expect((await server.storage.getReceipt(boardId, "txn-1"))?.accepted).toBe(true);
    } finally {
      await closeSocket(socket);
    }
  });

  it("hard rule 9: a concurrent retry waits for the lock and replays the winner", async () => {
    const entered = signal();
    const release = signal();
    const duplicateArrived = signal();
    const base = new PgliteStorage("memory://");
    let watchDuplicate = false;
    const storage = {
      ...withCommit(base, async (input) => {
        if (input.txnId === "txn-1") {
          entered.resolve();
          await release.promise;
        }
        return base.commit(input);
      }),
      getMember(id: string, actor: string) {
        if (watchDuplicate) {
          watchDuplicate = false;
          duplicateArrived.resolve();
        }
        return base.getMember(id, actor);
      },
    };
    await server.close();
    await openServer({ storage });
    const { boardId, socket } = await board(server);
    const session = await demoSession(server, "ian");
    const ticket = await issueTicket(server, session.token, boardId);
    const secondSocket = await openEditor(server, boardId, ticket.ticket);
    const txn = addTxn(boardId, "txn-1", "n1");
    try {
      const first = submit(server, socket, txn);
      await entered.promise;
      watchDuplicate = true;
      const retry = submit(server, secondSocket, txn);
      await duplicateArrived.promise;
      release.resolve();
      const [one, two] = await Promise.all([first, retry]);
      expect(types(one.frames)).toEqual(["commit", "ack"]);
      expect(types(two.frames)).toEqual(["commit", "ack"]);
      expect(two.frames[1]).toEqual(one.frames[1]);
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(1);
      expect((await server.storage.getReceipt(boardId, txn.id))?.result).toEqual(one.frames[1]);
    } finally {
      release.resolve();
      await closeSocket(socket);
      await closeSocket(secondSocket);
    }
  });
  it("rejects non-members and viewers before any effect", async () => {
    const { boardId } = await board(server);
    await server.storage.upsertMember(boardId, "viewer", "viewer");
    const viewer = await demoSession(server, "viewer");
    const viewerTicket = await issueTicket(server, viewer.token, boardId);
    const viewerSocket = await openEditor(server, boardId, viewerTicket.ticket);
    try {
      const recorder = recordFrames(server, viewerSocket);
      sendClientFrame(server, viewerSocket, {
        t: "submit",
        txn: addTxn(boardId, "viewer-txn", "n1"),
      });
      await recorder.waitFor((frames) => frames.some((frame) => frame.t === "reject"));
      const reject = recorder.frames.find((frame) => frame.t === "reject");
      expect((reject as { problem: Problem }).problem.code).toBe("PERMISSION_DENIED");
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(0);
      expect(await server.storage.getReceipt(boardId, "viewer-txn")).toBeUndefined();
    } finally {
      await closeSocket(viewerSocket);
    }
  });

  it("TASK-91 hard rule 9 T-03: a demoted editor's identical resend replays the stored ack", async () => {
    const { boardId, socket } = await board(server);
    const txn = addTxn(boardId, "demoted-resend", "n1");
    try {
      const first = await submit(server, socket, txn);
      const ack = first.frames.find((frame) => frame.t === "ack");
      expect(ack).toMatchObject({ t: "ack", txnId: "demoted-resend", seq: 1 });
      await server.storage.upsertMember(boardId, "ian", "viewer");

      const replay = await submit(server, socket, txn);
      expect(types(replay.frames)).toEqual(["ack"]);
      expect(replay.frames[0]).toEqual(ack);
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(1);

      const changed = await submit(server, socket, {
        ...txn,
        ops: [{ op: "node.add", node: node("different") }],
      });
      expect(types(changed.frames)).toEqual(["reject"]);
      expect((changed.frames[0] as { problem: Problem }).problem.code).toBe("ID_REUSE");

      const fresh = await submit(server, socket, addTxn(boardId, "viewer-new", "n2", 1));
      expect(types(fresh.frames)).toEqual(["reject"]);
      expect((fresh.frames[0] as { problem: Problem }).problem.code).toBe("PERMISSION_DENIED");
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(1);
    } finally {
      await closeSocket(socket);
    }
  });

  it("TASK-91 hard rule 9 T-03: a removed member's resend never reads a receipt", async () => {
    const base = new PgliteStorage("memory://");
    let receiptReads = 0;
    const storage = {
      ...withCommit(base, (input) => base.commit(input)),
      async getReceipt(boardId: string, txnId: string) {
        receiptReads += 1;
        return base.getReceipt(boardId, txnId);
      },
    };
    await server.close();
    await openServer({ storage });
    const owner = await demoSession(server, "ian");
    const created = await createBoard(server, owner.token, "Removed resend");
    const boardId = created.board.boardId;
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const yuki = await demoSession(server, "yuki");
    const ticket = await issueTicket(server, yuki.token, boardId);
    const socket = await openEditor(server, boardId, ticket.ticket);
    const txn = addTxn(boardId, "removed-resend", "n1");
    try {
      expect(types((await submit(server, socket, txn)).frames)).toEqual(["commit", "ack"]);
      const removed = await server.storage.removeMember({ boardId, memberId: "yuki" });
      expect(removed.kind).toBe("removed");
      receiptReads = 0;
      const retry = await submit(server, socket, txn);
      expect(types(retry.frames)).toEqual(["reject"]);
      expect((retry.frames[0] as { problem: Problem }).problem.code).toBe("PERMISSION_DENIED");
      expect(receiptReads).toBe(0);
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(1);
    } finally {
      await closeSocket(socket);
    }
  });

  it("rejects baseSeq ahead of head and a wrong epoch", async () => {
    const { boardId, socket } = await board(server);
    try {
      const ahead = { ...addTxn(boardId, "ahead", "n1", 5) };
      const first = await submit(server, socket, ahead);
      expect(types(first.frames)).toEqual(["reject"]);
      expect((first.frames[0] as { problem: Problem }).problem.code).toBe("CONFLICT");
      const wrong = { ...addTxn(boardId, "wrong-epoch", "n2"), epoch: 2 };
      const second = await submit(server, socket, wrong);
      expect(types(second.frames)).toEqual(["reject"]);
      expect((second.frames[0] as { problem: Problem }).problem.code).toBe("STALE_EPOCH");
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(0);
    } finally {
      await closeSocket(socket);
    }
  });

  it("rejects a raw field.set that breaks a kanban domain rule", async () => {
    const { boardId, socket } = await board(server, "Kanban");
    const boardNode = kanbanNode("blanco.kanban.board", "kb", null);
    const column = kanbanNode("blanco.kanban.column", "col", "kb");
    column.props = { wipLimit: 1 };
    const card = kanbanNode("blanco.kanban.card", "card", "col");
    try {
      const setup = await submit(server, socket, {
        boardId,
        epoch: 1,
        baseSeq: 0,
        id: "kanban-setup",
        ops: [
          { op: "node.add", node: boardNode },
          { op: "node.add", node: column },
          { op: "node.add", node: card },
        ],
      });
      expect(types(setup.frames)).toEqual(["commit", "ack"]);
      const bad = await submit(server, socket, {
        boardId,
        epoch: 1,
        baseSeq: 1,
        id: "kanban-bad",
        ops: [{ op: "field.set", target: "node", id: "col", path: ["wipLimit"], value: 0 }],
      });
      expect(types(bad.frames)).toEqual(["reject"]);
      const problem = (bad.frames[0] as { problem: Problem }).problem;
      expect(problem.code).toBe("RULE_VIOLATION");
      expect(problem.retryable).toBe(false);
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(1);
    } finally {
      await closeSocket(socket);
    }
  });

  it("does not acknowledge or broadcast until the database commit is released", async () => {
    const entered = signal();
    const release = signal();
    const { session, boardId, socket } = await board(server);
    const ticket = await issueTicket(server, session.token, boardId);
    const other = await openEditor(server, boardId, ticket.ticket);
    const sender = recordFrames(server, socket);
    const observer = recordFrames(server, other);
    const transaction = Reflect.get<PGlite, "transaction">(PGlite.prototype, "transaction");
    const spy = vi.spyOn(PGlite.prototype, "transaction").mockImplementationOnce(function (
      this: PGlite,
      run,
    ) {
      return transaction.call(this, async (tx) => {
        const result = await run(tx);
        entered.resolve();
        await release.promise;
        return result;
      });
    });
    try {
      sendClientFrame(server, socket, {
        t: "submit",
        txn: addTxn(boardId, "durable", "n1"),
      });
      await entered.promise;
      sendClientFrame(server, other, { t: "ping", nonce: "held" });
      await observer.waitFor((frames) => frames.some((frame) => frame.t === "pong"));
      expect(types(sender.frames)).toEqual([]);
      expect(types(observer.frames)).toEqual(["pong"]);
      release.resolve();
      await sender.waitFor((frames) => frames.some((frame) => frame.t === "ack"));
      await observer.waitFor((frames) => frames.some((frame) => frame.t === "commit"));
      expect(types(withoutActivityNotices(sender.frames))).toEqual(["commit", "ack"]);
      expect(types(withoutActivityNotices(observer.frames))).toEqual(["pong", "commit"]);
      expect((await server.storage.getReceipt(boardId, "durable"))?.accepted).toBe(true);
    } finally {
      release.resolve();
      spy.mockRestore();
      sender.stop();
      observer.stop();
      await closeSocket(socket);
      await closeSocket(other);
    }
  });

  it("a failed write rejects retryably and leaves the board unchanged", async () => {
    const storage = new PgliteStorage("memory://");
    let fail = true;
    const faulty = withCommit(storage, async (input) => {
      if (fail) throw new Error("write failed");
      return storage.commit(input);
    });
    const faultyServer = await startTestServer({ storage: faulty });
    try {
      const session = await demoSession(faultyServer, "ian");
      const created = await createBoard(faultyServer, session.token, "Faulty");
      const ticket = await issueTicket(faultyServer, session.token, created.board.boardId);
      const socket = await openEditor(faultyServer, created.board.boardId, ticket.ticket);
      try {
        const failed = await submit(
          faultyServer,
          socket,
          addTxn(created.board.boardId, "failed", "n1"),
        );
        expect(types(failed.frames)).toEqual(["reject"]);
        const problem = (failed.frames[0] as { problem: Problem }).problem;
        expect(problem.code).toBe("UNAVAILABLE");
        expect(problem.retryable).toBe(true);
        expect(await faultyServer.storage.loadCommits(created.board.boardId, 1)).toHaveLength(0);
        expect(
          await faultyServer.storage.getReceipt(created.board.boardId, "failed"),
        ).toBeUndefined();
        expect((await faultyServer.storage.getBoard(created.board.boardId))?.head).toBe(0);
        fail = false;
        const retry = await submit(
          faultyServer,
          socket,
          addTxn(created.board.boardId, "retry", "n1"),
        );
        expect(types(retry.frames)).toEqual(["commit", "ack"]);
      } finally {
        await closeSocket(socket);
      }
    } finally {
      await faultyServer.close();
    }
  });

  it("hard rule 9: restart replays the original receipt for a known-shape submit", async () => {
    const directory = await tempDatabase();
    const first = await startTestServer({ config: { databaseUrl: directory } });
    let boardId: string | undefined;
    let ack: ServerFrame | undefined;
    try {
      const session = await demoSession(first, "ian");
      const created = await createBoard(first, session.token, "Round trip");
      boardId = created.board.boardId;
      const ticket = await issueTicket(first, session.token, boardId);
      const socket = await openEditor(first, boardId, ticket.ticket);
      const unknown = {
        ...node("n1"),
        texts: { ...defaults.texts, future: "keep me" },
      };
      const recorder = recordFrames(first, socket);
      sendClientFrame(first, socket, {
        t: "submit",
        txn: {
          boardId,
          epoch: 1,
          baseSeq: 0,
          id: "unknown",
          ops: [{ op: "node.add", node: unknown }],
        },
      });
      await recorder.waitFor((frames) => frames.some((frame) => frame.t === "ack"));
      const durableFrames = withoutActivityNotices(recorder.frames);
      expect(types(durableFrames)).toEqual(["commit", "ack"]);
      ack = durableFrames[1];
      recorder.stop();
      await closeSocket(socket);
    } finally {
      await first.close();
    }
    const second = await startTestServer({ config: { databaseUrl: directory } });
    try {
      const session = await demoSession(second, "ian");
      const ticket = await issueTicket(second, session.token, boardId);
      const socket = connect(second, boardId);
      await waitOpen(socket);
      const recorder = recordFrames(second, socket);
      sendClientFrame(second, socket, {
        t: "hello",
        ticket: ticket.ticket,
        protocol: 2,
        epoch: 1,
        since: 0,
      });
      await recorder.waitFor((frames) => frames.some((frame) => frame.t === "ready"));
      const commit = recorder.frames.find((frame) => frame.t === "commit");
      if (!commit) throw new Error("Missing replayed commit");
      expect(commit.ops[0]).toMatchObject({
        op: "node.add",
        node: {
          texts: { ...defaults.texts, future: "keep me" },
        },
      });
      recorder.stop();
      const replay = await submit(second, socket, {
        boardId,
        epoch: 1,
        baseSeq: 0,
        id: "unknown",
        ops: [
          {
            op: "node.add",
            node: { ...node("n1"), texts: { ...defaults.texts, future: "keep me" } },
          },
        ],
      });
      expect(types(replay.frames)).toEqual(["ack"]);
      expect(replay.frames[0]).toEqual(ack);
      expect(await second.storage.loadCommits(boardId, 1)).toHaveLength(1);
      await closeSocket(socket);
    } finally {
      await second.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("hard rule 9: different content or another actor under the same id is ID_REUSE", async () => {
    const { boardId, socket } = await board(server);
    try {
      const first = await submit(server, socket, addTxn(boardId, "reuse", "n1"));
      expect(types(first.frames)).toEqual(["commit", "ack"]);
      const different = await submit(server, socket, {
        ...addTxn(boardId, "reuse", "n2"),
        baseSeq: 1,
      });
      expect(types(different.frames)).toEqual(["reject"]);
      expect((different.frames[0] as { problem: Problem }).problem.code).toBe("ID_REUSE");
      await server.storage.upsertMember(boardId, "yuki", "editor");
      const yuki = await demoSession(server, "yuki");
      const ticket = await issueTicket(server, yuki.token, boardId);
      const yukiSocket = await openEditor(server, boardId, ticket.ticket);
      try {
        const otherActor = await submit(server, yukiSocket, addTxn(boardId, "reuse", "n1"));
        expect(types(otherActor.frames)).toEqual(["reject"]);
        expect((otherActor.frames[0] as { problem: Problem }).problem.code).toBe("ID_REUSE");
      } finally {
        await closeSocket(yukiSocket);
      }
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(1);
    } finally {
      await closeSocket(socket);
    }
  });

  it("ordering: two editors see the same contiguous sequence", async () => {
    const { boardId, socket } = await board(server);
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const yuki = await demoSession(server, "yuki");
    const ticket = await issueTicket(server, yuki.token, boardId);
    const other = await openEditor(server, boardId, ticket.ticket);
    const a = recordFrames(server, socket);
    const b = recordFrames(server, other);
    try {
      sendClientFrame(server, socket, {
        t: "submit",
        txn: addTxn(boardId, "order-a", "a"),
      });
      sendClientFrame(server, other, {
        t: "submit",
        txn: addTxn(boardId, "order-b", "b"),
      });
      await a.waitFor((frames) => frames.filter((frame) => frame.t === "commit").length >= 2);
      await b.waitFor((frames) => frames.filter((frame) => frame.t === "commit").length >= 2);
      const seqs = (frames: readonly ServerFrame[]) =>
        frames
          .filter((frame) => frame.t === "commit")
          .map((frame) => (frame as { seq: number }).seq);
      expect(seqs(a.frames)).toEqual([1, 2]);
      expect(seqs(b.frames)).toEqual([1, 2]);
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(2);
    } finally {
      a.stop();
      b.stop();
      await closeSocket(socket);
      await closeSocket(other);
    }
  });

  it("C-05: a tombstoned object cannot be resurrected", async () => {
    const { boardId, socket } = await board(server);
    try {
      await submit(server, socket, addTxn(boardId, "add", "gone"));
      await submit(server, socket, {
        boardId,
        epoch: 1,
        baseSeq: 1,
        id: "remove",
        ops: [{ op: "node.remove", id: "gone" }],
      });
      const resurrect = await submit(server, socket, {
        ...addTxn(boardId, "resurrect", "gone"),
        baseSeq: 2,
      });
      expect(types(resurrect.frames)).toEqual(["reject"]);
      expect((resurrect.frames[0] as { problem: Problem }).problem.code).toBe("DELETED");
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(2);
      expect((await server.storage.getReceipt(boardId, "resurrect"))?.accepted).toBe(false);
    } finally {
      await closeSocket(socket);
    }
  });

  it("arch p18: 101 operations are refused before any effect", async () => {
    const { boardId, socket } = await board(server);
    const recorder = recordFrames(server, socket);
    try {
      const ops = Array.from({ length: 101 }, (_, index) => ({
        op: "field.set" as const,
        target: "node" as const,
        id: "n1",
        path: ["value"],
        value: index,
      }));
      socket.send(
        JSON.stringify({
          t: "submit",
          txn: { boardId, epoch: 1, baseSeq: 0, id: "too-many", ops },
        }),
      );
      await recorder.waitFor((frames) => frames.some((frame) => frame.t === "error"));
      const error = recorder.frames.find((frame) => frame.t === "error");
      expect((error as { problem: Problem }).problem.code).toBe("VALIDATION");
      await waitClosed(socket);
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(0);
    } finally {
      recorder.stop();
      await closeSocket(socket);
    }
  });

  it("welcome advertises the S3 and S4 capabilities", async () => {
    const session = await demoSession(server, "ian");
    const created = await createBoard(server, session.token);
    const ticket = await issueTicket(server, session.token, created.board.boardId);
    const socket = connect(server, created.board.boardId);
    await waitOpen(socket);
    const recorder = recordFrames(server, socket);
    try {
      sendClientFrame(server, socket, hello(ticket.ticket));
      await recorder.waitFor((frames) => frames.some((frame) => frame.t === "ready"));
      const welcome = recorder.frames.find((frame) => frame.t === "welcome");
      expect(welcome).toMatchObject({
        t: "welcome",
        role: "owner",
        engine: "yjs-v1",
        capabilities: [
          "offlineQueue",
          "history",
          "richTextMerge",
          "presence",
          "assets",
          "comments",
          "export",
        ],
      });
    } finally {
      recorder.stop();
      await closeSocket(socket);
    }
  });

  it("hard rule 9: a non-retryable reject is replayed and a different digest is ID_REUSE", async () => {
    const { boardId, socket } = await board(server);
    try {
      const bad = {
        boardId,
        epoch: 1,
        baseSeq: 0,
        id: "rejected",
        ops: [
          {
            op: "field.set" as const,
            target: "node" as const,
            id: "missing",
            path: ["x"],
            value: 1,
          },
        ],
      };
      const first = await submit(server, socket, bad);
      expect(types(first.frames)).toEqual(["reject"]);
      const problem = (first.frames[0] as { problem: Problem }).problem;
      expect(problem.retryable).toBe(false);
      const replay = await submit(server, socket, bad);
      expect(types(replay.frames)).toEqual(["reject"]);
      expect((replay.frames[0] as { problem: Problem }).problem).toEqual(problem);
      const different = await submit(server, socket, {
        ...bad,
        ops: [{ op: "field.set", target: "node", id: "missing", path: ["y"], value: 1 }],
      });
      expect(types(different.frames)).toEqual(["reject"]);
      expect((different.frames[0] as { problem: Problem }).problem.code).toBe("ID_REUSE");
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(0);
      expect((await server.storage.getReceipt(boardId, "rejected"))?.accepted).toBe(false);
    } finally {
      await closeSocket(socket);
    }
  });

  it("S2: text.edit is rejected until the S4 text engine and richTextMerge are advertised", async () => {
    const { boardId, socket } = await board(server);
    try {
      await submit(server, socket, addTxn(boardId, "text-setup", "n1"));
      const edit = await submit(server, socket, {
        boardId,
        epoch: 1,
        baseSeq: 1,
        id: "text-edit",
        ops: [
          {
            op: "text.edit",
            at: { nodeId: "n1", field: "body" },
            engine: "yjs-v1",
            base: "",
            data: "x",
          },
        ],
      });
      expect(types(edit.frames)).toEqual(["reject"]);
      const problem = (edit.frames[0] as { problem: Problem }).problem;
      expect(problem.retryable).toBe(false);
      expect(problem.code).toBe("VALIDATION");
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(1);
    } finally {
      await closeSocket(socket);
    }
  });
});

it("TASK51-01: aborted SQL identifies the submitted transaction and its retry commits once", async () => {
  const server = await startTestServer();
  const transaction = Reflect.get<PGlite, "transaction">(PGlite.prototype, "transaction");
  let sideRows: (() => Promise<readonly unknown[]>) | undefined;
  let restore: (() => void) | undefined;
  try {
    const { boardId, socket } = await board(server);
    const txn = addTxn(boardId, "rollback-id", "n1");
    const spy = vi.spyOn(PGlite.prototype, "transaction").mockImplementationOnce(function (
      this: PGlite,
      run,
    ) {
      sideRows = async () =>
        (
          await this.query(
            `SELECT (SELECT count(*)::int FROM outbox WHERE board_id=$1) AS outbox,
                (SELECT count(*)::int FROM audit_events WHERE board_id=$1) AS audit`,
            [boardId],
          )
        ).rows;
      return transaction.call(this, async (tx) => {
        await run(tx);
        throw new Error("Abort after SQL writes");
      });
    });
    restore = () => {
      spy.mockRestore();
    };
    const failed = await submit(server, socket, txn);
    expect(types(failed.frames)).toEqual(["reject"]);
    expect(await server.storage.loadCommits(boardId, 1)).toEqual([]);
    expect(await server.storage.getReceipt(boardId, txn.id)).toBeUndefined();
    expect((await server.storage.getBoard(boardId))?.head).toBe(0);
    if (!sideRows) throw new Error("Expected real database transaction");
    expect(await sideRows()).toEqual([{ outbox: 0, audit: 0 }]);
    const retry = await submit(server, socket, txn);
    expect(retry.frames.at(-1)).toMatchObject({ t: "ack", txnId: txn.id, seq: 1 });
    expect(await sideRows()).toEqual([{ outbox: 1, audit: 1 }]);
    const rejection = failed.frames[0];
    expect(rejection).toMatchObject({
      t: "reject",
      txnId: txn.id,
      problem: { code: "UNAVAILABLE", retryable: true },
    });
    if (rejection?.t !== "reject") throw new Error("Expected reject");
    expect(rejection.problem.requestId).not.toBe(txn.id);
  } finally {
    restore?.();
    await server.close();
  }
});

it("TASK51-02: permanently rejected preconditions replay even after head and dependencies advance", async () => {
  const server = await startTestServer();
  try {
    const { boardId, socket } = await board(server);
    const rejectedDependency = await submit(server, socket, {
      ...addTxn(boardId, "bad-dependency", "ignored"),
      ops: [{ op: "field.set", target: "node", id: "absent", path: ["title"], value: "x" }],
    });
    expect(types(rejectedDependency.frames)).toEqual(["reject"]);
    const cases = [
      { txn: addTxn(boardId, "ahead", "one", 1), code: "CONFLICT" },
      { txn: { ...addTxn(boardId, "epoch", "two"), epoch: 2 }, code: "STALE_EPOCH" },
      {
        txn: { ...addTxn(boardId, "missing", "three"), dependsOn: ["later"] },
        code: "RULE_VIOLATION",
      },
      {
        txn: { ...addTxn(boardId, "rejected", "four"), dependsOn: ["bad-dependency"] },
        code: "RULE_VIOLATION",
      },
    ];
    const results = [];
    for (const { txn, code } of cases) {
      const response = await submit(server, socket, txn);
      const reject = response.frames[0];
      expect(reject).toMatchObject({
        t: "reject",
        txnId: txn.id,
        problem: { code, retryable: false },
      });
      results.push({ txn, reject });
    }
    expect(types((await submit(server, socket, addTxn(boardId, "later", "valid"))).frames)).toEqual(
      ["commit", "ack"],
    );
    for (const { txn, reject } of results) {
      expect((await submit(server, socket, txn)).frames).toEqual([reject]);
      expect(await server.storage.getReceipt(boardId, txn.id)).toMatchObject({
        accepted: false,
        result: reject,
      });
      const changed = await submit(server, socket, {
        ...txn,
        ops: addTxn(boardId, txn.id, "different").ops,
      });
      expect(changed.frames[0]).toMatchObject({
        t: "reject",
        txnId: txn.id,
        problem: { code: "ID_REUSE" },
      });
    }
    expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(1);
  } finally {
    await server.close();
  }
});

it.each(["same", "other-content", "other-actor", "different-id"] as const)(
  "TASK51-03: commit uniqueness collision resolves the durable winner (%s)",
  async (collision) => {
    const base = new PgliteStorage("memory://");
    const storage = withCommit(base, async (input) => {
      const actorId = collision === "other-actor" ? "yuki" : input.actorId;
      const txnId = collision === "different-id" ? "winner" : input.txnId;
      const result = { ...(input.receipt.result as object), txnId };
      const payloadDigest =
        collision === "other-content" ? new Uint8Array(32) : input.receipt.payloadDigest;
      expect(
        await base.commit({
          ...input,
          txnId,
          actorId,
          receipt: { ...input.receipt, actorId, payloadDigest, result },
        }),
      ).toEqual({ kind: "committed" });
      return base.commit(input);
    });
    const server = await startTestServer({ storage });
    try {
      const { boardId, socket } = await board(server);
      const txn = addTxn(boardId, "loser", "node");
      const outcome = await submit(server, socket, txn);
      expect(await base.loadCommits(boardId, 1)).toHaveLength(1);
      if (collision === "same") {
        const winner = await base.getReceipt(boardId, txn.id);
        expect(winner?.accepted).toBe(true);
        expect(outcome.frames).toEqual([winner?.result]);
      } else {
        expect(types(outcome.frames)).toEqual(["reject"]);
        const retryable = collision === "different-id";
        expect(outcome.frames[0]).toMatchObject({
          t: "reject",
          txnId: txn.id,
          problem: { code: retryable ? "UNAVAILABLE" : "ID_REUSE", retryable },
        });
        if (retryable) expect(await base.getReceipt(boardId, txn.id)).toBeUndefined();
      }
    } finally {
      await server.close();
    }
  },
);

function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

it.each(["board", "commits"] as const)(
  "TASK51-04: a submit racing the %s read follows the catch-up boundary",
  async (point) => {
    const base = new PgliteStorage("memory://");
    const entered = signal();
    const release = signal();
    const retryReachedServer = signal();
    let pause = false;
    let observeSubmit = false;
    async function hold<T>(step: typeof point, result: T): Promise<T> {
      if (pause && point === step) {
        pause = false;
        entered.resolve();
        await release.promise;
      }
      return result;
    }
    const storage = {
      ...withGetBoard(base, async (id) => hold("board", await base.getBoard(id))),
      async loadCommits(id: string, epoch: number) {
        return hold("commits", await base.loadCommits(id, epoch));
      },
      getMember(id: string, actor: string) {
        if (observeSubmit) {
          observeSubmit = false;
          retryReachedServer.resolve();
        }
        return base.getMember(id, actor);
      },
    };
    const server = await startTestServer({ storage });
    try {
      const { session, boardId, socket } = await board(server);
      const ticket = await issueTicket(server, session.token, boardId);
      const incoming = connect(server, boardId);
      await waitOpen(incoming);
      const watcher = recordFrames(server, incoming);
      pause = true;
      sendClientFrame(server, incoming, hello(ticket.ticket, 1, 0));
      await entered.promise;
      observeSubmit = true;
      const first = submit(server, socket, addTxn(boardId, "first", "a"));
      await retryReachedServer.promise;
      try {
        // Both implementations have received the submission. The old one can commit while
        // this catch-up read is paused, while the serialized one waits for release.
        await Promise.race([first, delay(100)]);
      } finally {
        release.resolve();
      }
      expect(types((await first).frames)).toEqual(["commit", "ack"]);
      await watcher.waitFor((frames) => frames.some(({ t }) => t === "ready"));
      await submit(server, socket, addTxn(boardId, "second", "b", 1));
      await watcher.waitFor((frames) =>
        frames.some((frame) => frame.t === "commit" && frame.seq === 2),
      );
      expect(
        withoutActivityNotices(watcher.frames).map((frame) => {
          if (frame.t === "welcome") return [frame.t, frame.head];
          if (frame.t === "commit" || frame.t === "ready") return [frame.t, frame.seq];
          return [frame.t];
        }),
      ).toEqual([
        ["welcome", 0],
        ["ready", 0],
        ["commit", 1],
        ["commit", 2],
      ]);
    } finally {
      release.resolve();
      await server.close();
    }
  },
);

it("TASK51-06: production server handlers expose no test callbacks", async () => {
  const sources = await Promise.all(
    ["server", "submit", "ws"].map((file) =>
      readFile(new URL(`./${file}.ts`, import.meta.url), "utf8"),
    ),
  );
  expect(sources.join("")).not.toMatch(
    /SubmitHooks|WebSocketTestHooks|submitHooks|wsHooks|onRejectedSubmit|beforeCommit|afterCommit|deliverToOtherRooms/u,
  );
});

function historicalTxn(
  boardId: string,
  id: string,
  ops: readonly SubmitOp[],
  baseSeq: number,
): SubmitTxn {
  return { boardId, id, ops, baseSeq, epoch: 1 };
}

it("TASK51-07: historical unknown object survives fresh commit, restart and normalized replay", async () => {
  const directory = await tempDatabase();
  let server: RunningServer | undefined;
  try {
    server = await startTestServer({ config: { databaseUrl: directory } });
    const { boardId: id, socket } = await board(server);
    const unknown = {
      ...node("frozen"),
      type: "missing.plugin.node",
      v: 8,
      props: { opaque: { array: [1, "台灣", null, { later: true }] } },
      texts: { future: "original" },
    };
    const ops = [{ op: "node.add", node: unknown }] as const;
    const historical = {
      t: "commit",
      seq: 1,
      epoch: 1,
      txnId: "seed",
      at: 1,
      actor: { id: "ian", name: "Ian" },
      ops,
    } as const;
    expect(
      await server.storage.commit({
        boardId: id,
        epoch: 1,
        seq: 1,
        txnId: "seed",
        actorId: "ian",
        ops,
        undo: [],
        removed: [],
        privateWrites: [],
        expectedHead: 0,
        receipt: {
          actorId: "ian",
          payloadDigest: new Uint8Array(32),
          epoch: 1,
          seq: 1,
          result: { t: "ack", txnId: "seed", epoch: 1, seq: 1, outcome: "applied" },
        },
        outbox: { kind: "commit", payload: historical },
        audit: { kind: "commit", affected: [unknown.id], outcome: "applied", requestId: "seed" },
      }),
    ).toEqual({ kind: "committed" });

    expect(
      (
        await submit(
          server,
          socket,
          historicalTxn(
            id,
            "opaque-edit",
            [{ op: "field.set", target: "node", id: unknown.id, path: ["opaque"], value: 0 }],
            1,
          ),
        )
      ).frames.at(-1),
    ).toMatchObject({ t: "reject", problem: { code: "RULE_VIOLATION" } });
    expect(
      (await submit(server, socket, addTxn(id, "add-core", "editing", 1))).frames.at(-1),
    ).toMatchObject({
      t: "ack",
      seq: 2,
    });
    expect(
      (
        await submit(
          server,
          socket,
          historicalTxn(
            id,
            "write-text",
            [
              {
                op: "text.replaceIf",
                at: { nodeId: "editing", field: "body" },
                expectedHash: sha256Utf8(""),
                text: "漢字",
              },
            ],
            2,
          ),
        )
      ).frames.at(-1),
    ).toMatchObject({ t: "ack", seq: 3 });
    expect(
      (
        await submit(
          server,
          socket,
          historicalTxn(id, "remove-core", [{ op: "node.remove", id: "editing" }], 3),
        )
      ).frames.at(-1),
    ).toMatchObject({ t: "ack", seq: 4 });
    await server.close();
    server = await startTestServer({ config: { databaseUrl: directory } });
    const account = await demoSession(server);
    const ticket = await issueTicket(server, account.token, id);
    const reopened = connect(server, id);
    await waitOpen(reopened);
    const recorder = recordFrames(server, reopened);
    sendClientFrame(server, reopened, hello(ticket.ticket, 1, 0));
    await recorder.waitFor((frames) => frames.some(({ t }) => t === "ready"));
    const committed = recorder.frames.filter((frame) => frame.t === "commit");
    expect(committed.map((x) => x.seq)).toEqual([1, 2, 3, 4]);
    expect(
      (await submit(server, reopened, addTxn(id, "resurrect", "editing", 4))).frames[0],
    ).toMatchObject({
      t: "reject",
      problem: { code: "DELETED" },
    });
    expect(
      (
        await submit(
          server,
          reopened,
          historicalTxn(
            id,
            "update-deleted",
            [{ op: "field.set", target: "node", id: "editing", path: ["body"], value: "gone" }],
            4,
          ),
        )
      ).frames.at(-1),
    ).toMatchObject({ t: "reject", problem: { code: "DELETED" } });
    const original: Scene = {
      format: "blanco",
      version: 1,
      id,
      title: "Submit",
      nodes: [],
      edges: [],
      assets: [],
    };
    const replayed = applyOps(
      original,
      committed.flatMap((x) => x.ops),
      { requestId: "verify" },
    );
    if (!replayed.ok) throw new Error(replayed.problem.message);
    expect(canonicalJson(replayed.value.scene)).toBe(
      canonicalJson({ ...original, nodes: [unknown] }),
    );
    expect(replayed.value.scene.nodes).toHaveLength(1);
  } finally {
    await server?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 12000);

it("TASK-61: a described commit broadcasts, persists, and replays its description after restart", async () => {
  const directory = await tempDatabase();
  let current: RunningServer | undefined;
  try {
    const first = await startTestServer({ config: { databaseUrl: directory } });
    current = first;
    const { boardId, session, socket } = await board(first);
    const before = await submit(first, socket, addTxn(boardId, "plain", "n1"));
    expect(before.frames[0]).not.toHaveProperty("description");
    const ticket = await issueTicket(first, session.token, boardId);
    const observer = await openEditor(first, boardId, ticket.ticket);
    const senderFrames = recordFrames(first, socket);
    const observed = recordFrames(first, observer);
    const description = "Move card to review";
    const txn = { ...addTxn(boardId, "described", "n2", 1), description };
    socket.send(JSON.stringify({ t: "submit", txn }));
    await senderFrames.waitFor((frames) => frames.some(({ t }) => t === "ack" || t === "error"));
    const durableFrames = withoutActivityNotices(senderFrames.frames);
    expect(types(durableFrames)).toEqual(["commit", "ack"]);
    await observed.waitFor((frames) => frames.some(({ t }) => t === "commit"));
    const committed = durableFrames[0];
    const ack = durableFrames[1];
    expect(committed).toMatchObject({ t: "commit", txnId: txn.id, description });
    expect(withoutActivityNotices(observed.frames)).toEqual([committed]);
    expect(await first.storage.findCommit(boardId, txn.id)).toMatchObject({ description });
    senderFrames.stop();
    observed.stop();
    await first.close();
    current = undefined;

    const second = await startTestServer({ config: { databaseUrl: directory } });
    current = second;
    const owner = await demoSession(second, "ian");
    const reopenedTicket = await issueTicket(second, owner.token, boardId);
    const reopened = connect(second, boardId);
    await waitOpen(reopened);
    const replay = recordFrames(second, reopened);
    sendClientFrame(second, reopened, hello(reopenedTicket.ticket, 1, 0));
    await replay.waitFor((frames) => frames.some(({ t }) => t === "ready"));
    const commits = replay.frames.filter((frame) => frame.t === "commit");
    expect(commits).toHaveLength(2);
    expect(commits[0]).not.toHaveProperty("description");
    expect(commits[1]).toMatchObject({ txnId: txn.id, description, ops: txn.ops, seq: 2 });
    replay.stop();
    expect((await submit(second, reopened, txn)).frames).toEqual([ack]);
    expect(
      (await submit(second, reopened, { ...txn, description: "Move card to backlog" })).frames,
    ).toMatchObject([{ t: "reject", problem: { code: "ID_REUSE" } }]);
    expect(await second.storage.loadCommits(boardId, 1)).toHaveLength(2);
  } finally {
    await current?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

it.each(["📍".repeat(201), "Move <em>card</em>"])(
  "TASK-61: an invalid wire description returns VALIDATION without a commit (%s)",
  async (description) => {
    const server = await startTestServer();
    try {
      const { boardId, socket } = await board(server);
      const frames = recordFrames(server, socket);
      socket.send(
        JSON.stringify({
          t: "submit",
          txn: { ...addTxn(boardId, "too-much", "node"), description },
        }),
      );
      await frames.waitFor((items) => items.some(({ t }) => t === "error"));
      expect(frames.frames).toMatchObject([{ t: "error", problem: { code: "VALIDATION" } }]);
      expect(await server.storage.loadCommits(boardId, 1)).toEqual([]);
      expect(await server.storage.getReceipt(boardId, "too-much")).toBeUndefined();
      frames.stop();
    } finally {
      await server.close();
    }
  },
);
