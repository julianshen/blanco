import { expect, it } from "vitest";
import { sha256Utf8, type SceneNode, type SubmitTxn } from "@blanco/model";
import type { RunningServer } from "./server.ts";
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
  waitOpen,
  withoutActivityNotices,
} from "./test-support.ts";

async function open(server: RunningServer, boardId: string, token: string) {
  const { ticket } = await issueTicket(server, token, boardId);
  const socket = connect(server, boardId);
  await waitOpen(socket);
  sendClientFrame(server, socket, { t: "hello", ticket, protocol: 2, epoch: 0, since: 0 });
  await expectReady(server, socket);
  return socket;
}

async function send(server: RunningServer, socket: ReturnType<typeof connect>, txn: SubmitTxn) {
  const recorder = recordFrames(server, socket);
  try {
    sendClientFrame(server, socket, { t: "submit", txn });
    await recorder.waitFor((frames) => frames.some(({ t }) => t === "ack" || t === "reject"));
    return withoutActivityNotices(recorder.frames);
  } finally {
    recorder.stop();
  }
}

it("R-28 G-15 hard rules 9 and 10: creation replaces forged attribution, retry replays, and peer edits preserve the creator", async () => {
  const server = await startTestServer({ config: { checkpointCommits: 1 } });
  try {
    const ian = await demoSession(server, "ian");
    const yuki = await demoSession(server, "yuki");
    const { board } = await createBoard(server, ian.token, "Attribution");
    const boardId = board.boardId;
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const owner = await open(server, boardId, ian.token);
    const peer = await open(server, boardId, yuki.token);
    try {
      const sticky = {
        id: "sticky",
        type: "core.sticky",
        v: 1,
        parentId: null,
        order: "h",
        pose: { x: 0, y: 0, w: 160, h: 160, r: 0 },
        props: { color: "yellow" },
        texts: { body: "Original" },
        assetIds: [],
        createdBy: "yuki",
      } satisfies SceneNode;
      const create: SubmitTxn = {
        boardId,
        epoch: 1,
        baseSeq: 0,
        id: "create",
        ops: [{ op: "node.add", node: sticky }],
      };
      const creation = await send(server, owner, create);
      expect(creation.map(({ t }) => t)).toEqual(["commit", "ack"]);
      expect(creation[0]).toMatchObject({
        t: "commit",
        ops: [{ op: "node.add", node: { id: "sticky", createdBy: "ian" } }],
      });
      expect(await send(server, owner, create)).toEqual([creation[1]]);
      expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(1);

      const edit = await send(server, peer, {
        boardId,
        epoch: 1,
        baseSeq: 1,
        id: "edit",
        ops: [
          {
            op: "text.replaceIf",
            at: { nodeId: sticky.id, field: "body" },
            expectedHash: sha256Utf8("Original"),
            text: "Edited by Yuki",
          },
          {
            op: "node.place",
            id: sticky.id,
            parentId: null,
            order: "h",
            pose: { ...sticky.pose, x: 42 },
          },
        ],
      });
      expect(edit.map(({ t }) => t)).toEqual(["commit", "ack"]);
      const checkpoint = await server.storage.getLatestCheckpoint(boardId, 1);
      expect(checkpoint?.document.scene.nodes).toMatchObject([
        { id: sticky.id, createdBy: "ian", pose: { x: 42 }, texts: { body: "Edited by Yuki" } },
      ]);
    } finally {
      await Promise.all([closeSocket(owner), closeSocket(peer)]);
    }
  } finally {
    await server.close();
  }
});
