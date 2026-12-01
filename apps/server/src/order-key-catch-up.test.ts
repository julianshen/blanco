import { compareOrder, LIMITS, type Scene, type SceneNode, type SubmitTxn } from "@blanco/model";
import { coreShapes } from "@blanco/rules";
import { expect, it, vi } from "vitest";
import { buildCheckpoint } from "./recovery.ts";
import type { RunningServer } from "./server.ts";
import { PgliteStorage } from "./storage.ts";
import {
  closeSocket,
  connect,
  createBoard,
  demoSession,
  issueTicket,
  recordFrames,
  request,
  sendClientFrame,
  startTestServer,
  waitOpen,
  withoutActivityNotices,
} from "./test-support.ts";

function fixtureNodes(count: number): readonly SceneNode[] {
  const rect = coreShapes.find(({ type }) => type === "core.rect");
  if (!rect) throw new Error("Missing rectangle shape");
  const base = { ...rect.defaults(), type: rect.type, v: 1, parentId: null, assetIds: [] };
  const siblings = Array.from({ length: count }, (_, i) => ({
    ...base,
    id: `${String(i).padStart(4, "0")}-${"x".repeat(120)}`,
    order: "a",
  }));
  return [...siblings, { ...base, id: "moving", order: "z" }];
}

async function joinBoard(server: RunningServer, boardId: string, token: string, since?: number) {
  const ticket = await issueTicket(server, token, boardId);
  const socket = connect(server, boardId);
  const recorder = recordFrames(server, socket);
  await waitOpen(socket);
  sendClientFrame(server, socket, {
    t: "hello",
    ticket: ticket.ticket,
    protocol: 2,
    epoch: since === undefined ? 0 : ticket.epoch,
    since: since ?? 0,
  });
  await recorder.waitFor((frames) => frames.some(({ t }) => t === "ready"));
  return { socket, recorder };
}

async function submit(
  server: RunningServer,
  peer: Awaited<ReturnType<typeof joinBoard>>,
  txn: SubmitTxn,
) {
  const start = peer.recorder.frames.length;
  sendClientFrame(server, peer.socket, { t: "submit", txn });
  const frames = () => withoutActivityNotices(peer.recorder.frames.slice(start));
  await peer.recorder.waitFor(() =>
    frames().some((frame) => (frame.t === "ack" || frame.t === "reject") && frame.txnId === txn.id),
  );
  return frames();
}

async function seedBoard(server: RunningServer, count: number) {
  const { token: owner } = await demoSession(server, "ian");
  const { token: member } = await demoSession(server, "yuki");
  const {
    board: { boardId, epoch },
  } = await createBoard(server, owner);
  await server.storage.upsertMember(boardId, "yuki", "editor");
  const board = await server.storage.getBoard(boardId);
  if (!board) throw new Error("Missing board");
  const nodes = fixtureNodes(count);
  const [left, right] = nodes;
  if (!left || !right) throw new Error("Missing equal-key neighbours");
  const initial: Scene = {
    format: "blanco",
    version: 1,
    id: boardId,
    title: board.title,
    nodes,
    edges: [],
    assets: [],
  };
  const baseline = buildCheckpoint(board, initial, new Set());
  await server.storage.putCheckpoint({
    id: "baseline",
    boardId,
    epoch,
    seq: 0,
    digest: baseline.digest,
    document: baseline,
  });
  const wide: SubmitTxn = {
    boardId,
    epoch,
    baseSeq: 0,
    id: "wide",
    ops: [
      {
        op: "node.place",
        id: "moving",
        parentId: null,
        order: "ai",
        between: { after: left.id, before: right.id },
      },
    ],
  };
  return { boardId, epoch, owner, member, left, right, wide };
}

