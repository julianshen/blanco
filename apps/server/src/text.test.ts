import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { coreShapes } from "@blanco/rules";
import type {
  Checkpoint,
  ClientFrame,
  CommitFrame,
  Op,
  ServerFrame,
  SubmitTxn,
  WelcomeFrame,
} from "@blanco/model";
import { PgliteStorage } from "./storage.ts";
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
  tempDatabase,
  waitOpen,
  withRetainedStorage,
  type FrameRecorder,
  request,
} from "./test-support.ts";
import { removeFixtureDirectory } from "./testing/remove-fixture-directory.ts";
import {
  decodeBase64,
  encodeBase64,
  engineStateToCheckpoint,
  fieldKey,
  RoomTextEngine,
} from "./text-engine.ts";

const rect = coreShapes.find(({ type }) => type === "core.rect");
if (!rect) throw new Error("Missing core rectangle");
const rectDefaults = rect.defaults();

function node(id: string) {
  return { ...rectDefaults, id, type: "core.rect", v: 1, parentId: null, order: "h", assetIds: [] };
}

const baseVector = (): string => encodeBase64(Y.encodeStateVector(new Y.Doc()));

interface Editor {
  readonly socket: ReturnType<typeof connect>;
  readonly recorder: FrameRecorder;
  readonly welcome: WelcomeFrame;
  readonly epoch: number;
}

async function openEditor(server: RunningServer, boardId: string, token: string): Promise<Editor> {
  const ticket = await issueTicket(server, token, boardId);
  const socket = connect(server, boardId);
  await waitOpen(socket);
  const recorder = recordFrames(server, socket);
  const hello: ClientFrame = { t: "hello", ticket: ticket.ticket, protocol: 2, epoch: 0, since: 0 };
  sendClientFrame(server, socket, hello);
  await expectReady(server, socket);
  await recorder.waitFor((frames) => frames.some((frame) => frame.t === "ready"));
  const welcome = recorder.frames.find((frame): frame is WelcomeFrame => frame.t === "welcome");
  if (!welcome) throw new Error("Missing welcome");
  return { socket, recorder, welcome, epoch: ticket.epoch };
}

async function submit(
  server: RunningServer,
  editor: Editor,
  txn: SubmitTxn,
): Promise<ServerFrame[]> {
  const start = editor.recorder.frames.length;
  sendClientFrame(server, editor.socket, { t: "submit", txn });
  await editor.recorder.waitFor((frames) =>
    frames
      .slice(start)
      .some((frame) => frame.t === "ack" || frame.t === "reject" || frame.t === "error"),
  );
  return editor.recorder.frames.slice(start);
}

function commitAt(frames: readonly ServerFrame[], seq: number): CommitFrame {
  const frame = frames.find(
    (candidate): candidate is CommitFrame => candidate.t === "commit" && candidate.seq === seq,
  );
  if (!frame) throw new Error(`Missing commit ${String(seq)}`);
  return frame;
}

function textEdit(frames: readonly ServerFrame[]): Extract<Op, { op: "text.edit" }> {
  for (const frame of frames) {
    if (frame.t !== "commit") continue;
    for (const op of frame.ops) if (op.op === "text.edit") return op;
  }
  throw new Error("Missing text edit");
}

function merge(doc: Y.Doc, op: Extract<Op, { op: "text.edit" }>): void {
  const data = decodeBase64(op.data);
  if (!data) throw new Error("Invalid update");
  Y.applyUpdate(doc, data);
}

function edit(doc: Y.Doc, index: number, insert: string): { base: string; data: string } {
  const base = Y.encodeStateVector(doc);
  doc.getText("text").insert(index, insert);
  return { base: encodeBase64(base), data: encodeBase64(Y.encodeStateAsUpdate(doc)) };
}

let pinCounter = 0;

async function pin(server: RunningServer, boardId: string, token: string): Promise<Checkpoint> {
  const board = await server.storage.getBoard(boardId);
  if (!board) throw new Error("Missing board");
  const response = await request(server, "POST", `/api/v1/boards/${boardId}/versions`, {
    token,
    body: {},
    headers: { "idempotency-key": `pin-${String((pinCounter += 1))}` },
  });
  if (response.status !== 201) throw new Error(`Pin failed: ${String(response.status)}`);
  const stored = await server.storage.getLatestCheckpoint(boardId, board.epoch);
  if (!stored) throw new Error("Missing checkpoint");
  return stored.document;
}

