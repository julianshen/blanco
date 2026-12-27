import { afterEach, expect, it, vi } from "vitest";
import {
  applyOps,
  canonicalDigestSync,
  canonicalJson,
  sha256Utf8,
  type ClientFrame,
  type HttpBodies,
  type JsonValue,
  type Scene,
  type SceneNode,
  type ServerFrame,
  type SubmitTxn,
  type SubmitOp,
} from "@blanco/model";
import { coreShapes } from "@blanco/rules";
import { kanbanShapes } from "@blanco/plugin-kanban/rules";
import { workshopShapes } from "@blanco/plugin-workshop/rules";
import type { RunningServer } from "./server.ts";
import type { CommitRecord, HistoryLink } from "./storage.ts";
import { shouldCheckpoint } from "./recovery.ts";
import { createServerRuleSet } from "./rules.ts";
import {
  closeSocket,
  connect,
  createBoard,
  demoSession,
  expectSchema,
  issueTicket,
  manualClock,
  recordFrames,
  request,
  sendClientFrame,
  startTestServer,
  emptyTestStorage,
  tempDatabase,
  waitOpen,
  withoutActivityNotices,
  withCommit,
  withRetainedStorage,
} from "./test-support.ts";
import { removeFixtureDirectory } from "./testing/remove-fixture-directory.ts";

const rect = coreShapes.find(({ type }) => type === "core.rect");
if (!rect) throw new Error("Missing core rectangle");
const rectDefaults = rect.defaults();

function node(id: string, parentId: string | null = null, order = "h"): SceneNode {
  return { ...rectDefaults, id, type: "core.rect", v: 1, parentId, order, assetIds: [] };
}

function kanbanNode(
  type: string,
  id: string,
  parentId: string | null,
  order: string,
  props: Record<string, JsonValue> = {},
): SceneNode {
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
    props: { ...shape.defaults().props, ...props },
  };
}

let workshopSerial = 0;

function workshopNode(
  type: string,
  id: string,
  props: Record<string, JsonValue> = {},
  texts: Record<string, string> = {},
): SceneNode {
  const shape = workshopShapes.find((candidate) => candidate.type === type);
  if (!shape) throw new Error(`Missing ${type}`);
  return {
    ...shape.defaults(),
    id,
    type,
    v: 1,
    parentId: null,
    order: `h${String(++workshopSerial)}a`,
    assetIds: [],
    props: { ...shape.defaults().props, ...props },
    texts: { ...shape.defaults().texts, ...texts },
  };
}

function edge(
  id: string,
  a: Scene["edges"][number]["a"],
  b: Scene["edges"][number]["b"],
  props: Record<string, JsonValue> = {},
): SubmitOp {
  return {
    op: "edge.put",
    id,
    type: "core.connector",
    v: 1,
    order: "h",
    props,
    texts: {},
    a,
    b,
  };
}

function txn(
  boardId: string,
  id: string,
  ops: readonly SubmitOp[],
  baseSeq = 0,
  epoch = 1,
): SubmitTxn {
  return { boardId, id, ops, baseSeq, epoch };
}

function hello(ticket: string, epoch = 0, since = 0): ClientFrame {
  return { t: "hello", ticket, protocol: 2, epoch, since };
}

async function open(
  server: RunningServer,
  boardId: string,
  token: string,
  epoch = 0,
  since = 0,
): Promise<{ socket: Awaited<ReturnType<typeof connect>>; frames: ServerFrame[] }> {
  const ticket = await issueTicket(server, token, boardId);
  const socket = connect(server, boardId);
  await waitOpen(socket);
  const recorder = recordFrames(server, socket);
  sendClientFrame(server, socket, hello(ticket.ticket, epoch, since));
  await recorder.waitFor((frames) => frames.some((frame) => frame.t === "ready"));
  recorder.stop();
  return { socket, frames: recorder.frames };
}

async function submit(server: RunningServer, socket: ReturnType<typeof connect>, body: SubmitTxn) {
  const recorder = recordFrames(server, socket);
  try {
    sendClientFrame(server, socket, { t: "submit", txn: body });
    await recorder.waitFor((frames) =>
      frames.some((frame) => frame.t === "ack" || frame.t === "reject"),
    );
    return withoutActivityNotices(recorder.frames);
  } finally {
    recorder.stop();
  }
}

async function board(server: RunningServer) {
  const session = await demoSession(server, "ian");
  const created = await createBoard(server, session.token);
  return { token: session.token, boardId: created.board.boardId };
}

function emptyScene(boardId: string, title = "Board"): Scene {
  return { format: "blanco", version: 1, id: boardId, title, nodes: [], edges: [], assets: [] };
}

function replay(scene: Scene, commits: readonly CommitRecord[], from = 0): Scene {
  let next = scene;
  for (const commit of commits) {
    if (commit.seq <= from) continue;
    const applied = applyOps(next, commit.ops, { requestId: commit.txnId });
    if (!applied.ok) throw new Error(applied.problem.message);
    next = applied.value.scene;
  }
  return next;
}

async function sceneFromCommits(server: RunningServer, boardId: string): Promise<Scene> {
  const boardRecord = await server.storage.getBoard(boardId);
  if (!boardRecord) throw new Error("Missing board");
  const commits = await server.storage.loadCommits(boardId, boardRecord.epoch);
  return replay(emptyScene(boardId), commits);
}

afterEach(async () => {
  // Each test closes its own server.
});

it("S3: fresh and stale clients get reset, state and ready; incremental gets the missing tail", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const fresh = await open(server, boardId, token);
    expect(fresh.frames.map((frame) => frame.t)).toEqual(["welcome", "reset", "ready"]);
    const reset = fresh.frames.find(
      (frame): frame is Extract<ServerFrame, { t: "reset" }> => frame.t === "reset",
    );
    if (!reset) throw new Error("Missing reset");
    const state = await request(server, "GET", reset.stateUrl, { token });
    expect(state.status).toBe(200);
    expectSchema(server, "checkpoint", state.body);
    const checkpoint = state.body as {
      boardId: string;
      epoch: number;
      seq: number;
      digest: string;
      scene: Scene;
      tombstones: readonly string[];
      engineState: readonly unknown[];
    };
    expect(checkpoint.boardId).toBe(boardId);
    expect(checkpoint.epoch).toBe(1);
    expect(checkpoint.seq).toBe(0);
    expect(checkpoint.digest).toBe(canonicalDigestSync(checkpoint.scene));
    expect(checkpoint.tombstones).toEqual([]);
    expect(checkpoint.engineState).toEqual([]);

    const first = await submit(
      server,
      fresh.socket,
      txn(boardId, "a", [{ op: "node.add", node: node("a") }]),
    );
    expect(first.at(-1)?.t).toBe("ack");
    const second = await submit(
      server,
      fresh.socket,
      txn(boardId, "b", [{ op: "node.add", node: node("b") }]),
    );
    expect(second.at(-1)?.t).toBe("ack");

    const incremental = await open(server, boardId, token, 1, 1);
    const incrementalTypes = incremental.frames.map((frame) => frame.t);
    expect(incrementalTypes).toEqual(["welcome", "commit", "ready"]);
    expect(
      incremental.frames
        .filter((frame) => frame.t === "commit")
        .map((frame) => (frame as { seq: number }).seq),
    ).toEqual([2]);

    const stale = await open(server, boardId, token, 99, 99);
    expect(stale.frames.map((frame) => frame.t)).toEqual([
      "welcome",
      "reset",
      "commit",
      "commit",
      "ready",
    ]);
    const staleReset = stale.frames.find(
      (frame): frame is Extract<ServerFrame, { t: "reset" }> => frame.t === "reset",
    );
    if (!staleReset) throw new Error("Missing reset");
    expect(staleReset.seq).toBe(0);
    const staleState = await request(server, "GET", staleReset.stateUrl, { token });
    expect(staleState.status).toBe(200);
    const tail = stale.frames.filter(
      (frame): frame is Extract<ServerFrame, { t: "commit" }> => frame.t === "commit",
    );
    let rebuilt = (staleState.body as { scene: Scene }).scene;
    for (const frame of tail) {
      const applied = applyOps(rebuilt, frame.ops, { requestId: frame.txnId });
      if (!applied.ok) throw new Error(applied.problem.message);
      rebuilt = applied.value.scene;
    }
    expect(canonicalJson(rebuilt)).toBe(canonicalJson(await sceneFromCommits(server, boardId)));
    await closeSocket(fresh.socket);
    await closeSocket(incremental.socket);
    await closeSocket(stale.socket);
  } finally {
    await server.close();
  }
});

it("S3: checkpoint threshold, digest, restart from checkpoint plus tail, receipts and tombstones", async () => {
  // The two servers share this database only for the duration of the restart test.
  const base = emptyTestStorage();
  let server: RunningServer | undefined;
  try {
    const storage = withRetainedStorage(base);
    server = await startTestServer({ storage, config: { checkpointCommits: 2 } });
    const { token, boardId } = await board(server);
    const opened = await open(server, boardId, token);
    for (const id of ["a", "b"]) {
      const frames = await submit(
        server,
        opened.socket,
        txn(boardId, `add-${id}`, [{ op: "node.add", node: node(id) }]),
      );
      expect(frames.at(-1)?.t).toBe("ack");
    }
    const checkpoint = await server.storage.getLatestCheckpoint(boardId, 1);
    if (!checkpoint) throw new Error("Missing checkpoint");
    expect(checkpoint.seq).toBe(2);
    expect(checkpoint.document.digest).toBe(canonicalDigestSync(checkpoint.document.scene));
    const before = canonicalJson(await sceneFromCommits(server, boardId));
    const removal = await submit(
      server,
      opened.socket,
      txn(boardId, "remove-a", [{ op: "node.remove", id: "a" }]),
    );
    expect(removal.at(-1)?.t).toBe("ack");
    const after = canonicalJson(await sceneFromCommits(server, boardId));
    await closeSocket(opened.socket);
    await server.close();
    server = undefined;

    server = await startTestServer({ storage, config: { checkpointCommits: 2 } });
    const restartedSession = await demoSession(server, "ian");
    const reopened = await open(server, boardId, restartedSession.token);
    const reset = reopened.frames.find(
      (frame): frame is Extract<ServerFrame, { t: "reset" }> => frame.t === "reset",
    );
    if (!reset) throw new Error("Missing reset");
    expect(reset.seq).toBe(2);
    const state = await request(server, "GET", reset.stateUrl, {
      token: restartedSession.token,
    });
    expect(state.status).toBe(200);
    const checkpointScene = (state.body as { scene: Scene }).scene;
    const commits = await server.storage.loadCommits(boardId, 1);
    expect(canonicalJson(replay(checkpointScene, commits, reset.seq))).toBe(after);
    expect(canonicalJson(replay(checkpointScene, commits, reset.seq))).not.toBe(before);

    const retry = await submit(
      server,
      reopened.socket,
      txn(boardId, "add-a", [{ op: "node.add", node: node("a") }]),
    );
    expect(retry.at(-1)).toMatchObject({ t: "ack", txnId: "add-a" });
    const resurrect = await submit(
      server,
      reopened.socket,
      txn(boardId, "resurrect", [{ op: "node.add", node: node("a") }]),
    );
    expect(resurrect[0]).toMatchObject({ t: "reject", problem: { code: "DELETED" } });
    await closeSocket(reopened.socket);
  } finally {
    try {
      await server?.close();
    } finally {
      await base.close();
    }
  }
});

