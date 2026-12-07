import { randomUUID } from "node:crypto";
import { sha256Utf8, type HttpBodies, type SubmitOp, type SceneNode } from "@blanco/model";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { RunningServer } from "./server.ts";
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
  testServerFixture,
  waitOpen,
} from "./test-support.ts";

const time = manualClock();
const { clock } = time;
const fixture = testServerFixture();
let server: RunningServer;
let owner: string;
let editor: string;
let commenter: string;
let viewer: string;

beforeAll(async () => {
  const base = createServerRuleSet();
  server = await fixture.start({
    clock,
    rules: {
      ...base,
      shape(type) {
        const shape = base.shape(type);
        if (type !== "core.rect" || !shape) return shape;
        return {
          ...shape,
          geometry: {
            ...shape.geometry,
            ports: (node) =>
              node.texts["label"] === "Part visible"
                ? [{ id: "part-port", partId: "stable-part", at: { x: 2, y: 4 } }]
                : shape.geometry.ports(node),
          },
        };
      },
    },
  });
  const sessions = await Promise.all([
    demoSession(server, "ian"),
    demoSession(server, "yuki"),
    demoSession(server, "commenter"),
    demoSession(server, "viewer"),
  ]);
  [owner, editor, commenter, viewer] = [
    sessions[0].token,
    sessions[1].token,
    sessions[2].token,
    sessions[3].token,
  ];
}, 30_000);

afterAll(async () => {
  await fixture.close();
});

async function room(): Promise<string> {
  const { board } = await createBoard(server, owner);
  await server.storage.upsertMember(board.boardId, "yuki", "editor");
  await server.storage.upsertMember(board.boardId, "commenter", "commenter");
  await server.storage.upsertMember(board.boardId, "viewer", "viewer");
  return `/api/v1/boards/${board.boardId}`;
}

function call(
  path: string,
  token: string,
  method = "GET",
  body?: unknown,
  key: string = randomUUID(),
) {
  if (method !== "GET") time.advance(1);
  return request(server, method, path, {
    token,
    ...(body === undefined ? {} : { body }),
    headers: { "idempotency-key": key },
  });
}

const point = { kind: "point", at: { x: 14, y: -20 } };

async function thread(path: string, author = owner) {
  const result = await call(`${path}/threads`, author, "POST", {
    anchor: point,
    body: "Lead comment",
  });
  expect(result.status).toBe(201);
  return (result.body as HttpBodies["threadResponse"]).thread;
}

async function reply(path: string, author: string, body = "Reply") {
  const result = await call(`${path}/comments`, author, "POST", { body });
  expect(result.status).toBe(201);
  return (result.body as HttpBodies["commentResponse"]).comment;
}

async function openSocket(path: string) {
  const boardId = path.split("/").at(-1) ?? "";
  const ticket = await issueTicket(server, owner, boardId);
  const socket = connect(server, boardId);
  const recorder = recordFrames(server, socket);
  await waitOpen(socket);
  sendClientFrame(server, socket, {
    t: "hello",
    protocol: 2,
    ticket: ticket.ticket,
    epoch: 0,
    since: 0,
  });
  await recorder.waitFor((frames) => frames.some((frame) => frame.t === "ready"));
  return { socket, recorder, ticket, boardId };
}

async function sceneChange(
  link: Awaited<ReturnType<typeof openSocket>>,
  seq: number,
  ops: readonly SubmitOp[],
) {
  const id = randomUUID();
  sendClientFrame(server, link.socket, {
    t: "submit",
    txn: { boardId: link.boardId, epoch: link.ticket.epoch, id, baseSeq: seq, ops },
  });
  const matches = (frame: (typeof link.recorder.frames)[number]): boolean =>
    (frame.t === "ack" || frame.t === "reject") && frame.txnId === id;
  await link.recorder.waitFor((frames) => frames.some(matches));
  expect(link.recorder.frames.find(matches), JSON.stringify(ops)).toMatchObject({ t: "ack" });
}

function shapeNode(
  type: string,
  id: string,
  pose: SceneNode["pose"],
  parentId: string | null = null,
): SceneNode {
  const shape = server.rules.shape(type);
  if (!shape) throw new Error(`Missing fixture shape ${type}`);
  return { ...shape.defaults(), id, type, pose, parentId, v: 1, order: "h", assetIds: [] };
}