async function checkpoint(
  server: RunningServer,
  boardId: string,
  token: string,
): Promise<Checkpoint> {
  const ticket = await issueTicket(server, token, boardId);
  const socket = connect(server, boardId);
  await waitOpen(socket);
  const recorder = recordFrames(server, socket);
  sendClientFrame(server, socket, {
    t: "hello",
    ticket: ticket.ticket,
    protocol: 2,
    epoch: 0,
    since: 0,
  });
  try {
    await expectReady(server, socket);
    const reset = recorder.frames.find(
      (frame): frame is Extract<ServerFrame, { t: "reset" }> => frame.t === "reset",
    );
    if (!reset) throw new Error("Missing reset");
    const state = await request(server, "GET", reset.stateUrl, { token });
    if (state.status !== 200) throw new Error(`State request failed: ${String(state.status)}`);
    return state.body as Checkpoint;
  } finally {
    recorder.stop();
    await closeSocket(socket);
  }
}

async function twoEditors(server: RunningServer): Promise<{
  readonly boardId: string;
  readonly token: string;
  readonly ian: Editor;
  readonly yuki: Editor;
}> {
  const session = await demoSession(server, "ian");
  const created = await createBoard(server, session.token);
  await server.storage.upsertMember(created.board.boardId, "yuki", "editor");
  const yukiSession = await demoSession(server, "yuki");
  return {
    boardId: created.board.boardId,
    token: session.token,
    ian: await openEditor(server, created.board.boardId, session.token),
    yuki: await openEditor(server, created.board.boardId, yukiSession.token),
  };
}

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