it("S3: versions, preview, restore with epoch reset and permanent old-epoch rejection", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const { socket } = await open(server, boardId, token);
    await submit(server, socket, txn(boardId, "add-a", [{ op: "node.add", node: node("a") }]));
    const key = "version-key";
    const created = await request(server, "POST", `/api/v1/boards/${boardId}/versions`, {
      token,
      headers: { "idempotency-key": key },
      body: {},
    });
    expect(created.status).toBe(201);
    const version = created.body as { version: { versionId: string; epoch: number; seq: number } };
    expect(version.version.epoch).toBe(1);
    expect(version.version.seq).toBe(1);
    const replayVersion = await request(server, "POST", `/api/v1/boards/${boardId}/versions`, {
      token,
      headers: { "idempotency-key": key },
      body: {},
    });
    expect(replayVersion.status).toBe(201);
    expect(replayVersion.body).toEqual(created.body);
    await submit(server, socket, txn(boardId, "add-b", [{ op: "node.add", node: node("b") }]));
    const versions = await request(server, "GET", `/api/v1/boards/${boardId}/versions`, { token });
    expect(versions.status).toBe(200);
    expect((versions.body as { versions: { versionId: string }[] }).versions.length).toBe(1);

    const preview = await request(
      server,
      "GET",
      `/api/v1/boards/${boardId}/versions/${version.version.versionId}/preview`,
      { token },
    );
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({ expectedEpoch: 1, expectedSeq: 2 });
    const recorder = recordFrames(server, socket);
    const wrong = await request(
      server,
      "POST",
      `/api/v1/boards/${boardId}/versions/${version.version.versionId}/restore`,
      {
        token,
        headers: { "idempotency-key": "restore-wrong" },
        body: { expectedEpoch: 1, expectedSeq: 1 },
      },
    );
    expect(wrong.status).toBe(409);
    const restored = await request(
      server,
      "POST",
      `/api/v1/boards/${boardId}/versions/${version.version.versionId}/restore`,
      {
        token,
        headers: { "idempotency-key": "restore-right" },
        body: { expectedEpoch: 1, expectedSeq: 2 },
      },
    );
    expect(restored.status).toBe(200);
    expect(restored.body).toMatchObject({ epoch: 2, head: 0 });
    const history = await request(server, "GET", `/api/v1/boards/${boardId}/history/me`, { token });
    expect(history.body).toEqual({
      boardId,
      actorId: "ian",
      epoch: 2,
      asOfSeq: 0,
      revision: 0,
      undo: { kind: "unavailable", reason: "new-epoch" },
      redo: { kind: "unavailable", reason: "new-epoch" },
    });
    expect(await server.storage.loadActorHistory(boardId, 1, "ian")).toBeUndefined();
    const restoreRetry = await request(
      server,
      "POST",
      `/api/v1/boards/${boardId}/versions/${version.version.versionId}/restore`,
      {
        token,
        headers: { "idempotency-key": "restore-right" },
        body: { expectedEpoch: 1, expectedSeq: 2 },
      },
    );
    expect(restoreRetry.status).toBe(200);
    expect(restoreRetry.body).toEqual(restored.body);
    expect((await server.storage.getBoard(boardId))?.epoch).toBe(2);
    await recorder.waitFor((frames) =>
      frames.some((frame) => frame.t === "reset" && frame.epoch === 2 && frame.seq === 0),
    );
    recorder.stop();
    const state = await request(server, "GET", `/api/v1/boards/${boardId}/state?epoch=2&seq=0`, {
      token,
    });
    expect(state.status).toBe(200);
    expect((state.body as { scene: Scene }).scene.nodes.map(({ id }) => id)).toEqual(["a"]);
    const stale = await submit(
      server,
      socket,
      txn(boardId, "old", [{ op: "node.add", node: node("c") }], 0, 1),
    );
    expect(stale[0]).toMatchObject({ t: "reject", problem: { code: "STALE_EPOCH" } });
    const staleRetry = await submit(
      server,
      socket,
      txn(boardId, "old", [{ op: "node.add", node: node("c") }], 0, 1),
    );
    expect(staleRetry).toEqual(stale);
    await closeSocket(socket);
  } finally {
    await server.close();
  }
});

it("S3 C-04 TR-46 T4: undo is last-writer aware, grouped, one transaction, author-only and redoable", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const ian = await open(server, boardId, token);
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const yukiSession = await demoSession(server, "yuki");
    const yuki = await open(server, boardId, yukiSession.token);
    const fill = (value: string): SubmitOp => ({
      op: "field.set",
      target: "node",
      id: "n1",
      path: ["fill"],
      value,
    });
    const stroke = (value: string): SubmitOp => ({
      op: "field.set",
      target: "node",
      id: "n1",
      path: ["stroke"],
      value,
    });
    await submit(server, ian.socket, txn(boardId, "add", [{ op: "node.add", node: node("n1") }]));
    await submit(server, ian.socket, txn(boardId, "ian-fill", [fill("accent")]));
    await submit(server, yuki.socket, txn(boardId, "yuki-stroke", [stroke("danger")]));
    const beforeUndo = await server.storage.getBoard(boardId);
    const undo = await submit(
      server,
      ian.socket,
      historyRequest(boardId, "undo-fill", "undo", "ian-fill", 2),
    );
    expect(undo.at(-1)).toMatchObject({ t: "ack", outcome: "applied" });
    const afterUndo = await server.storage.getBoard(boardId);
    expect((afterUndo?.head ?? 0) - (beforeUndo?.head ?? 0)).toBe(1);
    const sceneAfterUndo = await sceneFromCommits(server, boardId);
    expect(sceneAfterUndo.nodes[0]?.props).toMatchObject({ fill: null, stroke: "danger" });
    const refused = await submit(
      server,
      yuki.socket,
      historyRequest(boardId, "yuki-undo", "undo", "ian-fill", 1),
    );
    expect(refused.at(-1)).toMatchObject({ t: "reject", problem: { code: "PERMISSION_DENIED" } });
    const redo = await submit(
      server,
      ian.socket,
      historyRequest(boardId, "redo-fill", "redo", "undo-fill", 3),
    );
    expect(redo.at(-1)).toMatchObject({ t: "ack", outcome: "applied" });
    expect((await sceneFromCommits(server, boardId)).nodes[0]?.props["fill"]).toBe("accent");
    await submit(server, yuki.socket, txn(boardId, "yuki-fill", [fill("warning")]));
    const staleUndo = await submit(
      server,
      ian.socket,
      historyRequest(boardId, "undo-fill-again", "undo", "redo-fill", 4),
    );
    expect(staleUndo.at(-1)).toMatchObject({ t: "ack", outcome: "noop" });
    expect(
      (staleUndo.at(-1) as unknown as { skipped: { field: string }[] }).skipped[0]?.field,
    ).toBe("fill");
    expect(
      (await request(server, "GET", `/api/v1/boards/${boardId}/history/me`, { token })).body,
    ).toMatchObject({
      revision: 5,
      undo: { kind: "target", txnId: "add" },
      redo: { kind: "unavailable", reason: "empty" },
    });
    const place = await submit(
      server,
      ian.socket,
      txn(boardId, "place", [
        {
          op: "node.place",
          id: "n1",
          parentId: null,
          order: "b",
          pose: { ...node("n1").pose, x: 10 },
        },
      ]),
    );
    expect(place.at(-1)?.t).toBe("ack");
    await submit(
      server,
      yuki.socket,
      txn(boardId, "independent-text", [
        {
          op: "text.replaceIf",
          at: { nodeId: "n1", field: "label" },
          expectedHash: sha256Utf8(""),
          text: "步行時間",
        },
      ]),
    );
    const undoPlace = await submit(
      server,
      ian.socket,
      historyRequest(boardId, "undo-place", "undo", "place", 6),
    );
    expect(undoPlace.at(-1)).toMatchObject({ t: "ack", outcome: "applied" });
    const restored = (await sceneFromCommits(server, boardId)).nodes[0];
    expect(restored?.order).toBe("h");
    expect(restored?.pose.x).toBe(0);
    expect(restored?.texts["label"]).toBe("步行時間");
    await closeSocket(ian.socket);
    await closeSocket(yuki.socket);
  } finally {
    await server.close();
  }
});

it("S3: a partially eligible undo reports the skipped field and applies the rest", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const ian = await open(server, boardId, token);
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const yukiSession = await demoSession(server, "yuki");
    const yuki = await open(server, boardId, yukiSession.token);
    const field = (path: string, value: string): SubmitOp => ({
      op: "field.set",
      target: "node",
      id: "n1",
      path: [path],
      value,
    });
    await submit(server, ian.socket, txn(boardId, "add", [{ op: "node.add", node: node("n1") }]));
    await submit(
      server,
      ian.socket,
      txn(boardId, "both", [field("fill", "accent"), field("stroke", "danger")]),
    );
    await submit(server, yuki.socket, txn(boardId, "yuki-stroke", [field("stroke", "warning")]));
    const result = await submit(
      server,
      ian.socket,
      historyRequest(boardId, "undo-both", "undo", "both", 2),
    );
    expect(result.at(-1)).toMatchObject({ t: "ack", outcome: "partial" });
    expect((result.at(-1) as unknown as { skipped: { field: string }[] }).skipped[0]?.field).toBe(
      "stroke",
    );
    expect((await sceneFromCommits(server, boardId)).nodes[0]?.props).toMatchObject({
      fill: null,
      stroke: "warning",
    });
    expect(
      (await request(server, "GET", `/api/v1/boards/${boardId}/history/me`, { token })).body,
    ).toMatchObject({
      revision: 3,
      undo: { kind: "target", txnId: "add" },
      redo: { kind: "target", txnId: "undo-both" },
    });
    const redo = await submit(
      server,
      ian.socket,
      historyRequest(boardId, "redo-both", "redo", "undo-both", 3),
    );
    expect(redo.at(-1)).toMatchObject({ t: "ack", outcome: "applied" });
    expect((await sceneFromCommits(server, boardId)).nodes[0]?.props).toMatchObject({
      fill: "accent",
      stroke: "warning",
    });
    await closeSocket(ian.socket);
    await closeSocket(yuki.socket);
  } finally {
    await server.close();
  }
});

it.each([false, true])(
  "restores a deleted source with its dangling object link (partial=%s)",
  async (partial) => {
    const server = await startTestServer();
    try {
      const { token, boardId } = await board(server);
      const { socket } = await open(server, boardId, token);
      const link = { kind: "node", id: "target" };
      const otherLink = partial ? link : { kind: "node", id: "source" };
      const linked = (id: string, destination: typeof link) => {
        const n = node(id);
        return { ...n, props: { ...n.props, link: destination } };
      };
      await submit(
        server,
        socket,
        txn(boardId, "add", [
          { op: "node.add", node: node("target") },
          { op: "node.add", node: linked("source", link) },
          { op: "node.add", node: linked("other", otherLink) },
        ]),
      );
      await submit(
        server,
        socket,
        txn(boardId, "remove-target", [{ op: "node.remove", id: "target" }]),
      );
      // Undo first restores the other link. Only the aggregate can resolve its forward
      // reference to source. A reference to the missing target must fall back and skip it.
      await submit(
        server,
        socket,
        txn(boardId, "remove-source", [
          { op: "node.remove", id: "source" },
          { op: "field.unset", target: "node", id: "other", path: ["link"] },
        ]),
      );
      const undo = await submit(
        server,
        socket,
        historyRequest(boardId, "undo-remove", "undo", "remove-source", 3),
      );
      expect(undo.at(-1)).toMatchObject({ t: "ack", outcome: partial ? "partial" : "applied" });
      const { nodes } = await sceneFromCommits(server, boardId);
      expect(nodes.find((n) => n.id === "source")?.props["link"]).toEqual(link);
      expect(nodes.find((n) => n.id === "other")?.props["link"]).toEqual(
        partial ? undefined : otherLink,
      );
      expect(await server.storage.loadTombstones(boardId, 1)).toEqual(["target"]);
      await closeSocket(socket);
    } finally {
      await server.close();
    }
  },
);

