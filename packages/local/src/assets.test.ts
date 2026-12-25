import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { LIMITS, type Scene } from "@blanco/model";
import { coreRules, coreShapes, createRuleSet } from "@blanco/rules";
import { createLocalAssets } from "./assets";
import { createLocalAdapter } from "./adapter";
import { createIndexedDbBackend } from "./idb-backend";
import { createMemoryBackend } from "./memory-backend";

const greenPng =
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFUlEQVR42mMUP6rJgA0wMeAApEsAAGXMAQ0bvhEpAAAAAElFTkSuQmCC";
const bluePng =
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFUlEQVR42mNUdr7HgA0wMeAApEsAAH1BAUw/PWypAAAAAElFTkSuQmCC";
const jpeg =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCACaev/9k=";
const webp =
  "UklGRjoAAABXRUJQVlA4IC4AAADwAQCdASoIAAQAAUAmJaACdLoB+AAEyAAA/hMf+fmd24v6rf/bs/sgHsgH7SwA";

function image(encoded: string, type: string): Blob {
  return new Blob([Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))], {
    type,
  });
}

function makePng(blue = false): Blob {
  return image(blue ? bluePng : greenPng, "image/png");
}

// Node provides Blob and IndexedDB is faked. Chromium exercises the real decoder in the demo.
beforeEach(() => {
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(() => Promise.resolve({ close: vi.fn() })),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function makeRules() {
  const res = createRuleSet({ shapes: coreShapes, rules: [coreRules] });
  if (!res.ok) throw new Error(res.problem.message);
  return res.value;
}

describe("TASK-30 local assets", () => {
  it("R7-B: dismissing an unattached local image releases it and allows a fresh pick", async () => {
    const assets = createLocalAssets({
      boardId: "dismiss",
      isClosed: () => false,
      getSceneAssets: () => [],
      initialRecords: [],
    });
    const file = makePng();
    const first = await assets.port.stage(file, "photo.png");
    if (!first.ok) throw new Error(first.problem.message);
    expect(assets.pending()).toBe(true);
    assets.port.discardStaged!(first.value.assetId);
    expect(assets.pending()).toBe(false);
    expect(assets.port.status(first.value.assetId)).toBe("unavailable");
    const again = await assets.port.stage(file, "photo.png");
    if (!again.ok) throw new Error(again.problem.message);
    expect(assets.port.status(again.value.assetId)).toBe("ready");
  });

  it("D-02: stages PNG/JPEG/WebP, parses dimensions, deduplicates identical bytes, and rejects unsupported types or >25 MiB", async () => {
    const backend = createMemoryBackend();
    const adapter = createLocalAdapter({
      backend,
      rules: makeRules(),
      clock: { now: () => 50000, every: () => () => undefined },
      actorId: "u1",
      tabId: "t1",
    });
    const opened = await adapter.open({ boardId: "b1" });
    if (!opened.ok) throw new Error(opened.problem.message);
    const session = opened.value;
    expect(session.capabilities).toContain("assets");

    const png1 = makePng();
    const staged1 = await session.assets.stage(png1, "photo.png");
    expect(staged1.ok).toBe(true);
    if (!staged1.ok) return;
    expect(session.assets.status(staged1.value.assetId)).toBe("ready");

    const attempt = new AbortController();
    const result = await session.prepareReload!(attempt.signal);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem.message).toContain("Image insertion");
    attempt.abort();

    // Identical bytes deduplicate to the same assetId
    const stagedDup = await session.assets.stage(makePng(), "copy.png");
    expect(stagedDup.ok).toBe(true);
    if (stagedDup.ok) {
      expect(stagedDup.value.assetId).toBe(staged1.value.assetId);
    }

    // Different bytes get a different assetId
    const staged2 = await session.assets.stage(makePng(true), "other.png");
    expect(staged2.ok).toBe(true);
    if (staged2.ok) {
      expect(staged2.value.assetId).not.toBe(staged1.value.assetId);
    }

    // Read returns original bytes
    const read = await session.assets.read(staged1.value.assetId, "original");
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(new Uint8Array(await read.value.arrayBuffer())).toEqual(
        new Uint8Array(await png1.arrayBuffer()),
      );
    }

    // Unsupported media type rejected
    const badType = await session.assets.stage(new Blob(["gif"], { type: "image/gif" }), "a.gif");
    expect(badType.ok).toBe(false);

    // >25 MiB rejected
    const huge = new Blob([new Uint8Array(LIMITS.assetBytes + 1)], { type: "image/png" });
    const tooLarge = await session.assets.stage(huge, "huge.png");
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) expect(tooLarge.problem.code).toBe("TOO_LARGE");

    session.assets.discardStaged!(staged1.value.assetId);
    session.assets.discardStaged!(staged1.value.assetId);
    if (!staged2.ok) throw new Error(staged2.problem.message);
    session.assets.discardStaged!(staged2.value.assetId);
    expect(session.assets.status(staged2.value.assetId)).toBe("unavailable");
    const dismissed = new AbortController();
    expect(await session.prepareReload!(dismissed.signal)).toMatchObject({ ok: true });
    dismissed.abort();
    await session.close();
  });

  it("D-02: atomic insert persists across IndexedDB reopen and failing attachAsset leaves no node", async () => {
    const factory = new IDBFactory();
    const backend = createIndexedDbBackend({ factory });
    const rules = makeRules();
    const clock = { now: () => 100, every: () => () => undefined };

    const adapter1 = createLocalAdapter({ backend, rules, clock, actorId: "u1", tabId: "t1" });
    const s1 = await adapter1.open({ boardId: "b-idb" });
    if (!s1.ok) throw new Error(s1.problem.message);

    const png = makePng();
    const staged = await s1.value.assets.stage(png, "img.png");
    if (!staged.ok) throw new Error(staged.problem.message);
    const assetId = staged.value.assetId;

    const receipt = s1.value.submit([
      { op: "asset.attach", assetId },
      {
        op: "node.add",
        node: {
          id: "img-1",
          type: "core.image",
          v: 1,
          parentId: null,
          order: "h",
          pose: { x: 10, y: 20, w: 320, h: 240, r: 0 },
          props: { assetId },
          texts: { alt: "diagram" },
          assetIds: [],
        },
      },
      { op: "node.assets", id: "img-1", assetIds: [assetId] },
    ]);
    if (!receipt.ok) throw new Error(receipt.problem.message);
    // The scene owns these bytes even before IndexedDB settles the insert.
    expect(s1.value.snapshot().scene.assets.map((asset) => asset.id)).toContain(assetId);
    s1.value.assets.discardStaged!(assetId);
    const duringWrite = await s1.value.assets.read(assetId, "original");
    if (!duringWrite.ok) throw new Error(duringWrite.problem.message);
    expect(await duringWrite.value.arrayBuffer()).toEqual(await png.arrayBuffer());
    const settled = await receipt.value.settled;
    expect(settled.ok).toBe(true);
    await s1.value.close();

    // Reopen and verify asset metadata, blob, and node survive
    const adapter2 = createLocalAdapter({ backend, rules, clock, actorId: "u1", tabId: "t2" });
    const s2 = await adapter2.open({ boardId: "b-idb" });
    if (!s2.ok) throw new Error(s2.problem.message);
    const scene: Scene = s2.value.snapshot().scene;
    expect(scene.assets).toHaveLength(1);
    expect(scene.assets[0]?.width).toBe(8);
    expect(scene.assets[0]?.height).toBe(4);
    expect(s2.value.assets.status(assetId)).toBe("ready");
    const read = await s2.value.assets.read(assetId, "original");
    expect(read.ok).toBe(true);
    await s2.value.close();

    // Failing attachAsset write leaves no node
    const failBackend = createMemoryBackend({
      fail: (group) => (group === "attachAsset" ? "QUOTA" : null),
    });
    const adapterFail = createLocalAdapter({
      backend: failBackend,
      rules,
      clock,
      actorId: "u1",
      tabId: "t3",
    });
    const sFail = await adapterFail.open({ boardId: "b-fail" });
    if (!sFail.ok) throw new Error(sFail.problem.message);
    const stagedFail = await sFail.value.assets.stage(png, "fail.png");
    if (!stagedFail.ok) throw new Error(stagedFail.problem.message);
    const failRec = sFail.value.submit([
      { op: "asset.attach", assetId: stagedFail.value.assetId },
      {
        op: "node.add",
        node: {
          id: "img-fail",
          type: "core.image",
          v: 1,
          parentId: null,
          order: "h",
          pose: { x: 0, y: 0, w: 100, h: 100, r: 0 },
          props: { assetId: stagedFail.value.assetId },
          texts: { alt: "" },
          assetIds: [],
        },
      },
      { op: "node.assets", id: "img-fail", assetIds: [stagedFail.value.assetId] },
    ]);
    if (!failRec.ok) throw new Error(failRec.problem.message);
    const failSettled = await failRec.value.settled;
    expect(failSettled.ok).toBe(false);
    expect(sFail.value.snapshot().scene.nodes).toEqual([]);
    expect(sFail.value.snapshot().scene.assets).toEqual([]);
    await sFail.value.close();
  });

  it("RV30-01: validates real PNG/JPEG/WebP bytes and rejects empty, non-image, or MIME-mismatched blobs", async () => {
    const backend = createMemoryBackend();
    const adapter = createLocalAdapter({
      backend,
      rules: makeRules(),
      clock: { now: () => 50000, every: () => () => undefined },
      actorId: "u1",
      tabId: "t1",
    });
    const opened = await adapter.open({ boardId: "b-rv01" });
    if (!opened.ok) throw new Error(opened.problem.message);
    const session = opened.value;

    for (const [bytes, type, name] of [
      [jpeg, "image/jpeg", "a.jpg"],
      [webp, "image/webp", "a.webp"],
    ] as const) {
      expect(await session.assets.stage(image(bytes, type), name)).toMatchObject({ ok: true });
    }

    // Invalid / mismatched inputs must fail with VALIDATION
    for (const [blob, name] of [
      [new Blob([], { type: "image/png" }), "empty.png"],
      [new Blob(["plain text"], { type: "image/png" }), "text.png"],
      [makePng(), "png-as-jpeg.jpg"],
    ] as const) {
      const bad = await session.assets.stage(
        blob instanceof Blob && name === "png-as-jpeg.jpg"
          ? new Blob([await blob.arrayBuffer()], { type: "image/jpeg" })
          : blob,
        name,
      );
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.problem.code).toBe("VALIDATION");
    }
    await session.close();
  });

  it("RV30-02: never collides with an existing asset ID carrying a different digest", async () => {
    const pngA = makePng();
    const pngB = makePng(true);
    const digestA = [
      ...new Uint8Array(await crypto.subtle.digest("SHA-256", await pngA.arrayBuffer())),
    ]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const digestB = [
      ...new Uint8Array(await crypto.subtle.digest("SHA-256", await pngB.arrayBuffer())),
    ]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const collidingId = `asset-${digestB}`;

    const sceneAssetA = {
      id: collidingId,
      sha256: digestA,
      name: "a.png",
      mediaType: "image/png" as const,
      size: pngA.size,
      width: 8,
      height: 4,
    };
    const assets = createLocalAssets({
      boardId: "b-rv02",
      isClosed: () => false,
      getSceneAssets: () => [sceneAssetA],
      initialRecords: [
        {
          boardId: "b-rv02",
          assetId: collidingId,
          sha256: digestA,
          blob: pngA,
          upload: "ready",
        },
      ],
    });

    const stagedB = await assets.port.stage(pngB, "b.png");
    expect(stagedB.ok).toBe(true);
    if (!stagedB.ok) return;
    expect(stagedB.value.assetId).not.toBe(collidingId);

    const readA = await assets.port.read(collidingId, "original");
    const readB = await assets.port.read(stagedB.value.assetId, "original");
    expect(readA.ok && readB.ok).toBe(true);
    if (readA.ok && readB.ok) {
      expect(new Uint8Array(await readA.value.arrayBuffer())).toEqual(
        new Uint8Array(await pngA.arrayBuffer()),
      );
      expect(new Uint8Array(await readB.value.arrayBuffer())).toEqual(
        new Uint8Array(await pngB.arrayBuffer()),
      );
    }
  });

  it("RV30-04: maps file read rejections to Result problems instead of throwing", async () => {
    const backend = createMemoryBackend();
    const adapter = createLocalAdapter({
      backend,
      rules: makeRules(),
      clock: { now: () => 50000, every: () => () => undefined },
      actorId: "u1",
      tabId: "t1",
    });
    const opened = await adapter.open({ boardId: "b-rv04" });
    if (!opened.ok) throw new Error(opened.problem.message);

    const broken = new Blob([new Uint8Array(25)], { type: "image/png" });
    broken.arrayBuffer = () => Promise.reject(new Error("Disk read failed"));
    const res = await opened.value.assets.stage(broken, "broken.png");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.problem.code).toBe("UNAVAILABLE");
    await opened.value.close();
  });
});

it("R7-C: dismissing one photo keeps identical bytes staged by another insertion", async () => {
  const assets = createLocalAssets({
    boardId: "shared-bytes",
    isClosed: () => false,
    getSceneAssets: () => [],
  });
  const file = makePng();
  const photo = await assets.port.stage(file, "rack.png");
  const insertion = await assets.port.stage(file, "canvas.png");
  if (!photo.ok || !insertion.ok) throw new Error("Expected two successful stages");
  expect(photo.value.assetId).toBe(insertion.value.assetId);
  assets.port.discardStaged!(photo.value.assetId);
  expect(assets.pending()).toBe(true);
  expect((await assets.port.read(insertion.value.assetId, "original")).ok).toBe(true);
  assets.port.discardStaged!(insertion.value.assetId);
  expect(assets.pending()).toBe(false);
});
