import { expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { validateScene, type SubmitOp, type Scene, type SceneNode } from "@blanco/model";
import { coreShapes } from "@blanco/rules";
import { startServer, type RunningServer } from "./server.ts";
import { PgliteStorage } from "./storage.ts";
import {
  ALLOWED_ORIGIN,
  closeSocket,
  collectUntil,
  connect,
  createBoard,
  demoSession,
  issueTicket,
  manualClock,
  recordFrames,
  request,
  sendClientFrame,
  startTestServer,
  waitClosed,
  waitOpen,
  withSetMemberRole,
} from "./test-support.ts";

const rect = coreShapes.find(({ type }) => type === "core.rect");
if (!rect) throw new Error("Missing core rectangle");
const rectDefaults = rect.defaults();

function rectNode(id: string): SceneNode {
  return { ...rectDefaults, id, type: "core.rect", v: 1, parentId: null, order: "h", assetIds: [] };
}

async function ownerBoard(
  server: RunningServer,
  title = "Board",
): Promise<{ readonly token: string; readonly boardId: string }> {
  const session = await demoSession(server, "ian");
  const { board } = await createBoard(server, session.token, title);
  return { token: session.token, boardId: board.boardId };
}

function future(now: number, ms = 60_000): number {
  return now + ms;
}

async function createInvite(
  server: RunningServer,
  token: string,
  boardId: string,
  body: { role: string; expiresAt: number; maxUses?: number },
  key: string,
) {
  return await request(server, "POST", `/api/v1/boards/${boardId}/invites`, {
    token,
    body,
    headers: { "idempotency-key": key },
  });
}

async function redeem(server: RunningServer, token: string, secret: string, key: string) {
  return await request(server, "POST", "/api/v1/invites/redeem", {
    token,
    body: { secret },
    headers: { "idempotency-key": key },
  });
}

async function openRoom(server: RunningServer, token: string, boardId: string) {
  const ticket = await issueTicket(server, token, boardId);
  const socket = connect(server, boardId);
  await waitOpen(socket);
  const frames = recordFrames(server, socket);
  sendClientFrame(server, socket, {
    t: "hello",
    ticket: ticket.ticket,
    protocol: 2,
    epoch: ticket.epoch,
    since: ticket.head,
  });
  await frames.waitFor((items) => items.some((frame) => frame.t === "ready"));
  return { socket, frames };
}

async function submitOps(
  server: RunningServer,
  token: string,
  boardId: string,
  ops: readonly SubmitOp[],
) {
  const ticket = await issueTicket(server, token, boardId);
  const socket = connect(server, boardId);
  try {
    await waitOpen(socket);
    sendClientFrame(server, socket, {
      t: "hello",
      ticket: ticket.ticket,
      protocol: 2,
      epoch: ticket.epoch,
      since: ticket.head,
    });
    await collectUntil(server, socket, (frame) => frame.t === "ready");
    sendClientFrame(server, socket, {
      t: "submit",
      txn: { boardId, id: "fixture", epoch: ticket.epoch, baseSeq: ticket.head, ops },
    });
    return await collectUntil(
      server,
      socket,
      (frame) => frame.t === "ack" || frame.t === "reject" || frame.t === "error",
    );
  } finally {
    await closeSocket(socket);
  }
}

it("TASK-68: owner creates, lists and replays an invite without exposing its secret", async () => {
  const server = await startTestServer();
  const warning = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    const { token, boardId } = await ownerBoard(server);
    const now = server.clock.now();
    const body = { role: "editor", expiresAt: future(now), maxUses: 2 };
    const created = await createInvite(server, token, boardId, body, "invite-key");
    expect(created.status).toBe(201);
    const createdBody = created.body as {
      invite: {
        inviteId: string;
        role: string;
        maxUses: number;
        useCount: number;
        revokedAt: unknown;
      };
      secret: string;
    };
    expect(createdBody.invite).toMatchObject({
      role: "editor",
      maxUses: 2,
      useCount: 0,
      revokedAt: null,
    });
    expect(createdBody.secret.length).toBeGreaterThan(0);

    const listed = await request(server, "GET", `/api/v1/boards/${boardId}/invites`, { token });
    expect(listed.status).toBe(200);
    expect(listed.body).toMatchObject({
      invites: [{ inviteId: createdBody.invite.inviteId, role: "editor", maxUses: 2 }],
    });
    expect(JSON.stringify(listed.body)).not.toContain(createdBody.secret);

    const replay = await createInvite(server, token, boardId, body, "invite-key");
    expect(replay.status).toBe(201);
    expect((replay.body as { secret: string }).secret).toBe(createdBody.secret);
    const changed = await createInvite(
      server,
      token,
      boardId,
      { ...body, role: "viewer" },
      "invite-key",
    );
    expect(changed.status).toBe(409);
    expect(changed.body).toMatchObject({ code: "ID_REUSE" });

    const yuki = await demoSession(server, "yuki");
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const denied = await request(server, "GET", `/api/v1/boards/${boardId}/invites`, {
      token: yuki.token,
    });
    expect(denied.status).toBe(403);
    expect(denied.body).toMatchObject({ code: "PERMISSION_DENIED" });

    expect(warning.mock.calls.flat().join(" ")).not.toContain(createdBody.secret);
  } finally {
    warning.mockRestore();
    await server.close();
  }
});