it("S3: undoing a deletion restores the node and clears its tombstone", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const { socket } = await open(server, boardId, token);
    await submit(server, socket, txn(boardId, "add", [{ op: "node.add", node: node("gone") }]));
    await submit(server, socket, txn(boardId, "remove", [{ op: "node.remove", id: "gone" }]));
    expect(await server.storage.loadTombstones(boardId, 1)).toContain("gone");
    const undo = await submit(
      server,
      socket,
      historyRequest(boardId, "undo-remove", "undo", "remove", 2),
    );
    expect(undo.at(-1)).toMatchObject({ t: "ack", outcome: "applied" });
    expect((await sceneFromCommits(server, boardId)).nodes.map(({ id }) => id)).toEqual(["gone"]);
    expect(await server.storage.loadTombstones(boardId, 1)).not.toContain("gone");
    await closeSocket(socket);
  } finally {
    await server.close();
  }
});

it("S3: a WIP-limit undo is skipped with the rule reason and one transaction", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const { socket } = await open(server, boardId, token);
    const boardNode = kanbanNode("blanco.kanban.board", "board", null, "h");
    const colA = kanbanNode("blanco.kanban.column", "col-a", "board", "i", { wipLimit: 2 });
    const colB = kanbanNode("blanco.kanban.column", "col-b", "board", "j", { wipLimit: null });
    const card1 = kanbanNode("blanco.kanban.card", "card-1", "col-a", "k");
    const card2 = kanbanNode("blanco.kanban.card", "card-2", "col-a", "l");
    await submit(
      server,
      socket,
      txn(boardId, "setup", [
        { op: "node.add", node: boardNode },
        { op: "node.add", node: colA },
        { op: "node.add", node: colB },
        { op: "node.add", node: card1 },
        { op: "node.add", node: card2 },
      ]),
    );
    await submit(
      server,
      socket,
      txn(boardId, "move-out", [{ op: "node.place", id: "card-1", parentId: "col-b", order: "m" }]),
    );
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const other = await open(server, boardId, (await demoSession(server, "yuki")).token);
    const card3 = kanbanNode("blanco.kanban.card", "card-3", "col-a", "n");
    await submit(server, other.socket, txn(boardId, "fill", [{ op: "node.add", node: card3 }]));
    const before = canonicalJson(await sceneFromCommits(server, boardId));
    const headBefore = (await server.storage.getBoard(boardId))?.head ?? 0;
    const undo = await submit(
      server,
      socket,
      historyRequest(boardId, "undo-move", "undo", "move-out", 2),
    );
    expect(undo.at(-1)).toMatchObject({ t: "ack", outcome: "noop" });
    expect(
      (undo.at(-1) as unknown as { skipped: { reason: string }[] }).skipped[0]?.reason,
    ).toContain("WIP limit exceeded: 3 > 2");
    expect((await server.storage.getBoard(boardId))?.head).toBe(headBefore + 1);
    expect(canonicalJson(await sceneFromCommits(server, boardId))).toBe(before);
    await closeSocket(socket);
    await closeSocket(other.socket);
  } finally {
    await server.close();
  }
});

it("S3: a checkpoint state never contains private rule state", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const secret = node("secret");
    const applied = await server.storage.commit({
      boardId,
      epoch: 1,
      seq: 1,
      txnId: "seed",
      actorId: "ian",
      ops: [{ op: "node.add", node: secret }],
      undo: [],
      removed: [],
      restored: [],
      privateWrites: [{ key: "vote:ian", value: { choice: "yes" } }],
      expectedHead: 0,
      receipt: {
        actorId: "ian",
        payloadDigest: new Uint8Array(32),
        epoch: 1,
        seq: 1,
        result: { t: "ack", txnId: "seed", epoch: 1, seq: 1, outcome: "applied" },
      },
      outbox: {
        kind: "commit",
        payload: {
          t: "commit",
          epoch: 1,
          seq: 1,
          txnId: "seed",
          actor: { id: "ian", name: "Ian" },
          at: 1,
          ops: [{ op: "node.add", node: secret }],
        },
      },
      audit: { kind: "commit", affected: ["secret"], outcome: "applied", requestId: "seed" },
    });
    expect(applied).toEqual({ kind: "committed" });
    const fresh = await open(server, boardId, token);
    const reset = fresh.frames.find(
      (frame): frame is Extract<ServerFrame, { t: "reset" }> => frame.t === "reset",
    );
    if (!reset) throw new Error("Missing reset");
    const state = await request(server, "GET", reset.stateUrl, { token });
    expect(state.status).toBe(200);
    expectSchema(server, "checkpoint", state.body);
    const text = JSON.stringify(state.body);
    expect(text).not.toContain("vote:ian");
    expect(text).not.toContain("choice");
    expect(text).toContain("secret");
    await closeSocket(fresh.socket);
  } finally {
    await server.close();
  }
});

it("S3: state and versions enforce viewer, editor and owner roles", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const owner = await open(server, boardId, token);
    await closeSocket(owner.socket);
    await server.storage.upsertMember(boardId, "yuki", "editor");
    await server.storage.upsertMember(boardId, "viewer", "viewer");
    const editor = await demoSession(server, "yuki");
    const viewer = await demoSession(server, "viewer");
    expect(
      (
        await request(server, "GET", `/api/v1/boards/${boardId}/state?epoch=1&seq=0`, {
          token: viewer.token,
        })
      ).status,
    ).toBe(200);
    expect(
      (await request(server, "GET", `/api/v1/boards/${boardId}/versions`, { token: viewer.token }))
        .status,
    ).toBe(200);
    expect(
      (
        await request(server, "POST", `/api/v1/boards/${boardId}/versions`, {
          token: viewer.token,
          headers: { "idempotency-key": "viewer-version" },
          body: {},
        })
      ).status,
    ).toBe(403);
    const created = await request(server, "POST", `/api/v1/boards/${boardId}/versions`, {
      token: editor.token,
      headers: { "idempotency-key": "editor-version" },
      body: {},
    });
    expect(created.status).toBe(201);
    const versionId = (created.body as { version: { versionId: string } }).version.versionId;
    expect(
      (
        await request(server, "GET", `/api/v1/boards/${boardId}/versions/${versionId}/preview`, {
          token: editor.token,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(server, "GET", `/api/v1/boards/${boardId}/versions/${versionId}/preview`, {
          token,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(server, "POST", `/api/v1/boards/${boardId}/versions/${versionId}/restore`, {
          token: editor.token,
          headers: { "idempotency-key": "editor-restore" },
          body: { expectedEpoch: 1, expectedSeq: 0 },
        })
      ).status,
    ).toBe(403);
  } finally {
    await server.close();
  }
});

it("S3: checkpoint thresholds are the documented 500 commits or 5 MiB", () => {
  expect(shouldCheckpoint(499, 5 * 1024 * 1024 - 1)).toBe(false);
  expect(shouldCheckpoint(500, 0)).toBe(true);
  expect(shouldCheckpoint(0, 5 * 1024 * 1024)).toBe(true);
});

it("TASK56-09: a same-epoch hello beyond head gets reset, not ready alone", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const first = await open(server, boardId, token);
    await submit(server, first.socket, txn(boardId, "add", [{ op: "node.add", node: node("a") }]));
    const ahead = await open(server, boardId, token, 1, 900);
    expect(ahead.frames.map((frame) => frame.t)).toContain("reset");
    expect(ahead.frames.find((frame) => frame.t === "ready")).toMatchObject({ epoch: 1, seq: 1 });
    const matching = await open(server, boardId, token, 1, 1);
    expect(matching.frames.map((frame) => frame.t)).not.toContain("reset");
    expect(matching.frames.find((frame) => frame.t === "ready")).toMatchObject({
      epoch: 1,
      seq: 1,
    });
    await closeSocket(first.socket);
    await closeSocket(ahead.socket);
    await closeSocket(matching.socket);
  } finally {
    await server.close();
  }
});

it("TASK56-01: connected clients get reset then ready before the restored prefix", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const connected = await open(server, boardId, token);
    await submit(
      server,
      connected.socket,
      txn(boardId, "add-a", [{ op: "node.add", node: node("a") }]),
    );
    const created = await request(server, "POST", `/api/v1/boards/${boardId}/versions`, {
      token,
      headers: { "idempotency-key": "v" },
      body: {},
    });
    expect(created.status).toBe(201);
    const versionId = (created.body as { version: { versionId: string } }).version.versionId;
    await submit(
      server,
      connected.socket,
      txn(boardId, "add-b", [{ op: "node.add", node: node("b") }]),
    );
    const preview = await request(
      server,
      "GET",
      `/api/v1/boards/${boardId}/versions/${versionId}/preview`,
      { token },
    );
    expect(preview.status).toBe(200);
    const expected = preview.body as { expectedEpoch: number; expectedSeq: number };
    const recorder = recordFrames(server, connected.socket);
    const restored = await request(
      server,
      "POST",
      `/api/v1/boards/${boardId}/versions/${versionId}/restore`,
      {
        token,
        headers: { "idempotency-key": "r" },
        body: { expectedEpoch: expected.expectedEpoch, expectedSeq: expected.expectedSeq },
      },
    );
    expect(restored.status).toBe(200);
    await recorder.waitFor((frames) =>
      frames.some((frame) => frame.t === "reset" && frame.epoch === 2 && frame.seq === 0),
    );
    await recorder.waitFor((frames) =>
      frames.some((frame) => frame.t === "ready" && frame.epoch === 2 && frame.seq === 0),
    );
    sendClientFrame(server, connected.socket, {
      t: "submit",
      txn: txn(boardId, "new-epoch", [{ op: "node.add", node: node("c") }], 0, 2),
    });
    await recorder.waitFor((frames) =>
      frames.some((frame) => frame.t === "ack" && frame.txnId === "new-epoch"),
    );
    recorder.stop();
    const readyIndex = recorder.frames.findIndex(
      (frame) => frame.t === "ready" && frame.epoch === 2 && frame.seq === 0,
    );
    const commitIndex = recorder.frames.findIndex(
      (frame) => frame.t === "commit" && frame.epoch === 2 && frame.seq === 1,
    );
    expect(readyIndex).toBeGreaterThanOrEqual(0);
    expect(commitIndex).toBeGreaterThan(readyIndex);
    await closeSocket(connected.socket);
  } finally {
    await server.close();
  }
});

