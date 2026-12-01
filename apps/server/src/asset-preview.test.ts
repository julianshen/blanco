import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { LIMITS, type ExportPolicy, type HttpBodies } from "@blanco/model";
import type { RunningServer } from "./server.ts";
import { PgliteStorage } from "./storage.ts";
import {
  createBoard,
  demoSession,
  expectSchema,
  request,
  startTestServer,
  withCreateBoard,
} from "./test-support.ts";

const original = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const preview = Buffer.from(
  "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEALmk0mk0iIiIiIgBoSygABc6zbAAA",
  "base64",
);

function metadata(bytes: Buffer, mediaType: string) {
  return {
    sha256: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
    mediaType,
  };
}

const previewInfo = metadata(preview, "image/webp");
const originalInfo = { assetId: "pixel", ...metadata(original, "image/png") };

async function withBoard(
  native: ExportPolicy["native"],
  run: (server: RunningServer, boardId: string, editor: string, viewer: string) => Promise<void>,
): Promise<void> {
  const base = new PgliteStorage("memory://");
  const storage = withCreateBoard(base, (input) =>
    base.createBoard({ ...input, exportPolicy: { ...input.exportPolicy, native } }),
  );
  const server = await startTestServer({ storage });
  try {
    const owner = await demoSession(server, "ian");
    const editor = await demoSession(server, "yuki");
    const viewer = await demoSession(server, "viewer");
    const { board } = await createBoard(server, owner.token);
    await storage.upsertMember(board.boardId, "yuki", "editor");
    await storage.upsertMember(board.boardId, "viewer", "viewer");
    await run(server, board.boardId, editor.token, viewer.token);
  } finally {
    await server.close();
  }
}

function reserve(
  server: RunningServer,
  boardId: string,
  token: string,
  key: string,
  body: HttpBodies["reserveAssetRequest"],
) {
  return request(server, "POST", `/api/v1/boards/${boardId}/assets`, {
    token,
    body,
    headers: { "idempotency-key": key },
  });
}