it("TASK-68: redeeming grants the role, increments acl_rev and refuses a second membership", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await ownerBoard(server);
    const now = server.clock.now();
    const invite = await createInvite(
      server,
      token,
      boardId,
      { role: "editor", expiresAt: future(now), maxUses: 2 },
      "redeem-invite",
    );
    const secret = (invite.body as { secret: string }).secret;
    const beforeRev = (await server.storage.getBoard(boardId))?.aclRev;
    const yuki = await demoSession(server, "yuki");
    const first = await redeem(server, yuki.token, secret, "redeem-yuki");
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ boardId, role: "editor" });
    expect((await server.storage.getBoard(boardId))?.aclRev).toBe((beforeRev ?? 0) + 1);
    expect(await server.storage.getMember(boardId, "yuki")).toMatchObject({ role: "editor" });

    const replay = await redeem(server, yuki.token, secret, "redeem-yuki");
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
    const afterReplay = await request(server, "GET", `/api/v1/boards/${boardId}/invites`, {
      token,
    });
    expect(afterReplay.body).toMatchObject({ invites: [{ useCount: 1 }] });

    const conflict = await redeem(server, yuki.token, secret, "redeem-yuki-again");
    expect(conflict.status).toBe(409);
    expect(conflict.body).toMatchObject({ code: "CONFLICT" });

    const members = await request(server, "GET", `/api/v1/boards/${boardId}/members`, {
      token: yuki.token,
    });
    expect(members.status).toBe(200);
    const memberRoles = Object.fromEntries(
      (members.body as { members: readonly { memberId: string; role: string }[] }).members.map(
        ({ memberId, role }) => [memberId, role],
      ),
    );
    expect(memberRoles).toMatchObject({ ian: "owner", yuki: "editor" });
  } finally {
    await server.close();
  }
});