it("TASK56-02: undoing a deletion publishes a replayable reset, not an unreplayable add", async () => {
  const server = await startTestServer({ config: { checkpointCommits: 2 } });
  try {
    const { token, boardId } = await board(server);
    const editor = await open(server, boardId, token);
    await submit(server, editor.socket, txn(boardId, "add", [{ op: "node.add", node: node("a") }]));
    await submit(server, editor.socket, txn(boardId, "remove", [{ op: "node.remove", id: "a" }]));
    const observer = await open(server, boardId, token);
    const recorder = recordFrames(server, observer.socket);
    const undo = await submit(
      server,
      editor.socket,
      historyRequest(boardId, "undo-remove", "undo", "remove", 2),
    );
    expect(undo.at(-1)).toMatchObject({ t: "ack", outcome: "applied" });
    await recorder.waitFor((frames) =>
      frames.some((frame) => frame.t === "reset" && frame.seq === 3),
    );
    await recorder.waitFor((frames) =>
      frames.some((frame) => frame.t === "ready" && frame.seq === 3),
    );
    recorder.stop();
    expect(recorder.frames.some((frame) => frame.t === "commit")).toBe(false);
    const state = await request(
      server,
      "GET",
      "/api/v1/boards/" + boardId + "/state?epoch=1&seq=3",
      {
        token,
      },
    );
    expect(state.status).toBe(200);
    expect((state.body as { scene: Scene }).scene.nodes.map(({ id }) => id)).toEqual(["a"]);
    expect((state.body as { tombstones: readonly string[] }).tombstones).toEqual([]);
    await closeSocket(observer.socket);
    const reopened = await open(server, boardId, token, 1, 2);
    expect(reopened.frames.slice(1)).toEqual(withoutActivityNotices(recorder.frames));
    expect(reopened.frames.filter(({ t }) => t === "commit")).toEqual([]);
    const atReset = await open(server, boardId, token, 1, 3);
    expect(atReset.frames.map(({ t }) => t)).toEqual(["welcome", "ready"]);
    const followUp = txn(boardId, "follow-up", [
      { op: "field.set", target: "node", id: "a", path: ["fill"], value: "accent" },
    ]);
    const liveFollowUp = await submit(server, editor.socket, followUp);
    const catchingUp = await open(server, boardId, token, 1, 2);
    expect(catchingUp.frames.map(({ t }) => t)).toEqual(["welcome", "reset", "commit", "ready"]);
    const tail = catchingUp.frames.find((frame) => frame.t === "commit");
    expect(tail?.txnId).toBe(followUp.id);
    expect(tail?.ops).toEqual(liveFollowUp.find((frame) => frame.t === "commit")?.ops);
    await closeSocket(catchingUp.socket);
    await closeSocket(atReset.socket);
    await closeSocket(reopened.socket);
    await closeSocket(editor.socket);
  } finally {
    await server.close();
  }
});

it("TASK56-03: undo respects later edge property writes in both directions", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const ian = await open(server, boardId, token);
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const yukiSession = await demoSession(server, "yuki");
    const yuki = await open(server, boardId, yukiSession.token);
    await submit(
      server,
      ian.socket,
      txn(boardId, "nodes", [
        { op: "node.add", node: node("a") },
        { op: "node.add", node: node("b") },
      ]),
    );
    const first = edge(
      "e1",
      { kind: "bound", target: "a", portId: "e", fallback: { x: 0, y: 0 } },
      { kind: "point", x: 200, y: 100 },
      { route: "straight" },
    );
    await submit(server, ian.socket, txn(boardId, "create", [first]));
    await submit(
      server,
      ian.socket,
      txn(boardId, "endpoint", [
        edge(
          "e1",
          { kind: "bound", target: "a", portId: "e", fallback: { x: 0, y: 0 } },
          { kind: "point", x: 240, y: 120 },
          { route: "straight" },
        ),
      ]),
    );
    await submit(
      server,
      yuki.socket,
      txn(boardId, "route", [
        { op: "field.set", target: "edge", id: "e1", path: ["route"], value: "elbow" },
      ]),
    );
    const undo = await submit(
      server,
      ian.socket,
      historyRequest(boardId, "undo-endpoint", "undo", "endpoint", 3),
    );
    expect(undo.at(-1)).toMatchObject({ t: "ack", outcome: "noop" });
    const after = (await sceneFromCommits(server, boardId)).edges.find(({ id }) => id === "e1");
    expect(after?.props["route"]).toBe("elbow");
    expect(after?.b).toMatchObject({ kind: "point", x: 240, y: 120 });

    const second = edge(
      "e2",
      { kind: "bound", target: "a", portId: "e", fallback: { x: 0, y: 0 } },
      { kind: "point", x: 200, y: 100 },
      { route: "straight" },
    );
    await submit(server, ian.socket, txn(boardId, "create2", [second]));
    await submit(
      server,
      ian.socket,
      txn(boardId, "route2", [
        { op: "field.set", target: "edge", id: "e2", path: ["route"], value: "elbow" },
      ]),
    );
    await submit(
      server,
      yuki.socket,
      txn(boardId, "edge2", [
        edge(
          "e2",
          { kind: "bound", target: "a", portId: "e", fallback: { x: 0, y: 0 } },
          { kind: "point", x: 200, y: 100 },
          { route: "straight" },
        ),
      ]),
    );
    const undo2 = await submit(
      server,
      ian.socket,
      historyRequest(boardId, "undo-route2", "undo", "route2", 6),
    );
    expect(undo2.at(-1)).toMatchObject({ t: "ack", outcome: "noop" });
    expect(
      (await sceneFromCommits(server, boardId)).edges.find(({ id }) => id === "e2")?.props["route"],
    ).toBe("straight");
    await closeSocket(ian.socket);
    await closeSocket(yuki.socket);
  } finally {
    await server.close();
  }
});

it("TASK56-04: an atomic two-card WIP swap can be undone as one transaction", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const { socket } = await open(server, boardId, token);
    await submit(
      server,
      socket,
      txn(boardId, "setup", [
        { op: "node.add", node: kanbanNode("blanco.kanban.board", "board", null, "h") },
        {
          op: "node.add",
          node: kanbanNode("blanco.kanban.column", "col-a", "board", "i", { wipLimit: 1 }),
        },
        {
          op: "node.add",
          node: kanbanNode("blanco.kanban.column", "col-b", "board", "j", { wipLimit: 1 }),
        },
        { op: "node.add", node: kanbanNode("blanco.kanban.card", "card-1", "col-a", "k") },
        { op: "node.add", node: kanbanNode("blanco.kanban.card", "card-2", "col-b", "l") },
      ]),
    );
    await submit(
      server,
      socket,
      txn(boardId, "swap", [
        { op: "node.place", id: "card-1", parentId: "col-b", order: "k" },
        { op: "node.place", id: "card-2", parentId: "col-a", order: "l" },
      ]),
    );
    const undo = await submit(
      server,
      socket,
      historyRequest(boardId, "undo-swap", "undo", "swap", 2),
    );
    expect(undo.at(-1)).toMatchObject({ t: "ack", outcome: "applied" });
    const scene = await sceneFromCommits(server, boardId);
    expect(scene.nodes.find(({ id }) => id === "card-1")?.parentId).toBe("col-a");
    expect(scene.nodes.find(({ id }) => id === "card-2")?.parentId).toBe("col-b");
    await closeSocket(socket);
  } finally {
    await server.close();
  }
});

it("TASK56-05: a checkpoint whose durable replay differs from the live scene is refused", async () => {
  const base = emptyTestStorage();
  const storage = withCommit(base, async (input) =>
    input.seq === 1 ? base.commit({ ...input, ops: [] }) : base.commit(input),
  );
  const server = await startTestServer({ storage, config: { checkpointCommits: 1 } });
  try {
    const { token, boardId } = await board(server);
    const first = await open(server, boardId, token);
    const ack = await submit(
      server,
      first.socket,
      txn(boardId, "add", [{ op: "node.add", node: node("a") }]),
    );
    expect(ack.at(-1)?.t).toBe("ack");
    const checkpoint = await server.storage.getLatestCheckpoint(boardId, 1);
    expect(checkpoint?.seq ?? 0).toBe(0);
    const fresh = await open(server, boardId, token);
    const reset = fresh.frames.find(
      (frame): frame is Extract<ServerFrame, { t: "reset" }> => frame.t === "reset",
    );
    if (!reset) throw new Error("Missing reset");
    expect(reset.seq).toBe(0);
    const state = await request(server, "GET", reset.stateUrl, { token });
    expect((state.body as { scene: Scene }).scene.nodes).toEqual([]);
    await closeSocket(first.socket);
    await closeSocket(fresh.socket);
  } finally {
    await server.close();
  }
});

it("TASK56-06: an atomic history commit rolls back when its link cannot be written", async () => {
  const base = emptyTestStorage();
  let fail = true;
  const wrapped = withCommit(base, async (input) => {
    const link = (input as { historyLink?: HistoryLink }).historyLink;
    if (fail && link) {
      fail = false;
      return base.commit({
        ...input,
        historyLink: { ...link, kind: "invalid" as HistoryLink["kind"] },
      });
    }
    return base.commit(input);
  });
  const storage = {
    ...wrapped,
    async recordHistoryLink(input: HistoryLink) {
      if (fail) {
        fail = false;
        throw new Error("link failure");
      }
      return base.recordHistoryLink(input);
    },
  };
  const server = await startTestServer({ storage });
  try {
    const { token, boardId } = await board(server);
    const { socket } = await open(server, boardId, token);
    await submit(server, socket, txn(boardId, "add", [{ op: "node.add", node: node("a") }]));
    const headBefore = (await server.storage.getBoard(boardId))?.head ?? 0;
    const failed = await submit(
      server,
      socket,
      historyRequest(boardId, "undo-add", "undo", "add", 1),
    );
    expect(failed.at(-1)).toMatchObject({ t: "reject", problem: { retryable: true } });
    expect((await server.storage.getBoard(boardId))?.head).toBe(headBefore);
    expect(await server.storage.getHistoryLink(boardId, "undo-add")).toBeUndefined();
    const retry = await submit(
      server,
      socket,
      historyRequest(boardId, "undo-add", "undo", "add", 1),
    );
    expect(retry.at(-1)).toMatchObject({ t: "ack", outcome: "applied" });
    expect(await server.storage.getHistoryLink(boardId, "undo-add")).toMatchObject({
      kind: "undo",
    });
    await closeSocket(socket);
  } finally {
    await server.close();
  }
});

it("TASK56-07: version idempotency is scoped to the board", async () => {
  const server = await startTestServer();
  try {
    const session = await demoSession(server, "ian");
    const a = await createBoard(server, session.token, "A");
    const b = await createBoard(server, session.token, "B");
    const body = { name: "Named" };
    const aVersion = await request(server, "POST", `/api/v1/boards/${a.board.boardId}/versions`, {
      token: session.token,
      headers: { "idempotency-key": "same" },
      body,
    });
    const bVersion = await request(server, "POST", `/api/v1/boards/${b.board.boardId}/versions`, {
      token: session.token,
      headers: { "idempotency-key": "same" },
      body,
    });
    expect(aVersion.status).toBe(201);
    expect(bVersion.status).toBe(201);
    const aBody = aVersion.body as { version: { versionId: string; boardId: string } };
    const bBody = bVersion.body as { version: { versionId: string; boardId: string } };
    expect(aBody.version.boardId).toBe(a.board.boardId);
    expect(bBody.version.boardId).toBe(b.board.boardId);
    expect(aBody.version.versionId).not.toBe(bBody.version.versionId);
  } finally {
    await server.close();
  }
});