it("TASK-79 B-02: every role reads, but viewers cannot create or modify comments or threads", async () => {
  const path = await room();
  for (const token of [owner, editor, commenter, viewer]) {
    const list = await call(`${path}/threads`, token);
    expect(list.status).toBe(200);
    expectSchema(server, "listThreadsResponse", list.body);
  }
  expect(
    (await call(`${path}/threads`, viewer, "POST", { anchor: point, body: "Denied" })).status,
  ).toBe(403);
  const created = await thread(path, commenter);
  const target = `${path}/threads/${created.id}`;
  for (const author of [owner, editor, commenter]) {
    await thread(path, author);
    const comment = await reply(target, author);
    const item = `${target}/comments/${comment.id}`;
    const edit = await call(item, author, "PATCH", { body: "Edited" });
    expect(edit.status).toBe(200);
    expectSchema(server, "commentResponse", edit.body);
    const visible = (await call(`${path}/threads`, viewer))
      .body as HttpBodies["listThreadsResponse"];
    expect(visible.threads.find(({ id }) => id === created.id)?.comments).toContainEqual(
      expect.objectContaining({ id: comment.id, body: "Edited", editedAt: clock.now() }),
    );
    expect((await call(item, author, "DELETE")).status).toBe(200);
    expect((await call(item, author, "PATCH", { body: "Cannot revive" })).status).toBe(404);
    const list = await call(`${path}/threads`, viewer);
    expect(
      (list.body as HttpBodies["listThreadsResponse"]).threads.flatMap((entry) =>
        entry.comments.map(({ body }) => body),
      ),
    ).not.toContain("Edited");
  }
  expect((await call(`${target}/comments`, viewer, "POST", { body: "Denied" })).status).toBe(403);
  expect((await call(target, viewer, "PATCH", { resolved: true })).status).toBe(403);
  const first = created.comments[0]?.id ?? "";
  const item = `${target}/comments/${first}`;
  expect((await call(item, viewer, "PATCH", { body: "Denied" })).status).toBe(403);
  expect((await call(item, viewer, "DELETE")).status).toBe(403);
  expect((await call(`${path}/threads`, viewer, "POST", {})).status).toBe(403);
  expect(
    (await call(`${path}/threads`, commenter, "POST", { anchor: point, body: " \n " })).status,
  ).toBe(400);
});

it("TASK-79 B-02: resolve and reopen follow role and ownership; edits and deletes are author-only", async () => {
  const path = await room();
  const owned = await thread(path);
  const own = await thread(path, commenter);
  for (const token of [owner, editor, commenter, viewer]) {
    for (const target of [owned, own]) {
      for (const resolved of [true, false]) {
        const outcome = await call(`${path}/threads/${target.id}`, token, "PATCH", { resolved });
        const allowed =
          token === owner || token === editor || (token === commenter && target.id === own.id);
        expect(outcome.status).toBe(allowed ? 200 : 403);
        if (allowed)
          expect(outcome.body).toMatchObject({
            thread: { resolvedAt: resolved ? clock.now() : null },
          });
      }
    }
  }
  for (const [author, other] of [
    [owner, commenter],
    [commenter, owner],
    [commenter, editor],
  ] as const) {
    const target = `${path}/threads/${own.id}`;
    const comment = await reply(target, author);
    const item = `${target}/comments/${comment.id}`;
    expect((await call(item, other, "PATCH", { body: "Forged change" })).status).toBe(403);
    expect((await call(item, other, "DELETE")).status).toBe(403);
  }
});

it("TASK-79 A-05: removed members and cross-room thread and comment IDs cannot read or mutate", async () => {
  const path = await room();
  const other = await room();
  const created = await thread(path, commenter);
  const unrelated = await thread(other, commenter);
  const comment = await reply(`${path}/threads/${created.id}`, commenter);
  expect(
    (await call(`${other}/threads/${created.id}`, commenter, "PATCH", { resolved: true })).status,
  ).toBe(404);
  expect(
    (
      await call(`${other}/threads/${created.id}/comments`, commenter, "POST", {
        body: "Wrong room",
      })
    ).status,
  ).toBe(404);
  const wrong = `${other}/threads/${unrelated.id}/comments/${comment.id}`;
  expect((await call(wrong, commenter, "PATCH", { body: "Wrong room" })).status).toBe(404);
  expect((await call(wrong, commenter, "DELETE")).status).toBe(404);
  expect((await call(`${path}/members/commenter`, owner, "DELETE")).status).toBe(200);
  expect((await call(`${path}/threads`, commenter)).status).toBe(404);
  expect(
    (await call(`${path}/threads`, commenter, "POST", { anchor: point, body: "Removed" })).status,
  ).toBe(404);
  expect(
    (await call(`${path}/threads/${created.id}/comments/${comment.id}`, commenter, "DELETE"))
      .status,
  ).toBe(404);
});