it("TASK-68: expired, revoked and exhausted invites are not redeemable", async () => {
  const clock = manualClock();
  const server = await startTestServer({ clock: clock.clock });
  try {
    const { token, boardId } = await ownerBoard(server);
    const now = clock.clock.now();
    const expired = await createInvite(
      server,
      token,
      boardId,
      { role: "viewer", expiresAt: future(now, 1_000) },
      "expired-invite",
    );
    const revoked = await createInvite(
      server,
      token,
      boardId,
      { role: "commenter", expiresAt: future(now) },
      "revoked-invite",
    );
    const exhausted = await createInvite(
      server,
      token,
      boardId,
      { role: "viewer", expiresAt: future(now), maxUses: 1 },
      "exhausted-invite",
    );
    const revokedSecret = (revoked.body as { secret: string }).secret;
    const revokedId = (revoked.body as { invite: { inviteId: string } }).invite.inviteId;
    const revoke = await request(
      server,
      "DELETE",
      `/api/v1/boards/${boardId}/invites/${revokedId}`,
      { token },
    );
    expect(revoke.status).toBe(200);
    clock.advance(2_000);

    const expiredSecret = (expired.body as { secret: string }).secret;
    const expiredResult = await redeem(
      server,
      (await demoSession(server, "viewer")).token,
      expiredSecret,
      "redeem-expired",
    );
    expect(expiredResult.status).toBe(404);
    expect(JSON.stringify(expiredResult.body)).not.toContain(expiredSecret);
    const revokedResult = await redeem(
      server,
      (await demoSession(server, "viewer")).token,
      revokedSecret,
      "redeem-revoked",
    );
    expect(revokedResult.status).toBe(404);
    expect(JSON.stringify(revokedResult.body)).not.toContain(revokedSecret);
    const unknownSecret = "unknown-secret-never-echoed";
    const unknown = await redeem(
      server,
      (await demoSession(server, "viewer")).token,
      unknownSecret,
      "redeem-unknown",
    );
    expect(unknown.status).toBe(404);
    expect(JSON.stringify(unknown.body)).not.toContain(unknownSecret);

    const firstUse = await redeem(
      server,
      (await demoSession(server, "commenter")).token,
      (exhausted.body as { secret: string }).secret,
      "redeem-exhausted",
    );
    expect(firstUse.status).toBe(200);
    const exhaustedResult = await redeem(
      server,
      (await demoSession(server, "viewer")).token,
      (exhausted.body as { secret: string }).secret,
      "redeem-exhausted-again",
    );
    expect(exhaustedResult.status).toBe(404);
  } finally {
    await server.close();
  }
});

it("TASK-68: revoking is owner-only and repeat revocations keep the original time", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await ownerBoard(server);
    const created = await createInvite(
      server,
      token,
      boardId,
      { role: "editor", expiresAt: future(server.clock.now()) },
      "revoke-key",
    );
    const inviteId = (created.body as { invite: { inviteId: string } }).invite.inviteId;
    const first = await request(server, "DELETE", `/api/v1/boards/${boardId}/invites/${inviteId}`, {
      token,
    });
    expect(first.status).toBe(200);
    const revokedAt = (first.body as { revokedAt: number }).revokedAt;
    const second = await request(
      server,
      "DELETE",
      `/api/v1/boards/${boardId}/invites/${inviteId}`,
      { token },
    );
    expect(second.status).toBe(200);
    expect(second.body).toEqual({ inviteId, revokedAt });

    const yuki = await demoSession(server, "yuki");
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const denied = await request(
      server,
      "DELETE",
      `/api/v1/boards/${boardId}/invites/${inviteId}`,
      { token: yuki.token },
    );
    expect(denied.status).toBe(403);
    const missing = await request(
      server,
      "DELETE",
      `/api/v1/boards/${boardId}/invites/no-such-invite`,
      { token },
    );
    expect(missing.status).toBe(404);
  } finally {
    await server.close();
  }
});