it("TASK56-08: restore closes an old Workshop round and new votes need a new round", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const { socket } = await open(server, boardId, token);
    await submit(
      server,
      socket,
      txn(boardId, "round", [
        {
          op: "node.add",
          node: workshopNode(
            "blanco.workshop.round",
            "round-old",
            {
              budgetPerMember: 2,
              deadline: null,
              closed: false,
              localPractice: false,
            },
            { title: "Old round" },
          ),
        },
        {
          op: "node.add",
          node: workshopNode("blanco.workshop.candidate", "candidate-old", {
            roundId: "round-old",
            ideaId: "idea-old",
            votes: {},
          }),
        },
      ]),
    );
    await submit(
      server,
      socket,
      txn(boardId, "vote", [
        {
          op: "domain.run",
          command: "blanco.workshop.vote",
          input: { roundId: "round-old", ideaId: "idea-old", delta: 1 },
        },
      ]),
    );
    const created = await request(server, "POST", `/api/v1/boards/${boardId}/versions`, {
      token,
      headers: { "idempotency-key": "workshop-version" },
      body: {},
    });
    expect(created.status).toBe(201);
    const versionId = (created.body as { version: { versionId: string } }).version.versionId;
    await submit(
      server,
      socket,
      txn(boardId, "close", [
        { op: "field.set", target: "node", id: "round-old", path: ["closed"], value: true },
      ]),
    );
    const preview = await request(
      server,
      "GET",
      `/api/v1/boards/${boardId}/versions/${versionId}/preview`,
      { token },
    );
    const expected = preview.body as { expectedEpoch: number; expectedSeq: number };
    const restored = await request(
      server,
      "POST",
      `/api/v1/boards/${boardId}/versions/${versionId}/restore`,
      {
        token,
        headers: { "idempotency-key": "workshop-restore" },
        body: { expectedEpoch: expected.expectedEpoch, expectedSeq: expected.expectedSeq },
      },
    );
    expect(restored.status).toBe(200);
    expect([...(await server.storage.loadPrivateState(boardId, 2))]).toEqual([]);
    expect(
      (await request(server, "GET", `/api/v1/boards/${boardId}/history/me`, { token })).body,
    ).toMatchObject({
      epoch: 2,
      revision: 0,
      undo: { kind: "unavailable", reason: "new-epoch" },
      redo: { kind: "unavailable", reason: "new-epoch" },
    });
    expect(
      (
        await submit(server, socket, historyRequest(boardId, "stale-vote-undo", "undo", "vote", 2))
      ).at(-1),
    ).toMatchObject({
      t: "reject",
      problem: { code: "STALE_EPOCH" },
    });
    const oldVote = await submit(
      server,
      socket,
      txn(
        boardId,
        "old-vote",
        [
          {
            op: "domain.run",
            command: "blanco.workshop.vote",
            input: { roundId: "round-old", ideaId: "idea-old", delta: 1 },
          },
        ],
        0,
        2,
      ),
    );
    expect(oldVote.at(-1)).toMatchObject({
      t: "reject",
      problem: { code: "RULE_VIOLATION", message: "Voting round is closed" },
    });
    await submit(
      server,
      socket,
      txn(
        boardId,
        "new-round",
        [
          {
            op: "node.add",
            node: workshopNode(
              "blanco.workshop.round",
              "round-new",
              {
                budgetPerMember: 2,
                deadline: null,
                closed: false,
                localPractice: false,
              },
              { title: "New round" },
            ),
          },
          {
            op: "node.add",
            node: workshopNode("blanco.workshop.candidate", "candidate-new", {
              roundId: "round-new",
              ideaId: "idea-new",
              votes: {},
            }),
          },
        ],
        0,
        2,
      ),
    );
    const newVote = await submit(
      server,
      socket,
      txn(
        boardId,
        "new-vote",
        [
          {
            op: "domain.run",
            command: "blanco.workshop.vote",
            input: { roundId: "round-new", ideaId: "idea-new", delta: 1 },
          },
        ],
        0,
        2,
      ),
    );
    expect(newVote.at(-1)).toMatchObject({ t: "ack", outcome: "applied" });
    await closeSocket(socket);
  } finally {
    await server.close();
  }
});

it("TASK56-05: restart uses a nonempty restored checkpoint at seq 0", async () => {
  const directory = await tempDatabase();
  let server: RunningServer | undefined;
  try {
    server = await startTestServer({ config: { databaseUrl: directory } });
    const { token, boardId } = await board(server);
    const { socket } = await open(server, boardId, token);
    await submit(server, socket, txn(boardId, "add-a", [{ op: "node.add", node: node("a") }]));
    const created = await request(server, "POST", `/api/v1/boards/${boardId}/versions`, {
      token,
      headers: { "idempotency-key": "restart-version" },
      body: {},
    });
    const versionId = (created.body as { version: { versionId: string } }).version.versionId;
    await submit(server, socket, txn(boardId, "add-b", [{ op: "node.add", node: node("b") }]));
    const preview = await request(
      server,
      "GET",
      `/api/v1/boards/${boardId}/versions/${versionId}/preview`,
      { token },
    );
    const expected = preview.body as { expectedEpoch: number; expectedSeq: number };
    const restored = await request(
      server,
      "POST",
      `/api/v1/boards/${boardId}/versions/${versionId}/restore`,
      {
        token,
        headers: { "idempotency-key": "restart-restore" },
        body: { expectedEpoch: expected.expectedEpoch, expectedSeq: expected.expectedSeq },
      },
    );
    expect(restored.status).toBe(200);
    await closeSocket(socket);
    await server.close();
    server = undefined;
    server = await startTestServer({ config: { databaseUrl: directory } });
    const restarted = await demoSession(server, "ian");
    const fresh = await open(server, boardId, restarted.token);
    const reset = fresh.frames.find(
      (frame): frame is Extract<ServerFrame, { t: "reset" }> => frame.t === "reset",
    );
    if (!reset) throw new Error("Missing reset");
    expect(reset.epoch).toBe(2);
    expect(reset.seq).toBe(0);
    const state = await request(server, "GET", reset.stateUrl, { token: restarted.token });
    expect((state.body as { scene: Scene }).scene.nodes.map(({ id }) => id)).toEqual(["a"]);
    const touched = await submit(
      server,
      fresh.socket,
      txn(boardId, "touch-a", [{ op: "node.place", id: "a", parentId: null, order: "b" }], 0, 2),
    );
    expect(touched.at(-1)).toMatchObject({ t: "ack" });
    await closeSocket(fresh.socket);
  } finally {
    await server?.close();
    await removeFixtureDirectory(directory);
  }
});

it.each(["text", "endpoint"] as const)(
  "TASK56-11 R-25: newer %s writes leave independent edge data intact",
  async (newer) => {
    const server = await startTestServer();
    try {
      const { token, boardId } = await board(server);
      const ian = await open(server, boardId, token);
      await server.storage.upsertMember(boardId, "yuki", "editor");
      const yuki = await open(server, boardId, (await demoSession(server, "yuki")).token);
      const edge: Extract<SubmitOp, { op: "edge.put" }> = {
        op: "edge.put",
        id: "edge",
        type: "core.connector",
        v: 1,
        order: "h",
        a: { kind: "point", x: 1, y: 2 },
        b: { kind: "point", x: 2, y: 3 },
        props: { route: "straight", startArrow: "none", endArrow: "arrow" },
        texts: { label: "Original" },
      };
      const move: SubmitOp = { ...edge, b: { kind: "point", x: 9, y: 3 } };
      const label: SubmitOp = {
        op: "text.replaceIf",
        at: { edgeId: edge.id, field: "label" },
        expectedHash: sha256Utf8("Original"),
        text: "New label",
      };
      const cases = newer === "text" ? [move, label] : [label, move];
      for (const [socket, id, op] of [
        [ian.socket, "add", edge],
        [ian.socket, "ian-change", cases[0]],
        [yuki.socket, "yuki-change", cases[1]],
      ] as const) {
        if (!op) throw new Error("Missing fixture operation");
        expect((await submit(server, socket, txn(boardId, id, [op]))).at(-1)).toMatchObject({
          t: "ack",
        });
      }
      const inverse = await submit(
        server,
        ian.socket,
        historyRequest(boardId, "undo-edge", "undo", "ian-change", 2),
      );
      if (newer === "endpoint") {
        expect(inverse.at(-1)).toMatchObject({ t: "reject", problem: { code: "CONFLICT" } });
        expect((await sceneFromCommits(server, boardId)).edges[0]).toMatchObject({
          b: { kind: "point", x: 9, y: 3 },
          texts: { label: "New label" },
        });
        return;
      }
      expect(inverse.at(-1)).toMatchObject({ t: "ack", outcome: "applied", seq: 4 });
      expect((await sceneFromCommits(server, boardId)).edges[0]).toMatchObject({
        b: { kind: "point", x: 2, y: 3 },
        texts: { label: "New label" },
      });
      expect(inverse.map(({ t }) => t)).toEqual(["commit", "ack"]);
    } finally {
      await server.close();
    }
  },
);

