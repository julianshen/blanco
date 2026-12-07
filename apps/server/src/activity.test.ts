import { randomUUID } from "node:crypto";
import type { HttpBodies, ServerFrame } from "@blanco/model";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { RunningServer } from "./server.ts";
import {
  closeSocket,
  connect,
  createBoard,
  demoSession,
  expectSchema,
  issueTicket,
  recordFrames,
  request,
  sendClientFrame,
  testServerFixture,
  waitOpen,
} from "./test-support.ts";

const fixture = testServerFixture();
let server: RunningServer;
let owner: string;
let editor: string;
let commenter: string;
let viewer: string;

beforeAll(async () => {
  server = await fixture.start();
  const sessions = await Promise.all(
    ["ian", "yuki", "commenter", "viewer"].map((id) => demoSession(server, id)),
  );
  [owner, editor, commenter, viewer] = sessions.map(({ token }) => token) as [
    string,
    string,
    string,
    string,
  ];
}, 30_000);

afterAll(async () => {
  await fixture.close();
});

async function board() {
  const { board: found } = await createBoard(server, owner);
  return { id: found.boardId, path: `/api/v1/boards/${found.boardId}` };
}

function read(path: string, token = owner, query = "after=") {
  return request(server, "GET", `${path}/activity?${query}`, { token });
}

function write(path: string, body: unknown, key = randomUUID()) {
  return request(server, "POST", path, { token: owner, body, headers: { "idempotency-key": key } });
}

async function live(boardId: string, token = owner) {
  const ticket = await issueTicket(server, token, boardId);
  const socket = connect(server, boardId);
  const frames = recordFrames(server, socket);
  await waitOpen(socket);
  sendClientFrame(server, socket, {
    t: "hello",
    protocol: 2,
    ticket: ticket.ticket,
    epoch: 0,
    since: 0,
  });
  await frames.waitFor((seen) => seen.some((frame) => frame.t === "ready"));
  return { boardId, ticket, socket, frames };
}

async function add(link: Awaited<ReturnType<typeof live>>, baseSeq: number, id: string) {
  const shape = server.rules.shape("core.rect");
  if (!shape) throw new Error("Missing rect");
  const txnId = randomUUID();
  sendClientFrame(server, link.socket, {
    t: "submit",
    txn: {
      boardId: link.boardId,
      epoch: link.ticket.epoch,
      id: txnId,
      baseSeq,
      description: "Add rectangle",
      ops: [
        {
          op: "node.add",
          node: {
            ...shape.defaults(),
            id,
            type: "core.rect",
            v: 1,
            order: "h",
            parentId: null,
            assetIds: [],
            texts: { label: "Private canvas text" },
          },
        },
      ],
    },
  });
  await link.frames.waitFor((seen) =>
    seen.some((frame) => frame.t === "ack" && frame.txnId === txnId),
  );
}

const notices = (frames: readonly ServerFrame[]) =>
  frames.filter(
    (frame) =>
      frame.t === "resource.changed" && (frame.kind === "activity" || frame.kind === "version"),
  );