it("TASK-68: member role changes notify open sockets and keep an owner", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await ownerBoard(server);
    const yuki = await demoSession(server, "yuki");
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const room = await openRoom(server, yuki.token, boardId);
    const beforeRev = (await server.storage.getBoard(boardId))?.aclRev ?? 0;
    const changed = await request(server, "PATCH", `/api/v1/boards/${boardId}/members/yuki`, {
      token,
      body: { role: "viewer" },
      headers: { "idempotency-key": "role-key" },
    });
    expect(changed.status).toBe(200);
    expect(changed.body).toEqual({ member: { memberId: "yuki", role: "viewer" } });
    expect((await server.storage.getBoard(boardId))?.aclRev).toBe(beforeRev + 1);
    await room.frames.waitFor((frames) =>
      frames.some((frame) => frame.t === "role.changed" && frame.role === "viewer"),
    );

    const replay = await request(server, "PATCH", `/api/v1/boards/${boardId}/members/yuki`, {
      token,
      body: { role: "viewer" },
      headers: { "idempotency-key": "role-key" },
    });
    expect(replay.body).toEqual(changed.body);
    const reuse = await request(server, "PATCH", `/api/v1/boards/${boardId}/members/yuki`, {
      token,
      body: { role: "commenter" },
      headers: { "idempotency-key": "role-key" },
    });
    expect(reuse.status).toBe(409);
    expect(reuse.body).toMatchObject({ code: "ID_REUSE" });

    sendClientFrame(server, room.socket, {
      t: "submit",
      txn: {
        boardId,
        id: "after-demotion",
        epoch: 1,
        baseSeq: 0,
        ops: [{ op: "node.add", node: rectNode("after-demotion") }],
      },
    });
    const outcome = await collectUntil(
      server,
      room.socket,
      (frame) => frame.t === "ack" || frame.t === "reject",
    );
    expect(outcome.at(-1)).toMatchObject({
      t: "reject",
      problem: { code: "PERMISSION_DENIED" },
    });

    const lastOwner = await request(server, "PATCH", `/api/v1/boards/${boardId}/members/ian`, {
      token,
      body: { role: "editor" },
    });
    expect(lastOwner.status).toBe(422);
    expect(lastOwner.body).toMatchObject({ code: "RULE_VIOLATION" });
    expect(await server.storage.getMember(boardId, "ian")).toMatchObject({ role: "owner" });

    const removal = await request(server, "DELETE", `/api/v1/boards/${boardId}/members/yuki`, {
      token,
    });
    expect(removal.status).toBe(200);
    expect(removal.body).toEqual({ memberId: "yuki" });
    expect((await server.storage.getBoard(boardId))?.aclRev).toBe(beforeRev + 2);
    await room.frames.waitFor((frames) =>
      frames.some((frame) => frame.t === "role.changed" && frame.role === null),
    );
    expect(await waitClosed(room.socket)).toMatchObject({ code: 1008 });
    expect(await server.storage.getMember(boardId, "yuki")).toBeUndefined();

    const removeOwner = await request(server, "DELETE", `/api/v1/boards/${boardId}/members/ian`, {
      token,
    });
    expect(removeOwner.status).toBe(422);
    expect(removeOwner.body).toMatchObject({ code: "RULE_VIOLATION" });
    const missing = await request(
      server,
      "DELETE",
      `/api/v1/boards/${boardId}/members/no-such-member`,
      { token },
    );
    expect(missing.status).toBe(404);
    const afterRemoval = await request(server, "GET", `/api/v1/boards/${boardId}/members`, {
      token: yuki.token,
    });
    expect(afterRemoval.status).toBe(404);
  } finally {
    await server.close();
  }
});

it("TASK-68: listMembers requires membership and returns viewer-readable descriptions", async () => {
  const server = await startTestServer();
  try {
    const { boardId } = await ownerBoard(server);
    const viewer = await demoSession(server, "viewer");
    await server.storage.upsertMember(boardId, "viewer", "viewer");
    const listed = await request(server, "GET", `/api/v1/boards/${boardId}/members`, {
      token: viewer.token,
    });
    expect(listed.status).toBe(200);
    const listedRoles = Object.fromEntries(
      (listed.body as { members: readonly { memberId: string; role: string }[] }).members.map(
        ({ memberId, role }) => [memberId, role],
      ),
    );
    expect(listedRoles).toMatchObject({ ian: "owner", viewer: "viewer" });
    const outsider = await demoSession(server, "commenter");
    const denied = await request(server, "GET", `/api/v1/boards/${boardId}/members`, {
      token: outsider.token,
    });
    expect(denied.status).toBe(404);
    expect(denied.body).toMatchObject({ code: "NOT_FOUND" });
  } finally {
    await server.close();
  }
});