describe("S4 text engine", () => {
  it("S4: two editors converge on one field without changing its structure", async () => {
    const server = await startTestServer();
    cleanups.push(() => server.close());
    const { boardId, token, ian, yuki } = await twoEditors(server);
    try {
      const added = await submit(server, ian, {
        boardId,
        epoch: ian.epoch,
        baseSeq: 0,
        id: "add-node",
        ops: [{ op: "node.add", node: node("n") }],
      });
      expect(added.at(-1)).toMatchObject({ t: "ack", seq: 1 });

      const docIan = new Y.Doc();
      const first = edit(docIan, 0, "Hello");
      const firstFrames = await submit(server, ian, {
        boardId,
        epoch: ian.epoch,
        baseSeq: 1,
        id: "ian-text",
        ops: [
          {
            op: "text.edit",
            at: { nodeId: "n", field: "label" },
            engine: "yjs-v1",
            base: first.base,
            data: first.data,
          },
        ],
      });
      expect(firstFrames.at(-1)).toMatchObject({ t: "ack", seq: 2 });
      await yuki.recorder.waitFor((frames) =>
        frames.some((frame) => frame.t === "commit" && frame.seq === 2),
      );
      const firstCommit = commitAt(yuki.recorder.frames, 2);
      const docYuki = new Y.Doc();
      merge(docYuki, textEdit([firstCommit]));
      expect(docYuki.getText("text").toJSON()).toBe("Hello");

      const second = edit(docYuki, 5, "!");
      const secondFrames = await submit(server, yuki, {
        boardId,
        epoch: yuki.epoch,
        baseSeq: 2,
        id: "yuki-text",
        ops: [
          {
            op: "text.edit",
            at: { nodeId: "n", field: "label" },
            engine: "yjs-v1",
            base: second.base,
            data: second.data,
          },
        ],
      });
      expect(secondFrames.at(-1)).toMatchObject({ t: "ack", seq: 3 });
      merge(docIan, textEdit([commitAt(ian.recorder.frames, 3)]));

      expect(docIan.getText("text").toJSON()).toBe("Hello!");
      expect(docYuki.getText("text").toJSON()).toBe("Hello!");

      const state = await pin(server, boardId, token);
      expect(state.scene.nodes).toHaveLength(1);
      expect(state.scene.nodes[0]?.id).toBe("n");
      expect(state.scene.nodes[0]?.texts["label"]).toBe("Hello!");
      const engine = state.engineState.find(
        (field) => fieldKey(field.at) === fieldKey({ nodeId: "n", field: "label" }),
      );
      if (!engine) throw new Error("Checkpoint is missing the field document");
      const replayed = new Y.Doc();
      const data = decodeBase64(engine.data);
      if (!data) throw new Error("Checkpoint engine state is not base64");
      Y.applyUpdate(replayed, data);
      expect(replayed.getText("text").toJSON()).toBe("Hello!");
      const commits = await server.storage.loadCommits(boardId, 1);
      expect(commits.slice(1).map((commit) => commit.ops.map((op) => op.op))).toEqual([
        ["text.edit"],
        ["text.edit"],
      ]);
    } finally {
      await Promise.all([closeSocket(ian.socket), closeSocket(yuki.socket)]);
    }
  });

  it("S4: a node field and a part field keep separate documents", async () => {
    const server = await startTestServer();
    cleanups.push(() => server.close());
    const session = await demoSession(server, "ian");
    const created = await createBoard(server, session.token);
    const editor = await openEditor(server, created.board.boardId, session.token);
    try {
      const textNode = {
        ...node("n"),
        texts: { label: "Node", "body/title": "Part" },
      };
      await submit(server, editor, {
        boardId: created.board.boardId,
        epoch: editor.epoch,
        baseSeq: 0,
        id: "add",
        ops: [{ op: "node.add", node: textNode }],
      });
      const before = await pin(server, created.board.boardId, session.token);
      const field = (at: { nodeId: string; partId?: string; field: string }): Y.Doc => {
        const item = before.engineState.find(
          (candidate) => fieldKey(candidate.at) === fieldKey(at),
        );
        if (!item) throw new Error("Missing field document");
        const data = decodeBase64(item.data);
        if (!data) throw new Error("Field document is not base64");
        const doc = new Y.Doc();
        Y.applyUpdate(doc, data);
        return doc;
      };
      const part = field({ nodeId: "n", partId: "body", field: "title" });
      const label = field({ nodeId: "n", field: "label" });
      expect(part.getText("text").toJSON()).toBe("Part");
      expect(label.getText("text").toJSON()).toBe("Node");
      const editPart = edit(part, 4, "!");
      const frames = await submit(server, editor, {
        boardId: created.board.boardId,
        epoch: editor.epoch,
        baseSeq: 1,
        id: "part-text",
        ops: [
          {
            op: "text.edit",
            at: { nodeId: "n", partId: "body", field: "title" },
            engine: "yjs-v1",
            base: editPart.base,
            data: editPart.data,
          },
        ],
      });
      expect(frames.at(-1)).toMatchObject({ t: "ack", seq: 2 });
      const after = await pin(server, created.board.boardId, session.token);
      expect(after.scene.nodes[0]?.texts).toMatchObject({
        label: "Node",
        "body/title": "Part!",
      });
      const labelAfter = after.engineState.find(
        (item) => fieldKey(item.at) === fieldKey({ nodeId: "n", field: "label" }),
      );
      if (!labelAfter) throw new Error("Missing label document");
      const unchanged = decodeBase64(labelAfter.data);
      if (!unchanged) throw new Error("Label document is not base64");
      const labelDoc = new Y.Doc();
      Y.applyUpdate(labelDoc, unchanged);
      expect(labelDoc.getText("text").toJSON()).toBe("Node");
    } finally {
      await closeSocket(editor.socket);
    }
  });

  it("S4: an update that touches another field or a deleted node is rejected", async () => {
    const server = await startTestServer();
    cleanups.push(() => server.close());
    const session = await demoSession(server, "ian");
    const created = await createBoard(server, session.token);
    const editor = await openEditor(server, created.board.boardId, session.token);
    try {
      await submit(server, editor, {
        boardId: created.board.boardId,
        epoch: editor.epoch,
        baseSeq: 0,
        id: "add",
        ops: [{ op: "node.add", node: node("n") }],
      });
      const foreign = new Y.Doc();
      foreign.getText("other").insert(0, "not this field");
      const rejected = await submit(server, editor, {
        boardId: created.board.boardId,
        epoch: editor.epoch,
        baseSeq: 1,
        id: "foreign-field",
        ops: [
          {
            op: "text.edit",
            at: { nodeId: "n", field: "label" },
            engine: "yjs-v1",
            base: baseVector(),
            data: encodeBase64(Y.encodeStateAsUpdate(foreign)),
          },
        ],
      });
      expect(rejected[0]).toMatchObject({ t: "reject", problem: { code: "VALIDATION" } });

      const removed = await submit(server, editor, {
        boardId: created.board.boardId,
        epoch: editor.epoch,
        baseSeq: 1,
        id: "remove",
        ops: [{ op: "node.remove", id: "n" }],
      });
      expect(removed.at(-1)).toMatchObject({ t: "ack", seq: 2 });

      const doc = new Y.Doc();
      doc.getText("text").insert(0, "late");
      const deleted = await submit(server, editor, {
        boardId: created.board.boardId,
        epoch: editor.epoch,
        baseSeq: 2,
        id: "deleted-node",
        ops: [
          {
            op: "text.edit",
            at: { nodeId: "n", field: "label" },
            engine: "yjs-v1",
            base: baseVector(),
            data: encodeBase64(Y.encodeStateAsUpdate(doc)),
          },
        ],
      });
      expect(deleted[0]).toMatchObject({ t: "reject", problem: { code: "DELETED" } });
      expect(await server.storage.loadCommits(created.board.boardId, 1)).toHaveLength(2);
    } finally {
      await closeSocket(editor.socket);
    }
  });

  it("TASK70-V01: only plain text can reach a field checkpoint", async () => {
    const server = await startTestServer();
    cleanups.push(() => server.close());
    const { boardId, token, ian, yuki } = await twoEditors(server);
    try {
      const added = await submit(server, ian, {
        boardId,
        epoch: ian.epoch,
        baseSeq: 0,
        id: "add-node",
        ops: [{ op: "node.add", node: node("n") }],
      });
      expect(added.at(-1)).toMatchObject({ t: "ack", seq: 1 });

      const map = new Y.Doc();
      map.getMap("text").set("structure", { order: "a" });
      const array = new Y.Doc();
      array.getArray("text").insert(0, ["array content"]);
      const embedded = new Y.Doc();
      embedded.getText("text").insertEmbed(0, { order: "a" });
      const nested = new Y.Doc();
      nested.getText("text").insertEmbed(0, new Y.Map());
      const outcomes = [];
      for (const [index, doc] of [map, array, embedded, nested].entries()) {
        const frames = await submit(server, ian, {
          boardId,
          epoch: ian.epoch,
          baseSeq: 1,
          id: `non-text-${String(index)}`,
          ops: [
            {
              op: "text.edit",
              at: { nodeId: "n", field: "label" },
              engine: "yjs-v1",
              base: baseVector(),
              data: encodeBase64(Y.encodeStateAsUpdate(doc)),
            },
          ],
        });
        outcomes.push(frames.at(-1));
      }
      const state = await pin(server, boardId, token);
      expect(
        outcomes.map((frame) => [frame?.t, frame?.t === "reject" ? frame.problem.code : undefined]),
      ).toEqual(Array.from({ length: 4 }, () => ["reject", "VALIDATION"]));
      expect(state.seq).toBe(1);
      expect(state.engineState).toEqual([]);
      expect(await server.storage.loadCommits(boardId, ian.epoch)).toHaveLength(1);
    } finally {
      await Promise.all([closeSocket(ian.socket), closeSocket(yuki.socket)]);
    }
  });

  it("TASK73-V03: a rejected map update leaves the server field ready for a later edit", () => {
    const at = { nodeId: "n", field: "label" };
    const engine = new RoomTextEngine(new Map(), "yjs-v1");
    const client = new Y.Doc();
    const first = edit(client, 0, "before");
    expect(engine.apply("", { op: "text.edit", at, engine: "yjs-v1", ...first })).toEqual({
      ok: true,
      value: "before",
    });
    const safe = engineStateToCheckpoint(engine.state);
    const map = new Y.Doc();
    map.getMap("text").set("shape", "not text");
    expect(
      engine.apply("before", {
        op: "text.edit",
        at,
        engine: "yjs-v1",
        base: baseVector(),
        data: encodeBase64(Y.encodeStateAsUpdate(map)),
      }),
    ).toMatchObject({ ok: false, problem: { code: "VALIDATION" } });
    expect(engineStateToCheckpoint(engine.state)).toEqual(safe);
    const next = edit(client, 6, "!");
    expect(engine.apply("before", { op: "text.edit", at, engine: "yjs-v1", ...next })).toEqual({
      ok: true,
      value: "before!",
    });
  });

  it("TASK70-V02: colon-bearing addresses keep separate checkpoint documents", async () => {
    const server = await startTestServer();
    cleanups.push(() => server.close());
    const { boardId, token, ian, yuki } = await twoEditors(server);
    const fields = [
      { at: { nodeId: "a:b", field: "c" }, text: "First" },
      { at: { nodeId: "a", field: "b:c" }, text: "Second" },
    ];
    try {
      const added = await submit(server, ian, {
        boardId,
        epoch: ian.epoch,
        baseSeq: 0,
        id: "add-nodes",
        ops: fields.map(({ at: { nodeId } }) => ({ op: "node.add", node: node(nodeId) })),
      });
      expect(added.at(-1)).toMatchObject({ t: "ack", seq: 1 });
      for (const [index, { at, text }] of fields.entries()) {
        const delta = edit(new Y.Doc(), 0, text);
        const frames = await submit(server, ian, {
          boardId,
          epoch: ian.epoch,
          baseSeq: index + 1,
          id: `text-${String(index)}`,
          ops: [{ op: "text.edit", at, engine: "yjs-v1", ...delta }],
        });
        expect(frames.at(-1)).toMatchObject({ t: "ack", seq: index + 2 });
      }
      const state = await pin(server, boardId, token);
      const documents = state.engineState.map(({ at, data }) => {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, Buffer.from(data, "base64"));
        return { at, text: doc.getText("text").toJSON() };
      });
      expect(documents).toHaveLength(2);
      expect(documents).toEqual(expect.arrayContaining(fields));
    } finally {
      await Promise.all([closeSocket(ian.socket), closeSocket(yuki.socket)]);
    }
  });

  it("S4: a viewer's text edit is refused before the engine runs", async () => {
    const server = await startTestServer();
    cleanups.push(() => server.close());
    const session = await demoSession(server, "ian");
    const created = await createBoard(server, session.token);
    await server.storage.upsertMember(created.board.boardId, "viewer", "viewer");
    const viewerSession = await demoSession(server, "viewer");
    const viewer = await openEditor(server, created.board.boardId, viewerSession.token);
    try {
      const doc = new Y.Doc();
      doc.getText("text").insert(0, "forged");
      const frames = await submit(server, viewer, {
        boardId: created.board.boardId,
        epoch: viewer.epoch,
        baseSeq: 0,
        id: "viewer-text",
        ops: [
          {
            op: "text.edit",
            at: { nodeId: "n", field: "label" },
            engine: "yjs-v1",
            base: baseVector(),
            data: encodeBase64(Y.encodeStateAsUpdate(doc)),
          },
        ],
      });
      expect(frames[0]).toMatchObject({ t: "reject", problem: { code: "PERMISSION_DENIED" } });
      expect(await server.storage.loadCommits(created.board.boardId, 1)).toHaveLength(0);
    } finally {
      await closeSocket(viewer.socket);
    }
  });

  it("S4: a checkpoint carries the field document and restart replays a later text edit", async () => {
    const directory = await tempDatabase();
    const base = new PgliteStorage(directory);
    const storage = withRetainedStorage(base);
    let server: RunningServer | undefined;
    let boardId: string;
    let fieldData: string | undefined;
    try {
      server = await startTestServer({ storage, config: { checkpointCommits: 2 } });
      const session = await demoSession(server, "ian");
      const created = await createBoard(server, session.token);
      boardId = created.board.boardId;
      const editor = await openEditor(server, boardId, session.token);
      await submit(server, editor, {
        boardId,
        epoch: editor.epoch,
        baseSeq: 0,
        id: "add",
        ops: [{ op: "node.add", node: node("n") }],
      });
      const doc = new Y.Doc();
      const text = edit(doc, 0, "Hello");
      await submit(server, editor, {
        boardId,
        epoch: editor.epoch,
        baseSeq: 1,
        id: "text",
        ops: [
          {
            op: "text.edit",
            at: { nodeId: "n", field: "label" },
            engine: "yjs-v1",
            base: text.base,
            data: text.data,
          },
        ],
      });
      const stored = await server.storage.getLatestCheckpoint(boardId, 1);
      if (!stored) throw new Error("Missing checkpoint");
      expect(stored.seq).toBe(2);
      expect(stored.document.scene.nodes[0]?.texts["label"]).toBe("Hello");
      const engine = stored.document.engineState.find(
        (item) => fieldKey(item.at) === fieldKey({ nodeId: "n", field: "label" }),
      );
      if (!engine) throw new Error("Checkpoint is missing engine state");
      fieldData = engine.data;
      const data = decodeBase64(fieldData);
      if (!data) throw new Error("Saved engine state is not base64");
      const live = new Y.Doc();
      Y.applyUpdate(live, data);
      const tail = edit(live, 5, "!");
      const tailFrames = await submit(server, editor, {
        boardId,
        epoch: editor.epoch,
        baseSeq: 2,
        id: "tail",
        ops: [
          {
            op: "text.edit",
            at: { nodeId: "n", field: "label" },
            engine: "yjs-v1",
            base: tail.base,
            data: tail.data,
          },
        ],
      });
      expect(tailFrames.at(-1)).toMatchObject({ t: "ack", seq: 3 });
      expect((await server.storage.getLatestCheckpoint(boardId, 1))?.seq).toBe(2);
      expect((await server.storage.getBoard(boardId))?.head).toBe(3);
      await closeSocket(editor.socket);
      await server.close();
      server = undefined;

      server = await startTestServer({ storage, config: { checkpointCommits: 2 } });
      const restartedSession = await demoSession(server, "ian");
      const restarted = await openEditor(server, boardId, restartedSession.token);
      const state = await checkpoint(server, boardId, restartedSession.token);
      expect(state.seq).toBe(2);
      expect(state.scene.nodes[0]?.texts["label"]).toBe("Hello");
      const restored = new Y.Doc();
      Y.applyUpdate(restored, data);
      merge(restored, textEdit([commitAt(restarted.recorder.frames, 3)]));
      expect(restored.getText("text").toJSON()).toBe("Hello!");
      const next = edit(restored, 6, "!");
      const frames = await submit(server, restarted, {
        boardId,
        epoch: restarted.epoch,
        baseSeq: 3,
        id: "after-restart",
        ops: [
          {
            op: "text.edit",
            at: { nodeId: "n", field: "label" },
            engine: "yjs-v1",
            base: next.base,
            data: next.data,
          },
        ],
      });
      expect(frames.at(-1)).toMatchObject({ t: "ack", seq: 4 });
      const after = await server.storage.getLatestCheckpoint(boardId, 1);
      expect(after?.seq).toBe(4);
      expect(after?.document.scene.nodes[0]?.texts["label"]).toBe("Hello!!");
      const engineAfter = after?.document.engineState.find(
        (item) => fieldKey(item.at) === fieldKey({ nodeId: "n", field: "label" }),
      );
      if (!engineAfter) throw new Error("Restart checkpoint is missing engine state");
      const replayed = decodeBase64(engineAfter.data);
      if (!replayed) throw new Error("Restart engine state is not base64");
      const final = new Y.Doc();
      Y.applyUpdate(final, replayed);
      expect(final.getText("text").toJSON()).toBe("Hello!!");
      await closeSocket(restarted.socket);
    } finally {
      if (server) await server.close();
      await base.close();
      await removeFixtureDirectory(directory);
    }
  });
});