it.each([120, 3_200])(
  "R-11, arch p18: %i-child rebalances reset live and older-watermark peers before normal catch-up",
  async (count) => {
    const server = await startTestServer();
    try {
      const { boardId, epoch, owner, member, left, right, wide } = await seedBoard(server, count);
      const sender = await joinBoard(server, boardId, owner);
      const watcher = await joinBoard(server, boardId, member);
      const watchedFrom = watcher.recorder.frames.length;

      const live = await submit(server, sender, wide);
      const [reset, ready, ack] = live;
      expect(reset).toMatchObject({ t: "reset", epoch, seq: 1 });
      expect(ready).toEqual({ t: "ready", epoch, seq: 1 });
      expect(ack).toMatchObject({ t: "ack", epoch, seq: 1, txnId: "wide", outcome: "applied" });
      expect(live.map(({ t }) => t)).toEqual(["reset", "ready", "ack"]);
      if (reset?.t !== "reset") throw new Error("Missing checkpoint URL");
      await watcher.recorder.waitFor((frames) =>
        frames.some((f) => f.t === "ready" && f.seq === 1),
      );
      expect(withoutActivityNotices(watcher.recorder.frames.slice(watchedFrom))).toEqual([
        reset,
        ready,
      ]);
      expect(await submit(server, sender, wide)).toEqual([ack]);

      const records = await server.storage.loadCommits(boardId, epoch);
      expect(records).toHaveLength(1);
      const [record] = records;
      if (!record) throw new Error("Missing durable rebalance");
      expect(record).toMatchObject({ seq: 1, txnId: "wide" });
      expect(record.ops.length).toBeGreaterThan(LIMITS.opsPerTransaction);
      expect(Buffer.byteLength(JSON.stringify(record.ops)) > LIMITS.frameBytes).toBe(
        count === 3_200,
      );
      const saved = await server.storage.getCheckpoint(boardId, epoch, 1);
      if (!saved) throw new Error("Missing verified checkpoint");
      const verified = await request(server, "GET", reset.stateUrl, { token: member });
      expect(verified.status).toBe(200);
      expect(verified.body).toEqual(saved.document);
      expect(
        saved.document.scene.nodes
          .toSorted(compareOrder)
          .slice(0, 3)
          .map(({ id }) => id),
      ).toEqual([left.id, "moving", right.id]);

      await closeSocket(watcher.socket);
      const tail = [];
      for (const seq of [2, 3]) {
        const id = `tail-${String(seq)}`;
        const frames = await submit(server, sender, {
          boardId,
          epoch,
          baseSeq: seq - 1,
          id,
          ops: [{ op: "node.lock", id: "moving", locked: seq === 2 }],
        });
        const commit = frames.find((frame) => frame.t === "commit");
        const stored = await server.storage.findCommit(boardId, id);
        if (!commit || !stored) throw new Error(`Missing commit at sequence ${String(seq)}`);
        tail.push({ ...commit, at: stored.at });
      }
      const finalReady = { t: "ready", epoch, seq: 3 };
      const older = await joinBoard(server, boardId, member, 0);
      const olderFrames = withoutActivityNotices(older.recorder.frames).slice(1);
      expect(
        olderFrames.map((frame) => ("seq" in frame ? [frame.t, frame.seq] : [frame.t])),
      ).toEqual([
        ["reset", 1],
        ["commit", 2],
        ["commit", 3],
        ["ready", 3],
      ]);
      expect(olderFrames).toEqual([reset, ...tail, finalReady]);
      const later = await joinBoard(server, boardId, member, 2);
      expect(withoutActivityNotices(later.recorder.frames).slice(1)).toEqual([tail[1], finalReady]);
    } finally {
      await server.close();
    }
  },
);

it("R-11, arch p18: catch-up replaces a checkpoint older than the rebalance", async () => {
  const storage = new PgliteStorage("memory://");
  const server = await startTestServer({ storage });
  try {
    const { boardId, epoch, owner, member, wide } = await seedBoard(server, 120);
    const sender = await joinBoard(server, boardId, owner);
    vi.spyOn(storage, "putCheckpoint").mockRejectedValueOnce(new Error("Checkpoint unavailable"));
    expect(await submit(server, sender, wide)).toEqual([
      { t: "ack", epoch, seq: 1, txnId: "wide", outcome: "applied" },
    ]);
    expect(await storage.getLatestCheckpoint(boardId, epoch)).toMatchObject({ seq: 0 });

    const reconnect = await joinBoard(server, boardId, member, 0);
    expect(withoutActivityNotices(reconnect.recorder.frames).slice(1)).toMatchObject([
      { t: "reset", epoch, seq: 1 },
      { t: "ready", epoch, seq: 1 },
    ]);
    expect(await storage.getLatestCheckpoint(boardId, epoch)).toMatchObject({ seq: 1 });
  } finally {
    await server.close();
  }
});