it("TASK-68: CORS answers allowed preflights and refuses others", async () => {
  const server = await startTestServer();
  try {
    const preflight = await request(server, "OPTIONS", "/api/v1/boards", {
      origin: ALLOWED_ORIGIN,
      headers: {
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type, idempotency-key",
      },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe(ALLOWED_ORIGIN);
    expect(preflight.headers["access-control-allow-methods"]).toContain("POST");
    expect(preflight.headers["access-control-allow-headers"]?.toLowerCase()).toContain(
      "idempotency-key",
    );

    const refused = await request(server, "OPTIONS", "/api/v1/boards", {
      origin: "http://refused.example",
      headers: { "access-control-request-method": "POST" },
    });
    expect(refused.status).toBe(403);
    expect(refused.headers["access-control-allow-origin"]).toBeUndefined();

    const actual = await request(server, "GET", "/api/v1/health", { origin: ALLOWED_ORIGIN });
    expect(actual.status).toBe(200);
    expect(actual.headers["access-control-allow-origin"]).toBe(ALLOWED_ORIGIN);
    expect(actual.headers["access-control-allow-origin"]).not.toBe("*");
    const refusedActual = await request(server, "GET", "/api/v1/health", {
      origin: "http://refused.example",
    });
    expect(refusedActual.status).toBe(403);
    expect(refusedActual.headers["access-control-allow-origin"]).toBeUndefined();
  } finally {
    await server.close();
  }
});

it("TASK-68: the TR-46 fixture uses the current Kanban fields and is accepted", async () => {
  const scene = JSON.parse(
    await readFile(
      new URL("../../../contracts-draft/examples/scene.json", import.meta.url),
      "utf8",
    ),
  ) as Scene;
  expect(validateScene(scene)).toEqual([]);
  const cards = scene.nodes.filter((node) => node.type === "blanco.kanban.card");
  expect(cards.length).toBeGreaterThan(0);
  for (const card of cards) {
    expect(card.props).toHaveProperty("deadline");
    expect(card.props["checklist"]).not.toBeInstanceOf(Array);
  }
  const server = await startTestServer();
  try {
    const { token, boardId } = await ownerBoard(server);
    const frames = await submitOps(
      server,
      token,
      boardId,
      scene.nodes.map((node) => ({ op: "node.add", node })),
    );
    expect(frames).toContainEqual(expect.objectContaining({ t: "ack", outcome: "applied" }));
  } finally {
    await server.close();
  }
});

it("TASK-68: INVITE_SECRET_KEY is required at startup", async () => {
  await expect(startServer({ config: { inviteSecretKey: "" } })).rejects.toThrow(
    "INVITE_SECRET_KEY",
  );
});

function gatedStorage() {
  const base = new PgliteStorage("memory://");
  let entered!: () => void;
  let release!: () => void;
  const enteredPromise = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let first = true;
  const storage = withSetMemberRole(base, async (input) => {
    if (first) {
      first = false;
      entered();
      await gate;
    }
    return await base.setMemberRole(input);
  });
  return { storage, entered: enteredPromise, release };
}

it("TASK68-01: a queued create-invite rechecks the caller after demotion", async () => {
  const { storage, entered, release } = gatedStorage();
  const server = await startTestServer({ storage });
  try {
    const { token, boardId } = await ownerBoard(server);
    const yuki = await demoSession(server, "yuki");
    await server.storage.upsertMember(boardId, "yuki", "owner");
    const patch = request(server, "PATCH", `/api/v1/boards/${boardId}/members/yuki`, {
      token,
      body: { role: "viewer" },
    });
    await entered;
    const post = createInvite(
      server,
      yuki.token,
      boardId,
      { role: "editor", expiresAt: future(server.clock.now()) },
      "queued-invite",
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    const [demoted, created] = await Promise.all([patch, post]);
    expect(demoted.status).toBe(200);
    expect(created.status).toBe(403);
    expect(created.body).toMatchObject({ code: "PERMISSION_DENIED" });
    const listed = await request(server, "GET", `/api/v1/boards/${boardId}/invites`, { token });
    expect(listed.body).toEqual({ invites: [] });
  } finally {
    release();
    await server.close();
  }
});

it("TASK68-02: a redemption queued across expiry uses the in-lock clock", async () => {
  const clock = manualClock();
  const { storage, entered, release } = gatedStorage();
  const server = await startTestServer({ clock: clock.clock, storage });
  try {
    const { token, boardId } = await ownerBoard(server);
    const created = await createInvite(
      server,
      token,
      boardId,
      { role: "viewer", expiresAt: clock.clock.now() + 1_000 },
      "clock-invite",
    );
    const secret = (created.body as { secret: string }).secret;
    await server.storage.upsertMember(boardId, "yuki", "editor");
    const viewer = await demoSession(server, "viewer");
    const patch = request(server, "PATCH", `/api/v1/boards/${boardId}/members/yuki`, {
      token,
      body: { role: "viewer" },
    });
    await entered;
    const redemption = redeem(server, viewer.token, secret, "clock-redeem");
    await new Promise((resolve) => setTimeout(resolve, 200));
    clock.advance(1_000);
    release();
    const [demoted, redeemed] = await Promise.all([patch, redemption]);
    expect(demoted.status).toBe(200);
    expect(redeemed.status).toBe(404);
    expect(await server.storage.getMember(boardId, "viewer")).toBeUndefined();
    const listed = await request(server, "GET", `/api/v1/boards/${boardId}/invites`, { token });
    expect(listed.body).toMatchObject({ invites: [{ useCount: 0 }] });
  } finally {
    release();
    await server.close();
  }
});

it("TASK68-03: a matching create receipt replays after expiry", async () => {
  const clock = manualClock();
  const server = await startTestServer({ clock: clock.clock });
  try {
    const { token, boardId } = await ownerBoard(server);
    const body = { role: "editor", expiresAt: clock.clock.now() + 1_000, maxUses: 2 };
    const first = await createInvite(server, token, boardId, body, "expiry-replay");
    const secret = (first.body as { secret: string }).secret;
    const expiresAt = (first.body as { invite: { expiresAt: number } }).invite.expiresAt;
    clock.advance(2_000);
    const replay = await createInvite(server, token, boardId, body, "expiry-replay");
    expect(replay.status).toBe(201);
    expect((replay.body as { secret: string }).secret).toBe(secret);
    expect((replay.body as { invite: { expiresAt: number } }).invite.expiresAt).toBe(expiresAt);
    const listed = await request(server, "GET", `/api/v1/boards/${boardId}/invites`, { token });
    expect((listed.body as { invites: unknown[] }).invites).toHaveLength(1);
  } finally {
    await server.close();
  }
});

it("TASK68-04: a changed redeem body under the same key is ID_REUSE", async () => {
  const server = await startTestServer();
  try {
    const { token, boardId } = await ownerBoard(server);
    const created = await createInvite(
      server,
      token,
      boardId,
      { role: "editor", expiresAt: future(server.clock.now()), maxUses: 2 },
      "changed-redeem",
    );
    const secret = (created.body as { secret: string }).secret;
    const yuki = await demoSession(server, "yuki");
    const first = await redeem(server, yuki.token, secret, "changed-key");
    expect(first.status).toBe(200);
    const changed = await redeem(server, yuki.token, "not-a-real-secret", "changed-key");
    expect(changed.status).toBe(409);
    expect(changed.body).toMatchObject({ code: "ID_REUSE" });
    const listed = await request(server, "GET", `/api/v1/boards/${boardId}/invites`, { token });
    expect(listed.body).toMatchObject({ invites: [{ useCount: 1 }] });
  } finally {
    await server.close();
  }
});