it("TASK56-10: a deletion-undo checkpoint stays hidden until verified without changing its durable ack", async () => {
  const base = emptyTestStorage();
  const delegated = withCommit(base, (input) => base.commit(input));
  let signalEntered!: () => void;
  let release!: () => void;
  const entered = new Promise<void>((resolve) => {
    signalEntered = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let first = true;
  let omitUndo = true;
  const storage = {
    ...delegated,
    async loadCommits(boardId: string, epoch: number) {
      const stored = await base.loadCommits(boardId, epoch);
      if (!omitUndo || !stored.some(({ txnId }) => txnId === "undo-remove")) return stored;
      if (first) {
        first = false;
        signalEntered();
        await gate;
      }
      return stored.map((commit) =>
        commit.txnId === "undo-remove" ? { ...commit, ops: [] } : commit,
      );
    },
  };
  const warning = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const server = await startTestServer({ storage, config: { checkpointCommits: 2 } });
  try {
    const { token, boardId } = await board(server);
    const editor = await open(server, boardId, token);
    await submit(server, editor.socket, txn(boardId, "add", [{ op: "node.add", node: node("a") }]));
    await submit(server, editor.socket, txn(boardId, "remove", [{ op: "node.remove", id: "a" }]));
    const undo = historyRequest(boardId, "undo-remove", "undo", "remove", 2);
    const pending = submit(server, editor.socket, undo);
    await entered;
    const state = `/api/v1/boards/${boardId}/state?epoch=1&seq=3`;
    const during = await request(server, "GET", state, { token });
    release();
    const frames = await pending;
    expect(during.status).toBe(404);
    expect(frames).toEqual([{ t: "ack", txnId: undo.id, epoch: 1, seq: 3, outcome: "applied" }]);
    expect(await base.getLatestCheckpoint(boardId, 1)).toMatchObject({ seq: 2 });
    expect((await request(server, "GET", state, { token })).status).toBe(404);
    expect((await base.getBoard(boardId))?.head).toBe(3);
    expect((await base.getReceipt(boardId, undo.id))?.result).toEqual(frames[0]);
    expect(await submit(server, editor.socket, undo)).toEqual(frames);
    const blockedVersion = await request(server, "POST", `/api/v1/boards/${boardId}/versions`, {
      token,
      headers: { "idempotency-key": "verify-gate" },
      body: {},
    });
    expect(blockedVersion.status).toBe(503);
    expect(await base.listVersions(boardId)).toEqual([]);
    expect(warning.mock.calls).toContainEqual(["Checkpoint verification failed\n"]);
    for (const args of warning.mock.calls)
      expect(args).toEqual(["Checkpoint verification failed\n"]);

    omitUndo = false;
    const existingPeer = recordFrames(server, editor.socket);
    try {
      const reader = await open(server, boardId, token, 1, 2);
      expect(reader.frames.find((frame) => frame.t === "reset")).toMatchObject({ seq: 3 });
      await existingPeer.waitFor((frames) => frames.at(-1)?.t === "ready");
      expect(existingPeer.frames).toEqual(reader.frames.slice(1));
    } finally {
      existingPeer.stop();
    }
    expect((await request(server, "GET", state, { token })).body).toMatchObject({
      scene: { nodes: [{ id: "a" }] },
      tombstones: [],
    });
  } finally {
    release();
    warning.mockRestore();
    await server.close();
  }
});

it("TASK56-12: a digest match cannot hide a missing stored sequence", async () => {
  const base = emptyTestStorage();
  const delegated = withCommit(base, (input) => base.commit(input));
  const storage = {
    ...delegated,
    async loadCommits(boardId: string, epoch: number) {
      return (await base.loadCommits(boardId, epoch)).filter(({ seq }) => seq !== 2);
    },
  };
  const warning = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const server = await startTestServer({ storage, config: { checkpointCommits: 3 } });
  try {
    const { token, boardId } = await board(server);
    const editor = await open(server, boardId, token);
    const fill = (value: string): SubmitOp => ({
      op: "field.set",
      target: "node",
      id: "a",
      path: ["fill"],
      value,
    });
    await submit(server, editor.socket, txn(boardId, "add", [{ op: "node.add", node: node("a") }]));
    await submit(server, editor.socket, txn(boardId, "first-fill", [fill("accent")]));
    const latest = await submit(
      server,
      editor.socket,
      txn(boardId, "second-fill", [fill("danger")]),
    );
    expect(latest.map(({ t }) => t)).toEqual(["commit", "ack"]);
    expect(latest.at(-1)).toMatchObject({ seq: 3, outcome: "applied" });
    expect(await base.getLatestCheckpoint(boardId, 1)).toMatchObject({ seq: 0 });
    expect(warning).toHaveBeenCalledExactlyOnceWith("Checkpoint verification failed\n");
  } finally {
    warning.mockRestore();
    await server.close();
  }
});

it("R-25 C-04 T-03 T-06: authoritative heads reject stale revisions and targets but replay receipts", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const { socket } = await open(server, boardId, token);
    const path = `/api/v1/boards/${boardId}/history/me`;
    const heads = async () => (await request(server, "GET", path, { token })).body;
    const target = (txnId: string) => ({ kind: "target", txnId });
    const empty = { kind: "unavailable", reason: "empty" };
    expect(await heads()).toEqual({
      boardId,
      actorId: "ian",
      epoch: 1,
      asOfSeq: 0,
      revision: 0,
      undo: empty,
      redo: empty,
    });
    const rival = await demoSession(server, "yuki");
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const other = await open(server, boardId, rival.token);
    await submit(server, socket, txn(boardId, "first", [{ op: "node.add", node: node("a") }]));
    await submit(server, socket, txn(boardId, "second", [{ op: "node.add", node: node("b") }]));
    await submit(
      server,
      other.socket,
      txn(boardId, "other", [{ op: "node.add", node: node("c") }]),
    );
    expect(await heads()).toMatchObject({
      asOfSeq: 3,
      revision: 2,
      undo: target("second"),
      redo: empty,
    });
    const sameValue = await submit(
      server,
      socket,
      txn(boardId, "same-value", [
        { op: "field.set", target: "node", id: "a", path: ["fill"], value: null },
      ]),
    );
    expect(sameValue.at(-1)).toMatchObject({ t: "ack", seq: 4 });
    expect(await heads()).toMatchObject({
      asOfSeq: 4,
      revision: 2,
      undo: target("second"),
      redo: empty,
    });
    const conflict = {
      t: "reject",
      problem: { code: "CONFLICT", message: "History changed. Refresh and try again." },
    };
    expect(
      (
        await submit(server, socket, historyRequest(boardId, "stale-revision", "undo", "second", 1))
      ).at(-1),
    ).toMatchObject(conflict);
    expect(
      (await submit(server, socket, historyRequest(boardId, "stale-head", "undo", "first", 2))).at(
        -1,
      ),
    ).toMatchObject(conflict);
    expect(await heads()).toMatchObject({
      asOfSeq: 4,
      revision: 2,
      undo: target("second"),
      redo: empty,
    });
    const attempt = historyRequest(boardId, "undo-second", "undo", "second", 2);
    const accepted = (await submit(server, socket, attempt)).at(-1);
    expect(accepted).toMatchObject({ t: "ack", outcome: "applied", seq: 5 });
    expect(await heads()).toMatchObject({
      revision: 3,
      undo: target("first"),
      redo: target("undo-second"),
    });
    expect((await submit(server, socket, attempt)).at(-1)).toEqual(accepted);
    expect(
      (
        await submit(server, socket, historyRequest(boardId, "undo-second", "undo", "second", 3))
      ).at(-1),
    ).toMatchObject({ t: "reject", problem: { code: "ID_REUSE" } });
    expect(
      (await submit(server, socket, historyRequest(boardId, "wrong-redo", "redo", "second", 3))).at(
        -1,
      ),
    ).toMatchObject(conflict);
    expect(
      (
        await submit(
          server,
          socket,
          historyRequest(boardId, "redo-second", "redo", "undo-second", 3),
        )
      ).at(-1),
    ).toMatchObject({ t: "ack", outcome: "applied", seq: 6 });
    expect(await heads()).toMatchObject({ revision: 4, undo: target("redo-second"), redo: empty });
    expect((await request(server, "GET", path, { token: rival.token })).body).toMatchObject({
      actorId: "yuki",
      revision: 1,
      undo: target("other"),
      redo: empty,
    });
    expect((await request(server, "GET", path, { token })).headers["cache-control"]).toBe(
      "private, no-store",
    );
    expect((await request(server, "GET", path)).status).toBe(401);
    const viewer = await demoSession(server, "viewer");
    expect((await request(server, "GET", path, { token: viewer.token })).status).toBe(404);
    await server.storage.upsertMember(boardId, "viewer", "viewer");
    expect((await request(server, "GET", path, { token: viewer.token })).status).toBe(403);
    await closeSocket(socket);
    await closeSocket(other.socket);
  } finally {
    await server.close();
  }
});

it("TASK-91 hard rule 9 R-25: a demoted author's history Undo resend replays without moving heads", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const { socket } = await open(server, boardId, token);
    await submit(server, socket, txn(boardId, "add", [{ op: "node.add", node: node("a") }]));
    const undo = historyRequest(boardId, "undo-add", "undo", "add", 1);
    const first = await submit(server, socket, undo);
    const ack = first.at(-1);
    expect(ack).toMatchObject({ t: "ack", txnId: "undo-add", seq: 2, outcome: "applied" });
    await server.storage.upsertMember(boardId, "ian", "viewer");
    const replay = await submit(server, socket, undo);
    expect(replay).toEqual([ack]);
    expect(await server.storage.loadCommits(boardId, 1)).toHaveLength(2);
    expect((await server.storage.getBoard(boardId))?.head).toBe(2);
    expect(await server.storage.loadActorHistory(boardId, 1, "ian")).toMatchObject({
      revision: 2,
      undo: { entries: [], trimmed: false },
      redo: { entries: ["undo-add"], trimmed: false },
    });
    await closeSocket(socket);
  } finally {
    await server.close();
  }
});

function historyRequest(
  boardId: string,
  id: string,
  action: "undo" | "redo",
  target: string,
  expectedRevision: number,
) {
  const op = {
    op: action === "undo" ? ("history.undo" as const) : ("history.redo" as const),
    txnId: target,
    expectedRevision,
  };
  return { boardId, id, epoch: 1, baseSeq: 0, ops: [op] };
}

it("R-25 T-03: keeps 100 undo entries and explains going past the cap", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const { socket } = await open(server, boardId, token);
    for (let i = 0; i <= 100; i++) {
      const id = `item-${String(i)}`;
      expect(
        (
          await submit(
            server,
            socket,
            txn(boardId, id, [{ op: "node.add", node: node(id, null, `h${i.toString(36)}h`) }]),
          )
        ).at(-1),
      ).toMatchObject({ t: "ack" });
    }
    for (let i = 100; i >= 1; i--) {
      expect(
        (
          await submit(
            server,
            socket,
            historyRequest(boardId, `undo-${String(i)}`, "undo", `item-${String(i)}`, 201 - i),
          )
        ).at(-1),
      ).toMatchObject({ t: "ack", outcome: "applied" });
    }
    const result = await request(server, "GET", `/api/v1/boards/${boardId}/history/me`, { token });
    expect(result.body).toMatchObject({
      revision: 201,
      undo: { kind: "unavailable", reason: "expired" },
      redo: { kind: "target", txnId: "undo-1" },
    });
    await closeSocket(socket);
  } finally {
    await server.close();
  }
}, 60_000);

it("R-25 T-06: refuses protocol 1 before welcome", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await board(server);
    const ticket = await issueTicket(server, token, boardId);
    const socket = connect(server, boardId);
    await waitOpen(socket);
    const recorder = recordFrames(server, socket);
    socket.send(
      JSON.stringify({ t: "hello", ticket: ticket.ticket, protocol: 1, epoch: 0, since: 0 }),
    );
    await recorder.waitFor((frames) => frames.some((frame) => frame.t === "error"));
    expect(recorder.frames).toHaveLength(1);
    expect(recorder.frames[0]).toMatchObject({
      t: "error",
      problem: { code: "INCOMPATIBLE_VERSION" },
    });
    recorder.stop();
    await closeSocket(socket);
  } finally {
    await server.close();
  }
});

it("R-25 U-02 C-04: a private-writing vote clears Redo, and Undo frees the last point", async () => {
  const server = await startTestServer();
  try {
    const room = await workshopRoom(server, 1);
    await room.send(room.ian, "draw", [{ op: "node.add", node: node("a") }]);
    expect(await room.act(room.ian, room.ownerToken, "undo", "undo-draw")).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.heads(room.ownerToken)).toMatchObject({
      revision: 3,
      redo: { kind: "target", txnId: "undo-draw" },
    });
    expect(await room.send(room.ian, "vote", [vote("a")])).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.heads(room.ownerToken)).toMatchObject({
      revision: 4,
      undo: { kind: "target", txnId: "vote" },
      redo: { kind: "unavailable", reason: "empty" },
    });
    expect(await room.spent("ian")).toBe(1);
    expect(await room.act(room.ian, room.ownerToken, "undo", "undo-vote")).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.spent("ian")).toBe(0);
    expect(await room.votes("a")).toEqual({});
    expect(await room.send(room.ian, "vote-two", [vote("b")])).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.spent("ian")).toBe(1);
    expect(await room.votes("b")).toEqual({ ian: 1 });
    await room.close();
  } finally {
    await server.close();
  }
});

function workshopSetup(budgetPerMember: number, deadline: number | null = null): SubmitOp[] {
  return [
    {
      op: "node.add",
      node: workshopNode("blanco.workshop.round", "round", { budgetPerMember, deadline }),
    },
    ...["a", "b"].map((ideaId): SubmitOp => ({
      op: "node.add",
      node: workshopNode("blanco.workshop.candidate", `candidate-${ideaId}`, {
        roundId: "round",
        ideaId,
      }),
    })),
  ];
}

function vote(ideaId: string, delta: 1 | -1 = 1): SubmitOp {
  return {
    op: "domain.run",
    command: "blanco.workshop.vote",
    input: { roundId: "round", ideaId, delta },
  };
}

