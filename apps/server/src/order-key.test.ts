import {
  applyOps,
  compareOrder,
  LIMITS,
  type ClientFrame,
  type CommitFrame,
  type Scene,
  type SceneNode,
  type ServerFrame,
  type SubmitOp,
} from "@blanco/model";
import { coreShapes } from "@blanco/rules";
import { expect, it } from "vitest";
import { buildCheckpoint, commitNeedsCheckpoint } from "./recovery.ts";
import type { RunningServer } from "./server.ts";
import {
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

function node(id: string, order: string, parentId: string | null = null): SceneNode {
  const rect = coreShapes.find(({ type }) => type === "core.rect");
  if (!rect) throw new Error("Missing rectangle");
  return { ...rect.defaults(), id, type: "core.rect", v: 1, parentId, order, assetIds: [] };
}

function place(id: string, order: string, after: string | null, before: string | null): SubmitOp {
  return { op: "node.place", id, parentId: null, order, between: { after, before } };
}

function order(scene: Scene, exclude?: string): string[] {
  return scene.nodes
    .filter((node) => node.parentId === null && node.id !== exclude)
    .toSorted(compareOrder)
    .map(({ id }) => id);
}

async function join(server: RunningServer, boardId: string, token: string, epoch = 0, since = 0) {
  const ticket = await issueTicket(server, token, boardId);
  const socket = connect(server, boardId);
  const recorder = recordFrames(server, socket);
  await waitOpen(socket);
  const hello: ClientFrame = { t: "hello", ticket: ticket.ticket, protocol: 2, epoch, since };
  sendClientFrame(server, socket, hello);
  await recorder.waitFor((frames) => frames.some(({ t }) => t === "ready"));
  return { socket, recorder };
}

async function withBoard(
  nodes: readonly SceneNode[],
  run: (context: {
    server: RunningServer;
    scene: Scene;
    owner: string;
    observer: string;
    sender: Awaited<ReturnType<typeof join>>;
    watcher: Awaited<ReturnType<typeof join>>;
  }) => Promise<void>,
): Promise<void> {
  const server = await startTestServer();
  try {
    const { token: owner } = await demoSession(server, "ian");
    const { token: observer } = await demoSession(server, "yuki");
    const {
      board: { boardId },
    } = await createBoard(server, owner);
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const board = await server.storage.getBoard(boardId);
    if (!board) throw new Error("Missing board");
    const scene: Scene = {
      format: "blanco",
      version: 1,
      id: boardId,
      title: board.title,
      nodes,
      edges: [],
      assets: [],
    };
    const checkpoint = buildCheckpoint(board, scene, new Set());
    await server.storage.putCheckpoint({
      id: "fixture",
      boardId,
      epoch: board.epoch,
      seq: 0,
      digest: checkpoint.digest,
      document: checkpoint,
    });
    const sender = await join(server, boardId, owner);
    const watcher = await join(server, boardId, observer);
    await run({ server, scene, owner, observer, sender, watcher });
  } finally {
    await server.close();
  }
}

function commitAt(frames: readonly ServerFrame[], seq: number) {
  const frame = frames.find(
    (f): f is Extract<ServerFrame, { t: "commit" }> => f.t === "commit" && f.seq === seq,
  );
  if (!frame) throw new Error(`Missing commit ${String(seq)}`);
  return frame;
}

async function submit(
  server: RunningServer,
  peer: Awaited<ReturnType<typeof join>>,
  boardId: string,
  id: string,
  ops: readonly SubmitOp[],
  baseSeq = 0,
) {
  const start = peer.recorder.frames.length;
  sendClientFrame(server, peer.socket, {
    t: "submit",
    txn: { boardId, id, ops, epoch: 1, baseSeq },
  });
  await peer.recorder.waitFor((frames) =>
    frames.slice(start).some((frame) => frame.t === "ack" || frame.t === "reject"),
  );
  return withoutActivityNotices(peer.recorder.frames.slice(start));
}

function apply(scene: Scene, ops: Extract<ServerFrame, { t: "commit" }>["ops"]): Scene {
  const result = applyOps(scene, ops, { requestId: "replay" });
  if (!result.ok) throw new Error(result.problem.message);
  return result.value.scene;
}

it("R-11 OC-03: preserves a free key and normalizes a concurrent collision for both editors", async () => {
  await withBoard(
    [
      node("left", "a"),
      node("right", "b"),
      node("first", "x"),
      node("second", "y"),
      node("equal-a", "z"),
      node("equal-b", "z"),
    ],
    async ({ scene, server, sender, watcher }) => {
      const firstOp = place("first", "aa", "left", "right");
      const otherOp = place("second", "aa", "left", "right");
      const first = await submit(server, sender, scene.id, "first-move", [firstOp]);
      expect(commitAt(first, 1).ops).toEqual([firstOp]);
      const second = await submit(server, watcher, scene.id, "second-move", [otherOp]);
      expect(second.at(-1)).toMatchObject({ t: "ack", seq: 2 });
      const adjusted = commitAt(second, 2).ops[0];
      if (adjusted?.op !== "node.place") throw new Error("Missing normalized placement");
      expect(adjusted.order).not.toBe("aa");
      expect(adjusted.order > "a" && adjusted.order < "b").toBe(true);
      await sender.recorder.waitFor((frames) =>
        frames.some((f) => f.t === "commit" && f.seq === 2),
      );
      const replay = (peer: typeof sender) =>
        apply(
          apply(scene, commitAt(peer.recorder.frames, 1).ops),
          commitAt(peer.recorder.frames, 2).ops,
        );
      expect(replay(sender)).toEqual(replay(watcher));
      expect(
        replay(sender)
          .nodes.filter(({ id }) => id.startsWith("equal-"))
          .map(({ order }) => order),
      ).toEqual(["z", "z"]);
      expect(order(replay(sender)).slice(1, 3).toSorted()).toEqual(["first", "second"]);
    },
  );
});

it.each(["removed", "moved"] as const)(
  "R-11 OC-03: appends when a neighbour was %s earlier in the transaction",
  async (change) => {
    await withBoard(
      [
        node("left", "a"),
        node("right", "b"),
        node("tail", "z"),
        node("moving", "x"),
        node("parent", "s"),
      ],
      async ({ scene, server, sender }) => {
        const update: SubmitOp =
          change === "removed"
            ? { op: "node.remove", id: "left" }
            : { op: "node.place", id: "left", order: "a", parentId: "parent" };
        const frames = await submit(server, sender, scene.id, "append", [
          update,
          place("moving", "ai", "left", "right"),
        ]);
        const next = apply(scene, commitAt(frames, 1).ops);
        expect(order(next).at(-1)).toBe("moving");
      },
    );
  },
);

it.each([
  ["equal", "a", "a", "ai"],
  ["long", "a".repeat(32), "a".repeat(32) + "1", "a".repeat(32) + "0i"],
] as const)(
  "R-11 OC-03: rebalances one parent for a %s gap and preserves sibling order",
  async (_name, low, high, proposed) => {
    await withBoard(
      [
        node("left", low),
        { ...node("right", high), locked: true },
        node("moving", "s"),
        node("tail", "z"),
        node("child", "a", "tail"),
      ],
      async ({ scene, server, sender }) => {
        const frames = await submit(server, sender, scene.id, "rebalance", [
          place("moving", proposed, "left", "right"),
        ]);
        const commit = commitAt(frames, 1);
        const places = commit.ops.filter((op) => op.op === "node.place");
        expect(places.length).toBeGreaterThan(1);
        expect(places.every((op) => op.parentId === null && op.order.length <= 32)).toBe(true);
        const next = apply(scene, commit.ops);
        expect(order(next, "moving")).toEqual(order(scene, "moving"));
        expect(order(next)).toEqual(["left", "moving", "right", "tail"]);
        expect(next.nodes.find(({ id }) => id === "right")?.locked).toBe(true);
        expect(next.nodes.find(({ id }) => id === "child")).toEqual(
          scene.nodes.find(({ id }) => id === "child"),
        );
      },
    );
  },
);

it.each([120, 3_200])(
  "R-11 OC-03: a %i-child rebalance respects operation and frame budgets",
  async (count) => {
    const siblings = Array.from({ length: count }, (_, i) =>
      node(`${String(i).padStart(4, "0")}-${"x".repeat(120)}`, "a"),
    );
    const left = siblings[0]?.id;
    const right = siblings[1]?.id;
    if (!left || !right) throw new Error("Missing fixture bounds");
    await withBoard(
      [...siblings, node("moving", "z")],
      async ({ scene, server, sender, watcher, observer }) => {
        const frames = await submit(server, sender, scene.id, "wide", [
          place("moving", "ai", left, right),
        ]);
        if (count > 120) {
          expect(frames).toMatchObject([
            { t: "reject", txnId: "wide", problem: { code: "TOO_LARGE" } },
          ]);
          expect(await server.storage.loadCommits(scene.id, 1)).toEqual([]);
          expect(watcher.recorder.frames.some((frame) => "seq" in frame && frame.seq === 1)).toBe(
            false,
          );
          return;
        }
        expect(frames.map(({ t }) => t)).toEqual(["reset", "ready", "ack"]);
        expect(frames.at(-1)).toMatchObject({ t: "ack", seq: 1, txnId: "wide" });
        await watcher.recorder.waitFor((frames) =>
          frames.some((f) => f.t === "ready" && f.seq === 1),
        );
        const liveReset = watcher.recorder.frames.find((f) => f.t === "reset" && f.seq === 1);
        if (liveReset?.t !== "reset") throw new Error("Missing live reset");
        expect(watcher.recorder.frames.some(({ t }) => t === "commit")).toBe(false);
        const durable = await server.storage.loadCommits(scene.id, 1);
        expect(durable).toHaveLength(1);
        const ops = durable[0]?.ops ?? [];
        expect(ops.length).toBeGreaterThan(LIMITS.opsPerTransaction);
        expect(Buffer.byteLength(JSON.stringify(ops))).toBeLessThan(LIMITS.frameBytes);
        const snapshot = await request(server, "GET", liveReset.stateUrl, { token: observer });
        expect(snapshot.status).toBe(200);
        const saved = await server.storage.getCheckpoint(scene.id, 1, 1);
        if (!saved) throw new Error("Missing durable checkpoint");
        expect(order(saved.document.scene, "moving")).toEqual(order(scene, "moving"));
        expect(order(saved.document.scene).slice(0, 3)).toEqual([left, "moving", right]);
        const resumed = await join(server, scene.id, observer);
        expect(withoutActivityNotices(resumed.recorder.frames).slice(1)).toEqual([
          liveReset,
          { t: "ready", epoch: 1, seq: 1 },
        ]);
      },
    );
  },
);

it("R-11 OC-03: the serialized UTF-8 frame limit applies below the operation cap", () => {
  const frame: CommitFrame = {
    t: "commit",
    epoch: 1,
    seq: 1,
    txnId: "one",
    actor: { id: "ian", name: "Ian" },
    at: 0,
    ops: [{ op: "node.add", node: { ...node("note", "h"), texts: { label: "" } } }],
  };
  const remaining = LIMITS.frameBytes - Buffer.byteLength(JSON.stringify(frame));
  const label = "界".repeat(Math.floor(remaining / 3)) + "a".repeat(remaining % 3);
  const withText = (value: string): CommitFrame => ({
    ...frame,
    ops: [{ op: "node.add", node: { ...node("note", "h"), texts: { label: value } } }],
  });
  expect(commitNeedsCheckpoint(withText(label))).toBe(false);
  expect(commitNeedsCheckpoint(withText(label + "a"))).toBe(true);
});
