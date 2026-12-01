import { afterEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import type {
  Checkpoint,
  ClientFrame,
  ExportPolicy,
  HttpBodies,
  ServerFrame,
  SubmitTxn,
} from "@blanco/model";
import { coreShapes } from "@blanco/rules";
import type { AssetStore } from "./assets.ts";
import type { RunningServer } from "./server.ts";
import { PgliteStorage } from "./storage.ts";
import {
  closeSocket,
  connect,
  createBoard,
  demoSession,
  expectReady,
  expectSchema,
  issueTicket,
  recordFrames,
  request,
  sendClientFrame,
  startTestServer,
  waitOpen,
  withCreateBoard,
} from "./test-support.ts";

const rect = coreShapes.find(({ type }) => type === "core.rect");
if (!rect) throw new Error("Missing core rectangle");
const rectDefaults = rect.defaults();

const png = new Uint8Array(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
);
const digest = createHash("sha256").update(png).digest("hex");

function node(id: string) {
  return { ...rectDefaults, id, type: "core.rect", v: 1, parentId: null, order: "h", assetIds: [] };
}

interface Editor {
  readonly socket: ReturnType<typeof connect>;
  readonly recorder: ReturnType<typeof recordFrames>;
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
  return { socket, recorder, epoch: ticket.epoch };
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

async function reserve(
  server: RunningServer,
  token: string,
  boardId: string,
  body: HttpBodies["reserveAssetRequest"],
  key: string,
) {
  return await request(server, "POST", `/api/v1/boards/${boardId}/assets`, {
    token,
    body,
    headers: { "idempotency-key": key },
  });
}

async function put(
  server: RunningServer,
  token: string,
  boardId: string,
  assetId: string,
  bytes: Uint8Array,
): Promise<{ readonly status: number; readonly body: unknown }> {
  const response = await fetch(
    `${server.url}/api/v1/boards/${encodeURIComponent(boardId)}/assets/${encodeURIComponent(assetId)}/content`,
    {
      method: "PUT",
      headers: { authorization: `Bearer ${token}` },
      body: bytes,
    },
  );
  const text = await response.text();
  return {
    status: response.status,
    body: text.length === 0 ? undefined : (JSON.parse(text) as unknown),
  };
}

async function read(
  server: RunningServer,
  token: string,
  boardId: string,
  assetId: string,
  variant?: "preview" | "original",
): Promise<{ readonly status: number; readonly bytes: Uint8Array; readonly type: string | null }> {
  const url = new URL(
    `${server.url}/api/v1/boards/${encodeURIComponent(boardId)}/assets/${encodeURIComponent(assetId)}`,
  );
  if (variant !== undefined) url.searchParams.set("variant", variant);
  const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  return {
    status: response.status,
    bytes: new Uint8Array(await response.arrayBuffer()),
    type: response.headers.get("content-type"),
  };
}

let pinCounter = 0;

async function pin(server: RunningServer, token: string, boardId: string): Promise<Checkpoint> {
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
  token: string,
  boardId: string,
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

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

describe("S4 assets", () => {
  it.each(["original", "preview"] as const)(
    "R-09 TASK76-C02 hard rule 10: native gates %s asset reads independently of image export",
    async (variant) => {
      const base = new PgliteStorage("memory://");
      let policy: ExportPolicy = { native: "owner", image: "viewer", clipboard: "viewer" };
      const storage = withCreateBoard(base, (input) =>
        base.createBoard({ ...input, exportPolicy: policy }),
      );
      const server = await startTestServer({ storage });
      cleanups.push(() => server.close());
      const owner = await demoSession(server, "ian");
      const viewer = await demoSession(server, "viewer");
      const variants = variant === "preview" ? [variant, undefined] : [variant];

      for (const [native, image] of [
        ["owner", "viewer"],
        ["viewer", "owner"],
      ] as const) {
        policy = { ...policy, native, image };
        const { board } = await createBoard(server, owner.token, `Native ${native}`);
        const { boardId } = board;
        expect((await storage.getBoard(boardId))?.exportPolicy).toEqual(policy);
        await storage.upsertMember(boardId, "viewer", "viewer");
        expect(
          (
            await reserve(
              server,
              owner.token,
              boardId,
              {
                assetId: "pixel",
                sha256: digest,
                mediaType: "image/png",
                bytes: png.byteLength,
                name: "pixel.png",
              },
              "policy-pixel",
            )
          ).status,
        ).toBe(201);
        expect((await put(server, owner.token, boardId, "pixel", png)).status).toBe(204);

        for (const requested of variants) {
          const original = await read(server, owner.token, boardId, "pixel", requested);
          expect(original).toEqual({ status: 200, bytes: png, type: "image/png" });
          const member = await read(server, viewer.token, boardId, "pixel", requested);
          if (native === "owner") {
            expect(member.status).toBe(403);
            const problem: unknown = JSON.parse(new TextDecoder().decode(member.bytes));
            expectSchema(server, "problem", problem);
            expect(problem).toMatchObject({
              code: "PERMISSION_DENIED",
              message: "Export policy denies this image",
            });
          } else {
            expect(member).toEqual({ status: 200, bytes: png, type: "image/png" });
          }
        }
      }
    },
  );

  it("S4: reserve, digest-checked upload, safe retry, room scope and role checks", async () => {
    const server = await startTestServer();
    cleanups.push(() => server.close());
    const session = await demoSession(server, "ian");
    const created = await createBoard(server, session.token);
    const boardId = created.board.boardId;
    await server.storage.upsertMember(boardId, "yuki", "editor");
    await server.storage.upsertMember(boardId, "viewer", "viewer");
    const yuki = await demoSession(server, "yuki");
    const viewer = await demoSession(server, "viewer");
    const other = await createBoard(server, yuki.token, "Other room");
    const body: HttpBodies["reserveAssetRequest"] = {
      assetId: "pixel",
      sha256: digest,
      mediaType: "image/png",
      bytes: png.byteLength,
      name: "pixel.png",
    };
    const contentPath = `/api/v1/boards/${boardId}/assets/pixel/content`;
    const preflight = await request(server, "OPTIONS", contentPath);
    expect(preflight.status).toBe(204);
    expect(preflight.headers["access-control-allow-methods"]).toContain("PUT");

    const forbidden = await reserve(server, viewer.token, boardId, body, "viewer-key");
    expect(forbidden.status).toBe(403);
    expect((forbidden.body as { code: string }).code).toBe("PERMISSION_DENIED");

    const createdAsset = await reserve(server, session.token, boardId, body, "reserve-key");
    expect(createdAsset.status).toBe(201);
    expectSchema(server, "assetReservation", createdAsset.body);
    expect(createdAsset.body).toEqual({ assetId: "pixel", status: "pending", contentPath });

    const replayed = await reserve(server, session.token, boardId, body, "reserve-key");
    expect(replayed.status).toBe(201);
    expect(replayed.body).toEqual(createdAsset.body);

    const changed = await reserve(
      server,
      session.token,
      boardId,
      { ...body, bytes: png.byteLength + 1 },
      "reserve-key",
    );
    expect(changed.status).toBe(409);
    expect((changed.body as { code: string }).code).toBe("ID_REUSE");

    const wrong = png.slice();
    wrong[wrong.length - 1] = (wrong[wrong.length - 1] ?? 0) ^ 0xff;
    const mismatch = await put(server, session.token, boardId, "pixel", wrong);
    expect(mismatch.status).toBe(400);
    expect((mismatch.body as { code: string }).code).toBe("VALIDATION");
    expect((await server.storage.getAsset(boardId, "pixel"))?.state).toBe("pending");

    const pending = await read(server, yuki.token, boardId, "pixel");
    expect(pending.status).toBe(409);

    const uploaded = await put(server, session.token, boardId, "pixel", png);
    expect(uploaded.status).toBe(204);
    expect((await server.storage.getAsset(boardId, "pixel"))?.state).toBe("ready");

    const retried = await put(server, session.token, boardId, "pixel", png);
    expect(retried.status).toBe(204);

    for (const token of [yuki.token, viewer.token]) {
      const fetched = await read(server, token, boardId, "pixel");
      expect(fetched.status).toBe(200);
      expect(fetched.type).toBe("image/png");
      expect(Buffer.from(fetched.bytes).equals(Buffer.from(png))).toBe(true);
    }

    const crossRoom = await read(server, yuki.token, other.board.boardId, "pixel");
    expect(crossRoom.status).toBe(404);

    const attached = await checkpoint(server, session.token, boardId);
    expect(attached.scene.assets.map((asset) => asset.id)).toEqual([]);

    await server.storage.removeMember({ boardId, memberId: "yuki" });
    const removed = await read(server, yuki.token, boardId, "pixel");
    expect(removed.status).toBe(404);

    const duplicate = await reserve(
      server,
      session.token,
      boardId,
      { ...body, assetId: "pixel-copy" },
      "copy-key",
    );
    expect(duplicate.status).toBe(201);
    expect(duplicate.body).toMatchObject({ assetId: "pixel-copy", status: "ready" });
  });

  it("TASK70-V04: a digest match requires matching media type and size before reuse", async () => {
    const server = await startTestServer();
    cleanups.push(() => server.close());
    const session = await demoSession(server, "ian");
    const {
      board: { boardId },
    } = await createBoard(server, session.token);
    const input = {
      assetId: "original",
      sha256: digest,
      mediaType: "image/png" as const,
      bytes: png.byteLength,
    };
    await reserve(server, session.token, boardId, input, "original");
    expect((await put(server, session.token, boardId, input.assetId, png)).status).toBe(204);

    for (const candidate of [
      { ...input, assetId: "different-type", mediaType: "image/jpeg" as const },
      { ...input, assetId: "different-size", bytes: png.byteLength + 1 },
    ]) {
      const response = await reserve(server, session.token, boardId, candidate, candidate.assetId);
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ status: "pending" });
      expect((await read(server, session.token, boardId, candidate.assetId)).status).toBe(409);
      expect((await put(server, session.token, boardId, candidate.assetId, png)).status).toBe(400);
      expect((await server.storage.getAsset(boardId, candidate.assetId))?.state).toBe("pending");
    }
    const original = await read(server, session.token, boardId, input.assetId);
    expect(original).toMatchObject({ status: 200, type: "image/png", bytes: png });
  });

  it("S4: asset.attach accepts a ready asset and refuses a pending one", async () => {
    const server = await startTestServer();
    cleanups.push(() => server.close());
    const session = await demoSession(server, "ian");
    const created = await createBoard(server, session.token);
    const boardId = created.board.boardId;
    const editor = await openEditor(server, boardId, session.token);
    try {
      await submit(server, editor, {
        boardId,
        epoch: editor.epoch,
        baseSeq: 0,
        id: "add",
        ops: [{ op: "node.add", node: node("n") }],
      });
      const pendingBody: HttpBodies["reserveAssetRequest"] = {
        assetId: "later",
        sha256: digest,
        mediaType: "image/png",
        bytes: png.byteLength,
        name: "pixel.png",
      };
      await reserve(server, session.token, boardId, pendingBody, "pending-key");
      const pending = await submit(server, editor, {
        boardId,
        epoch: editor.epoch,
        baseSeq: 1,
        id: "attach-pending",
        ops: [{ op: "asset.attach", assetId: "later" }],
      });
      expect(pending[0]).toMatchObject({ t: "reject", problem: { code: "NOT_FOUND" } });

      await reserve(
        server,
        session.token,
        boardId,
        { ...pendingBody, assetId: "ready" },
        "ready-key",
      );
      expect((await put(server, session.token, boardId, "ready", png)).status).toBe(204);
      const accepted = await submit(server, editor, {
        boardId,
        epoch: editor.epoch,
        baseSeq: 1,
        id: "attach-ready",
        ops: [{ op: "asset.attach", assetId: "ready" }],
      });
      expect(accepted.at(-1)).toMatchObject({ t: "ack", seq: 2 });
      const state = await pin(server, session.token, boardId);
      expect(state.scene.assets).toEqual([
        {
          id: "ready",
          sha256: digest,
          name: "pixel.png",
          mediaType: "image/png",
          size: png.byteLength,
          width: 1,
          height: 1,
        },
      ]);
    } finally {
      await closeSocket(editor.socket);
    }
  });

  it("S4: a failed object store leaves the asset pending while text and structure continue", async () => {
    const failing: AssetStore = {
      put: () => Promise.reject(new Error("object store down")),
      read: () => Promise.resolve(undefined),
    };
    const server = await startTestServer({ assetStore: failing });
    cleanups.push(() => server.close());
    const session = await demoSession(server, "ian");
    const created = await createBoard(server, session.token);
    const boardId = created.board.boardId;
    const editor = await openEditor(server, boardId, session.token);
    try {
      const body: HttpBodies["reserveAssetRequest"] = {
        assetId: "unreachable",
        sha256: digest,
        mediaType: "image/png",
        bytes: png.byteLength,
      };
      await reserve(server, session.token, boardId, body, "down-key");
      const attempted = await put(server, session.token, boardId, "unreachable", png);
      expect(attempted.status).toBe(503);
      expect((attempted.body as { retryable: boolean }).retryable).toBe(true);
      expect((await server.storage.getAsset(boardId, "unreachable"))?.state).toBe("pending");

      const added = await submit(server, editor, {
        boardId,
        epoch: editor.epoch,
        baseSeq: 0,
        id: "add",
        ops: [{ op: "node.add", node: node("n") }],
      });
      expect(added.at(-1)).toMatchObject({ t: "ack", seq: 1 });
      const text = await submit(server, editor, {
        boardId,
        epoch: editor.epoch,
        baseSeq: 1,
        id: "text",
        ops: [
          {
            op: "text.replaceIf",
            at: { nodeId: "n", field: "label" },
            expectedHash: createHash("sha256").update("").digest("hex"),
            text: "text still commits",
          },
        ],
      });
      expect(text.at(-1)).toMatchObject({ t: "ack", seq: 2 });
      expect((await server.storage.getBoard(boardId))?.head).toBe(2);
    } finally {
      await closeSocket(editor.socket);
    }
  });
});
