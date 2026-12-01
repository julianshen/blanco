import { expect, it } from "vitest";
import type { ServerFrame, SubmitTxn } from "@blanco/model";
import { coreShapes } from "@blanco/rules";
import {
  closeSocket,
  connect,
  createBoard,
  demoSession,
  issueTicket,
  recordFrames,
  sendClientFrame,
  startTestServer,
  waitOpen,
  withoutActivityNotices,
} from "./test-support.ts";

const rect = coreShapes.find(({ type }) => type === "core.rect");
if (!rect) throw new Error("Missing core rectangle");
const defaults = rect.defaults();

function addNode(boardId: string, id: string, nodeId: string): SubmitTxn {
  return {
    boardId,
    epoch: 1,
    baseSeq: 0,
    id,
    ops: [
      {
        op: "node.add",
        node: {
          ...defaults,
          id: nodeId,
          type: "core.rect",
          v: 1,
          parentId: null,
          order: "h",
          assetIds: [],
        },
      },
    ],
  };
}

async function submit(
  server: Awaited<ReturnType<typeof startTestServer>>,
  socket: ReturnType<typeof connect>,
  txn: SubmitTxn,
) {
  const recorder = recordFrames(server, socket);
  try {
    sendClientFrame(server, socket, { t: "submit", txn });
    await recorder.waitFor((frames) =>
      frames.some((frame) => frame.t === "ack" || frame.t === "reject"),
    );
    return withoutActivityNotices(recorder.frames) as readonly ServerFrame[];
  } finally {
    recorder.stop();
  }
}

it("hard rule 9: a transaction id is scoped to its board", async () => {
  const server = await startTestServer();
  try {
    const owner = await demoSession(server, "ian");
    const first = await createBoard(server, owner.token, "First board");
    const second = await createBoard(server, owner.token, "Second board");
    const firstTicket = await issueTicket(server, owner.token, first.board.boardId);
    const secondTicket = await issueTicket(server, owner.token, second.board.boardId);
    const firstSocket = connect(server, first.board.boardId);
    const secondSocket = connect(server, second.board.boardId);
    await Promise.all([waitOpen(firstSocket), waitOpen(secondSocket)]);
    const firstHello = recordFrames(server, firstSocket);
    const secondHello = recordFrames(server, secondSocket);
    sendClientFrame(server, firstSocket, {
      t: "hello",
      ticket: firstTicket.ticket,
      protocol: 2,
      epoch: 0,
      since: 0,
    });
    sendClientFrame(server, secondSocket, {
      t: "hello",
      ticket: secondTicket.ticket,
      protocol: 2,
      epoch: 0,
      since: 0,
    });
    await Promise.all([
      firstHello.waitFor((frames) => frames.some((frame) => frame.t === "ready")),
      secondHello.waitFor((frames) => frames.some((frame) => frame.t === "ready")),
    ]);
    firstHello.stop();
    secondHello.stop();
    try {
      const firstFrames = await submit(
        server,
        firstSocket,
        addNode(first.board.boardId, "same-id", "first-node"),
      );
      const secondFrames = await submit(
        server,
        secondSocket,
        addNode(second.board.boardId, "same-id", "second-node"),
      );
      expect(firstFrames.at(-1)).toMatchObject({ t: "ack", txnId: "same-id", seq: 1 });
      expect(secondFrames.at(-1)).toMatchObject({ t: "ack", txnId: "same-id", seq: 1 });
      expect(await server.storage.loadCommits(first.board.boardId, 1)).toHaveLength(1);
      expect(await server.storage.loadCommits(second.board.boardId, 1)).toHaveLength(1);
      expect(await server.storage.getReceipt(first.board.boardId, "same-id")).toBeDefined();
      expect(await server.storage.getReceipt(second.board.boardId, "same-id")).toBeDefined();
    } finally {
      await Promise.all([closeSocket(firstSocket), closeSocket(secondSocket)]);
    }
  } finally {
    await server.close();
  }
});