it("TASK-83: commit, version and restore are durable, metadata-only activity with room-scoped notices", async () => {
  const target = await board();
  const other = await board();
  await server.storage.upsertMember(target.id, "yuki", "editor");
  const inside = await live(target.id, editor);
  const outside = await live(other.id);
  try {
    expect((await read(target.path)).status).toBe(200);
    await add(inside, 0, "r1");
    const key = randomUUID();
    const created = await write(`${target.path}/versions`, { name: "Private version title" }, key);
    expect(created.status).toBe(201);
    expect(
      await write(`${target.path}/versions`, { name: "Private version title" }, key),
    ).toMatchObject({
      status: 201,
      body: created.body,
    });
    const { version } = created.body as HttpBodies["createVersionResponse"];
    await add(inside, 1, "r2");
    const restored = await write(`${target.path}/versions/${version.versionId}/restore`, {
      expectedEpoch: 1,
      expectedSeq: 2,
    });
    expect(restored.status).toBe(200);

    const result = await read(target.path, editor);
    expect(result.status).toBe(200);
    expectSchema(server, "listActivityResponse", result.body);
    const activity = result.body as HttpBodies["listActivityResponse"];
    expect(activity.next).toBeNull();
    expect(
      activity.entries.map(({ kind, actor, affected, outcome, description }) => ({
        kind,
        actor,
        affected,
        outcome,
        description,
      })),
    ).toEqual([
      {
        kind: "restore",
        actor: { id: "ian", name: "Ian" },
        affected: ["r2"],
        outcome: "applied",
        description: undefined,
      },
      {
        kind: "commit",
        actor: { id: "yuki", name: "Yuki" },
        affected: ["r2"],
        outcome: "applied",
        description: "Add rectangle",
      },
      {
        kind: "version",
        actor: { id: "ian", name: "Ian" },
        affected: [],
        outcome: "applied",
        description: undefined,
      },
      {
        kind: "commit",
        actor: { id: "yuki", name: "Yuki" },
        affected: ["r1"],
        outcome: "applied",
        description: "Add rectangle",
      },
    ]);
    expect(JSON.stringify(result.body)).not.toMatch(
      /Private canvas text|Private version title|assetBytes|ops|requestId/u,
    );
    sendClientFrame(server, inside.socket, { t: "ping", nonce: "activity-complete" });
    await inside.frames.waitFor((seen) =>
      seen.some((frame) => frame.t === "pong" && frame.nonce === "activity-complete"),
    );
    expect(notices(inside.frames.frames)).toEqual([
      { t: "resource.changed", kind: "activity", id: activity.entries[3]?.id },
      { t: "resource.changed", kind: "activity", id: activity.entries[2]?.id },
      { t: "resource.changed", kind: "version", id: version.versionId },
      { t: "resource.changed", kind: "activity", id: activity.entries[1]?.id },
      { t: "resource.changed", kind: "activity", id: activity.entries[0]?.id },
    ]);
    sendClientFrame(server, outside.socket, { t: "ping", nonce: "activity-scope" });
    await outside.frames.waitFor((seen) =>
      seen.some((frame) => frame.t === "pong" && frame.nonce === "activity-scope"),
    );
    expect(notices(outside.frames.frames)).toEqual([]);
    expect((await read(other.path)).body).toEqual({ entries: [], next: null });
  } finally {
    await Promise.all([closeSocket(inside.socket), closeSocket(outside.socket)]);
  }
});

it("TASK-83: members read bounded pages; cursor boundaries and board authorization hold", async () => {
  const target = await board();
  const foreign = await board();
  for (const [id, role] of [
    ["yuki", "editor"],
    ["commenter", "commenter"],
    ["viewer", "viewer"],
  ] as const) {
    await server.storage.upsertMember(target.id, id, role);
  }
  const inside = await live(target.id);
  try {
    for (let index = 0; index < 26; index++) {
      await add(inside, index, `rect-${String(index)}`);
    }
    for (const token of [owner, editor, commenter, viewer]) {
      expect((await read(target.path, token)).status).toBe(200);
    }
    expect((await read(foreign.path, viewer)).status).toBe(404);
    expect((await request(server, "GET", `${target.path}/activity`)).status).toBe(401);
    const first = (await read(target.path, viewer)).body as HttpBodies["listActivityResponse"];
    expect(first.entries).toHaveLength(25);
    expect(first.entries[0]?.affected).toEqual(["rect-25"]);
    expect(first.next).toBeTruthy();
    if (!first.next) throw new Error("Expected another page");
    await add(inside, 26, "intervening");
    const last = (await read(target.path, viewer, `after=${encodeURIComponent(first.next)}`))
      .body as HttpBodies["listActivityResponse"];
    expect(last).toMatchObject({ entries: [{ affected: ["rect-0"] }], next: null });
    const filtered = (await read(target.path, viewer, "after=&objectId=rect-0"))
      .body as HttpBodies["listActivityResponse"];
    expect(filtered).toMatchObject({ entries: [{ affected: ["rect-0"] }], next: null });
    expect((await read(target.path, owner, "after=bad!")).status).toBe(400);
    expect(
      (
        await request(server, "DELETE", `${target.path}/members/viewer`, {
          token: owner,
          headers: { "idempotency-key": randomUUID() },
        })
      ).status,
    ).toBe(200);
    expect((await read(target.path, viewer)).status).toBe(404);
  } finally {
    await closeSocket(inside.socket);
  }
}, 20_000);