it("TASK-79 hard rule 9: concurrent creates replay exactly once and changed bodies fail", async () => {
  const path = await room();
  const threads = `${path}/threads`;
  const body = { anchor: point, body: "Same thread" };
  expect((await request(server, "POST", threads, { token: commenter, body })).status).toBe(400);
  const attempts = await Promise.all([
    call(threads, commenter, "POST", body, "repeat"),
    call(threads, commenter, "POST", body, "repeat"),
  ]);
  expect(attempts.map(({ status }) => status)).toEqual([201, 201]);
  expect(attempts[1].body).toEqual(attempts[0].body);
  expect(
    (await call(threads, commenter, "POST", { ...body, body: "Different" }, "repeat")).body,
  ).toMatchObject({ code: "ID_REUSE" });
  const created = (attempts[0].body as HttpBodies["threadResponse"]).thread;
  const target = `${threads}/${created.id}/comments`;
  const replies = await Promise.all([
    call(target, commenter, "POST", { body: "Same reply" }, "same-reply"),
    call(target, commenter, "POST", { body: "Same reply" }, "same-reply"),
  ]);
  expect(replies.map(({ status }) => status)).toEqual([201, 201]);
  expect(replies[1].body).toEqual(replies[0].body);
  expect(
    (await call(target, commenter, "POST", { body: "Different" }, "same-reply")).body,
  ).toMatchObject({ code: "ID_REUSE" });
  const list = await call(threads, owner);
  expect(list.body).toMatchObject({
    threads: [{ comments: [{ body: "Same thread" }, { body: "Same reply" }] }],
  });
});

it("TASK-79: a pin follows a node and keeps its last world position after deletion; restore keeps discussion", async () => {
  const path = await room();
  const link = await openSocket(path);
  const node = shapeNode("core.rect", "card", { x: 10, y: 20, w: 20, h: 10, r: 0 });
  try {
    await sceneChange(link, 0, [{ op: "node.add", node }]);
    const saved = await call(`${path}/versions`, owner, "POST", { name: "Before discussion" });
    expect(saved.status).toBe(201);
    const version = (saved.body as { version: { versionId: string } }).version.versionId;
    const threads = `${path}/threads`;
    const created = await call(threads, commenter, "POST", {
      anchor: { kind: "node", nodeId: node.id },
      body: "Node pinned",
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      thread: { lastWorld: { x: 20, y: 25 }, targetMissing: false },
    });
    const {
      thread: { id: threadId },
    } = created.body as HttpBodies["threadResponse"];
    const target = `${threads}/${threadId}`;
    await link.recorder.waitFor((frames) =>
      frames.some((frame) => frame.t === "resource.changed" && frame.kind === "comment"),
    );
    const beforeMove = link.recorder.frames.length;
    await sceneChange(link, 1, [
      {
        op: "node.place",
        id: node.id,
        parentId: null,
        order: "h",
        pose: { ...node.pose, x: 50, y: 60 },
      },
    ]);
    expect((await call(threads, viewer)).body).toMatchObject({
      threads: [{ lastWorld: { x: 60, y: 65 }, targetMissing: false }],
    });
    await sceneChange(link, 2, [{ op: "node.remove", id: node.id }]);
    expect((await call(threads, viewer)).body).toMatchObject({
      threads: [{ lastWorld: { x: 60, y: 65 }, targetMissing: true }],
    });
    const comment = await reply(target, commenter, "After deletion");
    expect((await call(target, commenter, "PATCH", { resolved: true })).status).toBe(200);
    const resolvedAt = clock.now();
    const restored = await call(`${path}/versions/${version}/restore`, owner, "POST", {
      expectedEpoch: 1,
      expectedSeq: 3,
    });
    expect(restored.status).toBe(200);
    expect((await call(threads, viewer)).body).toMatchObject({
      threads: [
        {
          targetMissing: false,
          lastWorld: { x: 20, y: 25 },
          resolvedAt,
          comments: [{ body: "Node pinned" }, { id: comment.id, body: "After deletion" }],
        },
      ],
    });
    sendClientFrame(server, link.socket, { t: "ping", nonce: "after-restore" });
    await link.recorder.waitFor((frames) =>
      frames.some((frame) => frame.t === "pong" && frame.nonce === "after-restore"),
    );
    expect(
      link.recorder.frames
        .slice(beforeMove)
        .filter(
          (frame) =>
            frame.t === "resource.changed" && (frame.kind === "thread" || frame.kind === "comment"),
        ),
    ).toEqual([
      { t: "resource.changed", kind: "thread", id: threadId },
      { t: "resource.changed", kind: "thread", id: threadId },
      { t: "resource.changed", kind: "comment", id: comment.id },
      { t: "resource.changed", kind: "thread", id: threadId },
      { t: "resource.changed", kind: "thread", id: threadId },
    ]);
  } finally {
    await closeSocket(link.socket);
  }
});