async function workshopRoom(server: RunningServer, budget: number, deadline?: number) {
  const owner = await board(server);
  const member = await demoSession(server, "yuki");
  await server.storage.upsertMember(owner.boardId, "yuki", "editor");
  const ian = (await open(server, owner.boardId, owner.token)).socket;
  const yuki = (await open(server, owner.boardId, member.token)).socket;
  const sockets = [ian, yuki];
  const send = async (socket: typeof ian, id: string, ops: readonly SubmitOp[]) =>
    (await submit(server, socket, txn(owner.boardId, id, ops))).at(-1);
  const heads = async (token: string) => {
    const response = await request(server, "GET", `/api/v1/boards/${owner.boardId}/history/me`, {
      token,
    });
    expect(response.status).toBe(200);
    expectSchema(server, "myHistoryResponse", response.body);
    return response.body as HttpBodies["myHistoryResponse"];
  };
  const act = async (socket: typeof ian, token: string, action: "undo" | "redo", id: string) => {
    const view = await heads(token);
    const target = view[action];
    if (target.kind !== "target") throw new Error(`No ${action} target`);
    return await send(socket, id, [
      {
        op: action === "undo" ? "history.undo" : "history.redo",
        txnId: target.txnId,
        expectedRevision: view.revision,
      },
    ]);
  };
  const votes = async (ideaId: string) =>
    (await sceneFromCommits(server, owner.boardId)).nodes.find(
      ({ id }) => id === `candidate-${ideaId}`,
    )?.props["votes"];
  const privateState = () => server.storage.loadPrivateState(owner.boardId, 1);
  const spent = async (actor = "yuki") =>
    (await privateState()).get(`blanco.workshop.budget:round:${actor}`);
  const setRound = (id: string, field: string, value: JsonValue) =>
    send(ian, id, [{ op: "field.set", target: "node", id: "round", path: [field], value }]);
  expect(await send(ian, "setup-workshop", workshopSetup(budget, deadline))).toMatchObject({
    t: "ack",
    outcome: "applied",
  });
  return {
    boardId: owner.boardId,
    ownerToken: owner.token,
    memberToken: member.token,
    ian,
    yuki,
    send,
    act,
    heads,
    votes,
    spent,
    privateState,
    setRound,
    addTab: async () => {
      const { socket } = await open(server, owner.boardId, member.token);
      sockets.push(socket);
      return socket;
    },
    close: async () => {
      await Promise.all(sockets.map((socket) => closeSocket(socket)));
    },
  };
}

it("R-25 U-02 R-19: two tabs cannot apply the same Undo or Redo twice", async () => {
  const server = await startTestServer();
  try {
    const room = await workshopRoom(server, 1);
    const second = await room.addTab();
    expect(await room.send(room.yuki, "vote-last", [vote("a")])).toMatchObject({ t: "ack" });
    for (const action of ["undo", "redo"] as const) {
      const view = await room.heads(room.memberToken);
      const target = view[action];
      if (target.kind !== "target") throw new Error(`No ${action} target`);
      const op = {
        op: action === "undo" ? "history.undo" : "history.redo",
        txnId: target.txnId,
        expectedRevision: view.revision,
      } as const;
      const results = await Promise.all([
        room.send(room.yuki, `${action}-first`, [op]),
        room.send(second, `${action}-second`, [op]),
      ]);
      expect(results.filter((frame) => frame?.t === "ack")).toMatchObject([
        { t: "ack", outcome: "applied" },
      ]);
      expect(results.filter((frame) => frame?.t === "reject")).toMatchObject([
        { t: "reject", problem: { code: "CONFLICT" } },
      ]);
      expect(await room.spent()).toBe(action === "undo" ? 0 : 1);
      expect(await room.votes("a")).toEqual(action === "undo" ? {} : { yuki: 1 });
    }
    await room.close();
  } finally {
    await server.close();
  }
});

it("R-25 R-19: vote compensation preserves independent contributions and rejects a newer writer", async () => {
  const server = await startTestServer();
  try {
    const room = await workshopRoom(server, 4);
    const send = room.send;
    await send(room.yuki, "original-a", [vote("a")]);
    // A mixed transaction stays out of Undo, but its independent Workshop vote still has a writer.
    await send(room.yuki, "keep-b", [vote("b"), { op: "node.add", node: node("mixed") }]);
    await send(room.ian, "other-a", [vote("a")]);
    expect(await room.act(room.yuki, room.memberToken, "undo", "undo-a")).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.votes("a")).toEqual({ ian: 1 });
    expect(await room.votes("b")).toEqual({ yuki: 1 });
    expect(await room.spent()).toBe(1);
    expect(await room.spent("ian")).toBe(1);

    await send(room.yuki, "same-first", [vote("a")]);
    await send(room.yuki, "same-later", [vote("a"), { op: "node.add", node: node("later") }]);
    expect(await room.act(room.yuki, room.memberToken, "undo", "skip-newer-writer")).toMatchObject({
      t: "ack",
      outcome: "noop",
      skipped: [
        { id: "candidate-a", field: "Vote", reason: "A newer transaction changed this vote" },
      ],
    });
    expect(await room.votes("a")).toEqual({ ian: 1, yuki: 2 });
    expect(await room.spent()).toBe(3);

    await send(room.yuki, "vote-before-rebind", [vote("a", -1)]);
    for (const ideaId of ["different-idea", "a"]) {
      expect(
        await send(room.ian, `bind-${ideaId}`, [
          { op: "field.set", target: "node", id: "candidate-a", path: ["ideaId"], value: ideaId },
        ]),
      ).toMatchObject({ t: "ack", outcome: "applied" });
    }
    expect(
      (await room.privateState()).has(
        'blanco.workshop.history.writer:["round","candidate-a","yuki"]',
      ),
    ).toBe(false);
    expect(await room.act(room.yuki, room.memberToken, "undo", "skip-rebound")).toMatchObject({
      t: "ack",
      outcome: "noop",
      skipped: [{ reason: "A newer transaction changed this vote" }],
    });
    expect(await room.votes("a")).toEqual({ ian: 1, yuki: 1 });
    expect(await room.spent()).toBe(2);
    await room.close();
  } finally {
    await server.close();
  }
});

it("R-25 C-04: unrelated private-writing commands still clear Redo and stay out of Undo", async () => {
  const core = createServerRuleSet();
  const workshop = core.rulesFor("blanco.workshop.vote");
  if (!workshop) throw new Error("Missing Workshop rules");
  const command = "blanco.workshop.privateProbe";
  const privateRules = {
    ...workshop,
    authorizeAndExpand: (): ReturnType<typeof workshop.authorizeAndExpand> => ({
      ok: true,
      value: { ops: [], warnings: [], privateWrites: [{ key: "test.counter", value: 1 }] },
    }),
  };
  const server = await startTestServer({
    rules: {
      shape: (type) => core.shape(type),
      rulesFor: (name) => (name === command ? privateRules : core.rulesFor(name)),
    },
  });
  try {
    const room = await workshopRoom(server, 1);
    await room.send(room.yuki, "original-vote", [vote("a")]);
    await room.act(room.yuki, room.memberToken, "undo", "undo-for-redo");
    expect(await room.heads(room.memberToken)).toMatchObject({
      redo: { kind: "target", txnId: "undo-for-redo" },
    });
    expect(
      await room.send(room.yuki, "private-edit", [{ op: "domain.run", command, input: null }]),
    ).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.heads(room.memberToken)).toMatchObject({
      undo: { kind: "unavailable", reason: "empty" },
      redo: { kind: "unavailable", reason: "empty" },
    });
    expect((await room.privateState()).get("test.counter")).toBe(1);
    expect((await room.privateState()).has("blanco.workshop.history.intent:private-edit")).toBe(
      false,
    );
    await room.close();
  } finally {
    await server.close();
  }
});

it("TASK89 review 1 U-02: the three-step local-practice bypass cannot reopen a closed round", async () => {
  const server = await startTestServer();
  try {
    const room = await workshopRoom(server, 1);
    expect(await room.setRound("close-shared", "closed", true)).toMatchObject({ t: "ack" });
    expect(await room.setRound("switch-to-practice", "localPractice", true)).toMatchObject({
      t: "ack",
    });
    const reopen = await room.setRound("try-reopen", "closed", false);
    expect(await room.setRound("switch-to-shared", "localPractice", false)).toMatchObject({
      t: "ack",
    });
    expect(await room.send(room.yuki, "vote-after-close", [vote("a")])).toMatchObject({
      t: "reject",
      problem: { code: "RULE_VIOLATION", message: "Voting round is closed" },
    });
    expect(reopen).toMatchObject({
      t: "reject",
      problem: { code: "RULE_VIOLATION", message: "A closed voting round cannot be reopened" },
    });
    expect(await room.votes("a")).toEqual({});
    expect(await room.spent()).toBeUndefined();
    await room.close();
  } finally {
    await server.close();
  }
});

it("TASK89 review 2 R-25 R-19: local-practice vote Undo and Redo compensate without a ledger", async () => {
  const server = await startTestServer();
  try {
    const room = await workshopRoom(server, 1);
    expect(await room.setRound("practice", "localPractice", true)).toMatchObject({ t: "ack" });
    expect(await room.send(room.yuki, "practice-vote", [vote("a")])).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.heads(room.memberToken)).toMatchObject({
      undo: { kind: "target", txnId: "practice-vote" },
    });
    expect(await room.votes("a")).toEqual({ yuki: 1 });
    expect(await room.spent()).toBeUndefined();
    const voteIntent = (await room.privateState()).get(
      "blanco.workshop.history.intent:practice-vote",
    );
    expect(await room.act(room.yuki, room.memberToken, "undo", "undo-practice")).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(voteIntent).toMatchObject({ effects: [{ delta: 1 }] });
    expect(await room.votes("a")).toEqual({});
    expect(await room.spent()).toBeUndefined();
    expect(await room.heads(room.memberToken)).toMatchObject({
      redo: { kind: "target", txnId: "undo-practice" },
    });
    expect(await room.act(room.yuki, room.memberToken, "redo", "redo-practice")).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.votes("a")).toEqual({ yuki: 1 });
    expect(await room.spent()).toBeUndefined();
    await room.close();
  } finally {
    await server.close();
  }
});

it("TASK89 review 3 U-02 R-25: closing a round clears Redo and never becomes the Undo head", async () => {
  const server = await startTestServer();
  try {
    const room = await workshopRoom(server, 1);
    expect(
      await room.send(room.ian, "draw-for-redo", [{ op: "node.add", node: node("extra") }]),
    ).toMatchObject({ t: "ack", outcome: "applied" });
    expect(await room.act(room.ian, room.ownerToken, "undo", "undo-draw-for-redo")).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.heads(room.ownerToken)).toMatchObject({
      undo: { kind: "target", txnId: "setup-workshop" },
      redo: { kind: "target", txnId: "undo-draw-for-redo" },
    });
    expect(await room.setRound("irreversible-close", "closed", true)).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.heads(room.ownerToken)).toMatchObject({
      undo: { kind: "target", txnId: "setup-workshop" },
      redo: { kind: "unavailable", reason: "empty" },
    });
    await room.close();
  } finally {
    await server.close();
  }
});

it("TASK89 review 4 R-25: mixed vote and structural edit clear Redo and record the new writer", async () => {
  const server = await startTestServer();
  try {
    const room = await workshopRoom(server, 1);
    expect(await room.send(room.yuki, "vote-a", [vote("a")])).toMatchObject({ t: "ack" });
    expect(await room.act(room.yuki, room.memberToken, "undo", "undo-a")).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.heads(room.memberToken)).toMatchObject({
      redo: { kind: "target", txnId: "undo-a" },
    });
    expect(
      await room.send(room.yuki, "mixed-vote-b", [
        vote("b"),
        { op: "node.add", node: node("shape") },
      ]),
    ).toMatchObject({ t: "ack", outcome: "applied" });
    expect(await room.heads(room.memberToken)).toMatchObject({
      undo: { kind: "unavailable", reason: "empty" },
      redo: { kind: "unavailable", reason: "empty" },
    });
    const writer = (await room.privateState()).get(
      'blanco.workshop.history.writer:["round","candidate-b","yuki"]',
    );
    expect(writer).toMatchObject({ txnId: "mixed-vote-b" });
    expect(await room.votes("a")).toEqual({});
    expect(await room.votes("b")).toEqual({ yuki: 1 });
    await room.close();
  } finally {
    await server.close();
  }
});