function put(server: RunningServer, path: string, token: string, bytes: Buffer) {
  return fetch(server.url + path, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}` },
    body: bytes,
  });
}

function read(server: RunningServer, path: string, token: string) {
  return fetch(server.url + path, { headers: { authorization: `Bearer ${token}` } });
}

it("R-09: a stored preview is readable by viewers and the original still follows native", async () => {
  await withBoard("none", async (server, boardId, editor, viewer) => {
    const asset = `/api/v1/boards/${boardId}/assets/pixel`;
    const content = `${asset}/content`;
    const previewContent = `${content}?variant=preview`;
    const body = { ...originalInfo, preview: previewInfo };
    const declared = await reserve(server, boardId, editor, "declare", body);
    expect(declared.status).toBe(201);
    expectSchema(server, "assetReservation", declared.body);
    expect(declared.body).toEqual({
      assetId: "pixel",
      status: "pending",
      contentPath: content,
      previewContentPath: previewContent,
    });
    expect((await put(server, content, editor, original)).status).toBe(204);
    expect((await server.storage.getAsset(boardId, "pixel"))?.state).toBe("pending");
    const during = await reserve(server, boardId, editor, "during", body);
    expect(during.body).toEqual(declared.body);
    expect((await read(server, `${asset}?variant=preview`, viewer)).status).toBe(403);
    expect((await put(server, previewContent, editor, preview)).status).toBe(204);
    expect((await put(server, previewContent, editor, preview)).status).toBe(204);
    expect((await server.storage.getAsset(boardId, "pixel"))?.state).toBe("ready");
    for (const path of [asset, `${asset}?variant=preview`]) {
      const fetched = await read(server, path, viewer);
      expect(fetched.status).toBe(200);
      expect(fetched.headers.get("content-type")).toBe("image/webp");
      expect(Buffer.from(await fetched.arrayBuffer())).toEqual(preview);
    }
    const restricted = await read(server, `${asset}?variant=original`, viewer);
    expect(restricted.status).toBe(403);
    expect(await restricted.json()).toMatchObject({ code: "PERMISSION_DENIED" });
    const outsider = await demoSession(server, "commenter");
    expect((await read(server, `${asset}?variant=preview`, outsider.token)).status).toBe(404);
    const later = await reserve(server, boardId, editor, "later", {
      ...body,
      preview: metadata(original, "image/png"),
    });
    expect(later.status).toBe(201);
    expect(later.body).toEqual({ assetId: "pixel", status: "ready", contentPath: content });
    expect((await put(server, previewContent, editor, original)).status).toBe(409);
  });
});

it("R-09: a preview uploaded first leaves only the original outstanding", async () => {
  await withBoard("none", async (server, boardId, editor) => {
    const content = `/api/v1/boards/${boardId}/assets/pixel/content`;
    const body = { ...originalInfo, preview: previewInfo };
    expect((await reserve(server, boardId, editor, "declare", body)).status).toBe(201);
    expect((await put(server, `${content}?variant=preview`, editor, preview)).status).toBe(204);
    expect((await reserve(server, boardId, editor, "declare", body)).body).toEqual({
      assetId: "pixel",
      contentPath: content,
      status: "pending",
    });
    expect((await put(server, content, editor, original)).status).toBe(204);
    expect((await reserve(server, boardId, editor, "declare", body)).body).toEqual({
      assetId: "pixel",
      contentPath: content,
      status: "ready",
    });
    const changed = await reserve(server, boardId, editor, "declare", {
      ...body,
      preview: metadata(original, "image/png"),
    });
    expect(changed.status).toBe(409);
    expect(changed.body).toMatchObject({ code: "ID_REUSE" });
  });
});

it("R-09: a legacy asset falls back only with native permission and accepts a later preview", async () => {
  await withBoard("editor", async (server, boardId, editor, viewer) => {
    const asset = `/api/v1/boards/${boardId}/assets/pixel`;
    const content = `${asset}/content`;
    expect((await reserve(server, boardId, editor, "legacy", originalInfo)).status).toBe(201);
    expect((await put(server, content, editor, original)).status).toBe(204);
    expect((await read(server, `${asset}?variant=preview`, viewer)).status).toBe(403);
    const fallback = await read(server, `${asset}?variant=preview`, editor);
    expect(fallback.status).toBe(200);
    expect(fallback.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await fallback.arrayBuffer())).toEqual(original);

    const upgrade = await reserve(server, boardId, editor, "add-preview", {
      ...originalInfo,
      preview: previewInfo,
    });
    expect(upgrade.status).toBe(201);
    expect(upgrade.body).toMatchObject({
      status: "pending",
      previewContentPath: `${content}?variant=preview`,
    });
    expect((await read(server, `${asset}?variant=original`, editor)).status).toBe(200);
    expect((await put(server, `${content}?variant=preview`, editor, preview)).status).toBe(204);
    expect((await read(server, `${asset}?variant=preview`, viewer)).status).toBe(200);
  });
});

it.each([
  ["digest", { ...previewInfo, sha256: "0".repeat(64) }],
  ["size", { ...previewInfo, bytes: previewInfo.bytes + 1 }],
  ["type", { ...previewInfo, mediaType: "image/png" }],
] as const)("R-09: a mismatched preview %s leaves the asset pending", async (_name, declared) => {
  await withBoard("none", async (server, boardId, editor) => {
    const content = `/api/v1/boards/${boardId}/assets/pixel/content`;
    expect(
      (await reserve(server, boardId, editor, "invalid", { ...originalInfo, preview: declared }))
        .status,
    ).toBe(201);
    expect((await put(server, content, editor, original)).status).toBe(204);
    const failed = await put(server, `${content}?variant=preview`, editor, preview);
    expect(failed.status).toBe(400);
    expect(await failed.json()).toMatchObject({ code: "VALIDATION" });
    expect((await server.storage.getAsset(boardId, "pixel"))?.state).toBe("pending");
  });
});

it("R-09: preview declarations obey the asset media allowlist and byte limit", async () => {
  await withBoard("none", async (server, boardId, editor) => {
    const badType = await reserve(server, boardId, editor, "bad-type", {
      ...originalInfo,
      preview: { ...previewInfo, mediaType: "image/gif" },
    });
    expect(badType.body).toMatchObject({ code: "VALIDATION" });
    const tooLarge = await reserve(server, boardId, editor, "large", {
      ...originalInfo,
      preview: { ...previewInfo, bytes: LIMITS.assetBytes + 1 },
    });
    expect(tooLarge.body).toMatchObject({ code: "TOO_LARGE" });
  });
});