it("TASK-79: a stable plugin part follows its ancestor and retains its last position when the part disappears", async () => {
  const path = await room();
  const link = await openSocket(path);
  const group = shapeNode("core.group", "group", { x: 100, y: 200, w: 100, h: 100, r: 0 });
  const node = {
    ...shapeNode("core.rect", "parts", { x: 10, y: 20, w: 20, h: 10, r: 0 }, group.id),
    texts: { label: "Part visible" },
  };
  const threads = `${path}/threads`;
  const anchor = { kind: "part", nodeId: node.id, partId: "stable-part" };
  try {
    await sceneChange(link, 0, [
      { op: "node.add", node: group },
      { op: "node.add", node },
    ]);
    expect(
      (
        await call(threads, owner, "POST", {
          anchor: { ...anchor, partId: "unknown" },
          body: "Invalid",
        })
      ).status,
    ).toBe(404);
    const created = await call(threads, commenter, "POST", { anchor, body: "Part pin" });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ thread: { anchor, lastWorld: { x: 112, y: 224 } } });
    await sceneChange(link, 1, [
      {
        op: "node.place",
        id: group.id,
        parentId: null,
        order: "h",
        pose: { ...group.pose, x: 120, y: 230 },
      },
    ]);
    expect((await call(threads, viewer)).body).toMatchObject({
      threads: [{ anchor, lastWorld: { x: 132, y: 254 }, targetMissing: false }],
    });
    await sceneChange(link, 2, [
      {
        op: "text.replaceIf",
        at: { nodeId: node.id, field: "label" },
        expectedHash: sha256Utf8(node.texts.label),
        text: "",
      },
    ]);
    expect((await call(threads, viewer)).body).toMatchObject({
      threads: [{ anchor, lastWorld: { x: 132, y: 254 }, targetMissing: true }],
    });
  } finally {
    await closeSocket(link.socket);
  }
});

it("TASK-79: every successful discussion change emits only kind and id to the room", async () => {
  const path = await room();
  const other = await room();
  const link = await openSocket(path);
  const unrelated = await openSocket(other);
  try {
    const created = await thread(path);
    const initial = created.comments[0]?.id ?? "";
    const target = `${path}/threads/${created.id}`;
    expect((await call(target, editor, "PATCH", { resolved: true })).status).toBe(200);
    const firstReply = await call(
      `${target}/comments`,
      commenter,
      "POST",
      { body: "Reply" },
      "notify-once",
    );
    expect(firstReply.status).toBe(201);
    const comment = (firstReply.body as HttpBodies["commentResponse"]).comment;
    expect(
      await call(`${target}/comments`, commenter, "POST", { body: "Reply" }, "notify-once"),
    ).toMatchObject({ status: 201, body: firstReply.body });
    expect(
      (await call(`${target}/comments/${comment.id}`, commenter, "PATCH", { body: "Edited" }))
        .status,
    ).toBe(200);
    expect((await call(`${target}/comments/${comment.id}`, commenter, "DELETE")).status).toBe(200);
    for (const client of [link, unrelated]) {
      sendClientFrame(server, client.socket, { t: "ping", nonce: "after" });
      await client.recorder.waitFor((frames) =>
        frames.some((frame) => frame.t === "pong" && frame.nonce === "after"),
      );
    }
    const changed = (kind: "thread" | "comment", id: string) => ({
      t: "resource.changed",
      kind,
      id,
    });
    expect(link.recorder.frames.filter((frame) => frame.t === "resource.changed")).toEqual([
      changed("thread", created.id),
      changed("comment", initial),
      changed("thread", created.id),
      changed("comment", comment.id),
      changed("comment", comment.id),
      changed("comment", comment.id),
    ]);
    expect(unrelated.recorder.frames.filter((frame) => frame.t === "resource.changed")).toEqual([]);
  } finally {
    await Promise.all([closeSocket(link.socket), closeSocket(unrelated.socket)]);
  }
});