it("TASK89 review 5 R-25: the Undo cap and clearing Redo delete their private intents", async () => {
  const server = await startTestServer();
  try {
    const room = await workshopRoom(server, 2);
    const intent = async (id: string) =>
      (await room.privateState()).get(`blanco.workshop.history.intent:${id}`);
    expect(await room.send(room.yuki, "first-vote", [vote("a")])).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    for (let index = 1; index < 100; index++) {
      const suffix = String(index);
      expect(
        await room.send(room.yuki, `draw-${suffix}`, [
          { op: "node.add", node: node(`n-${suffix}`) },
        ]),
      ).toMatchObject({ t: "ack", outcome: "applied" });
    }
    expect(await intent("first-vote")).toBeDefined();
    expect(
      await room.send(room.yuki, "at-cap", [{ op: "node.add", node: node("cap") }]),
    ).toMatchObject({ t: "ack", outcome: "applied" });
    expect(await intent("first-vote")).toBeUndefined();
    expect(await room.votes("a")).toEqual({ yuki: 1 });

    expect(await room.send(room.yuki, "second-vote", [vote("b")])).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.act(room.yuki, room.memberToken, "undo", "undo-second-vote")).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.heads(room.memberToken)).toMatchObject({
      redo: { kind: "target", txnId: "undo-second-vote" },
    });
    expect(await intent("undo-second-vote")).toBeDefined();
    expect(
      await room.send(room.yuki, "fresh-edit", [{ op: "node.add", node: node("fresh") }]),
    ).toMatchObject({ t: "ack", outcome: "applied" });
    expect(await room.heads(room.memberToken)).toMatchObject({
      redo: { kind: "unavailable", reason: "empty" },
    });
    expect(await intent("undo-second-vote")).toBeUndefined();
    await room.close();
  } finally {
    await server.close();
  }
});

it("R-25 R-19: Workshop Undo skips an intent from an older rules version", async () => {
  const directory = await tempDatabase();
  const rules = createServerRuleSet();
  const workshop = rules.rulesFor("blanco.workshop.vote");
  if (!workshop) throw new Error("Missing Workshop rules");
  const upgraded = { ...workshop, version: "2.0.0" };
  let server: RunningServer | undefined;
  try {
    server = await startTestServer({ rules, config: { databaseUrl: directory } });
    const { token, boardId } = await board(server);
    const { socket } = await open(server, boardId, token);
    expect(
      (await submit(server, socket, txn(boardId, "setup", workshopSetup(1)))).at(-1),
    ).toMatchObject({ t: "ack", outcome: "applied" });
    expect(
      (await submit(server, socket, txn(boardId, "old-version-vote", [vote("a")]))).at(-1),
    ).toMatchObject({ t: "ack", outcome: "applied" });
    expect(
      (await server.storage.loadPrivateState(boardId, 1)).get(
        "blanco.workshop.history.intent:old-version-vote",
      ),
    ).toMatchObject({ rulesVersion: workshop.version });
    await closeSocket(socket);
    await server.close();
    server = undefined;

    // Keep the rule logic, board epoch and vote writer fixed across the version change.
    server = await startTestServer({
      config: { databaseUrl: directory },
      rules: {
        shape: (type) => rules.shape(type),
        rulesFor: (name) => {
          const owner = rules.rulesFor(name);
          return owner === workshop ? upgraded : owner;
        },
      },
    });
    const restarted = await demoSession(server, "ian");
    const reopened = await open(server, boardId, restarted.token);
    const undo = historyRequest(boardId, "undo-old-version-vote", "undo", "old-version-vote", 2);
    expect((await submit(server, reopened.socket, undo)).at(-1)).toMatchObject({
      t: "ack",
      outcome: "noop",
      skipped: [{ id: "candidate-a", field: "Vote", reason: "The vote could not be reapplied" }],
    });
    const candidate = (await sceneFromCommits(server, boardId)).nodes.find(
      ({ id }) => id === "candidate-a",
    );
    expect(candidate?.props["votes"]).toEqual({ ian: 1 });
    expect(
      (await server.storage.loadPrivateState(boardId, 1)).get("blanco.workshop.budget:round:ian"),
    ).toBe(1);
    await closeSocket(reopened.socket);
  } finally {
    await server?.close();
    await removeFixtureDirectory(directory);
  }
});

it("R-25 U-02 R-19: a spent budget skips Redo atomically and a closed round skips both directions", async () => {
  const server = await startTestServer();
  try {
    const room = await workshopRoom(server, 2);
    await room.send(room.yuki, "keep-a", [vote("a")]);
    await room.send(room.yuki, "undoable-b", [vote("b")]);
    await room.act(room.yuki, room.memberToken, "undo", "undo-b");
    expect(await room.setRound("reduce-budget", "budgetPerMember", 1)).toMatchObject({ t: "ack" });
    expect(await room.act(room.yuki, room.memberToken, "redo", "skip-spent-budget")).toMatchObject({
      t: "ack",
      outcome: "noop",
      skipped: [{ id: "candidate-b", field: "Vote", reason: "Voting budget exceeded" }],
    });
    expect(await room.votes("a")).toEqual({ yuki: 1 });
    expect(await room.votes("b")).toEqual({});
    expect(await room.spent()).toBe(1);
    await room.setRound("raise-budget", "budgetPerMember", 2);
    await room.send(room.yuki, "vote-b-again", [vote("b")]);
    await room.act(room.yuki, room.memberToken, "undo", "undo-b-again");
    await room.setRound("close-round", "closed", true);
    for (const action of ["undo", "redo"] as const) {
      expect(
        await room.act(room.yuki, room.memberToken, action, `skip-closed-${action}`),
      ).toMatchObject({
        t: "ack",
        outcome: "noop",
        skipped: [{ field: "Vote", reason: "Voting round is closed" }],
      });
    }
    expect(await room.votes("a")).toEqual({ yuki: 1 });
    expect(await room.votes("b")).toEqual({});
    expect(await room.spent()).toBe(1);
    await room.close();
  } finally {
    await server.close();
  }
});

it("R-25 U-02: removed candidates, expired deadlines and demotion cannot change a vote", async () => {
  const time = manualClock();
  const server = await startTestServer({ clock: time.clock });
  try {
    const room = await workshopRoom(server, 2, time.clock.now() + 1_000);
    await room.send(room.yuki, "vote-a", [vote("a")]);
    await room.send(room.yuki, "vote-b", [vote("b")]);
    await room.send(room.ian, "remove-b", [{ op: "node.remove", id: "candidate-b" }]);
    expect(await room.act(room.yuki, room.memberToken, "undo", "skip-removed")).toMatchObject({
      t: "ack",
      outcome: "noop",
      skipped: [
        {
          id: "candidate-b",
          field: "Vote",
          reason: "The voting candidate or round is no longer available",
        },
      ],
    });
    const heads = await room.heads(room.memberToken);
    time.advance(1_001);
    expect(await room.act(room.yuki, room.memberToken, "undo", "skip-deadline")).toMatchObject({
      t: "ack",
      outcome: "noop",
      skipped: [{ id: "candidate-a", field: "Vote", reason: "Voting deadline has passed" }],
    });
    await server.storage.upsertMember(room.boardId, "yuki", "viewer");
    expect(
      await room.send(room.yuki, "demoted", [
        { op: "history.undo", txnId: "vote-a", expectedRevision: heads.revision },
      ]),
    ).toMatchObject({ t: "reject", problem: { code: "PERMISSION_DENIED" } });
    expect(await room.votes("a")).toEqual({ yuki: 1 });
    expect(await room.spent()).toBe(2);
    await room.close();
  } finally {
    await server.close();
  }
});

it("R-25 U-02 R-19: vote and retract batches invert accepted effects in order", async () => {
  const server = await startTestServer();
  try {
    const room = await workshopRoom(server, 1);
    await room.send(room.yuki, "vote-original", [vote("a")]);
    expect(await room.send(room.yuki, "transfer", [vote("a", -1), vote("b")])).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.act(room.yuki, room.memberToken, "undo", "undo-transfer")).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.votes("a")).toEqual({ yuki: 1 });
    expect(await room.votes("b")).toEqual({});
    expect(await room.spent()).toBe(1);
    expect(await room.act(room.yuki, room.memberToken, "redo", "redo-transfer")).toMatchObject({
      t: "ack",
      outcome: "applied",
    });
    expect(await room.votes("a")).toEqual({});
    expect(await room.votes("b")).toEqual({ yuki: 1 });
    expect(await room.spent()).toBe(1);
    await room.close();
  } finally {
    await server.close();
  }
});

it("R-25 U-02: Workshop compensation metadata and ledger are absent from public output", async () => {
  const base = emptyTestStorage();
  const ledgerKey = "blanco.workshop.budget:round:yuki";
  const startingSpent = 813_759_421;
  const delegate = withCommit(base, (input) => base.commit(input));
  const storage = {
    ...delegate,
    // Make the budget value distinguishable from seq numbers and public vote counts.
    async loadPrivateState(boardId: string, epoch: number) {
      const saved = new Map(await base.loadPrivateState(boardId, epoch));
      if (!saved.has(ledgerKey)) saved.set(ledgerKey, startingSpent);
      return saved;
    },
  };
  const server = await startTestServer({ storage, config: { checkpointCommits: 1 } });
  try {
    const room = await workshopRoom(server, startingSpent + 50);
    const voteFrames = await submit(
      server,
      room.yuki,
      txn(room.boardId, "privacy-vote", [vote("a")]),
    );
    expect(voteFrames.at(-1)).toMatchObject({ t: "ack", outcome: "applied" });
    const voted = await base.loadPrivateState(room.boardId, 1);
    expect(voted.get(ledgerKey)).toBe(startingSpent + 1);
    const undoFrames = await submit(
      server,
      room.yuki,
      historyRequest(room.boardId, "privacy-undo", "undo", "privacy-vote", 1),
    );
    expect(undoFrames.at(-1)).toMatchObject({ t: "ack", outcome: "applied" });
    const stored = await base.loadPrivateState(room.boardId, 1);
    expect(stored.get(ledgerKey)).toBe(startingSpent);
    expect(stored.has("blanco.workshop.history.intent:privacy-vote")).toBe(false);
    const intent = stored.get("blanco.workshop.history.intent:privacy-undo");
    expect(intent).toMatchObject({
      rulesVersion: "1.0.0",
      effects: [{ actorId: "yuki", delta: -1 }],
    });

    const reconnect = await open(server, room.boardId, room.memberToken, 1, 1);
    const fresh = await open(server, room.boardId, room.memberToken);
    const reset = fresh.frames.find((frame) => frame.t === "reset");
    if (!reset) throw new Error("Missing Workshop checkpoint");
    const options = { token: room.memberToken };
    const path = `/api/v1/boards/${room.boardId}`;
    const publicBodies = await Promise.all(
      [path, `${path}/history/me`, `${path}/activity`, reset.stateUrl].map((url) =>
        request(server, "GET", url, options),
      ),
    );
    expect(publicBodies.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    expect((await server.storage.getLatestCheckpoint(room.boardId, 1))?.seq).toBe(3);
    const publicJson = JSON.stringify([
      voteFrames,
      undoFrames,
      reconnect.frames,
      fresh.frames,
      publicBodies,
    ]);
    expect(publicJson).not.toContain(ledgerKey);
    expect(publicJson).not.toContain(String(startingSpent));
    expect(publicJson).not.toContain(String(startingSpent + 1));
    expect(publicJson).not.toContain("blanco.workshop.history.");
    expect(publicJson).not.toContain(JSON.stringify(intent));
    await Promise.all([room.close(), closeSocket(reconnect.socket), closeSocket(fresh.socket)]);
  } finally {
    await server.close();
  }
});
