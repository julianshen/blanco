import { Inflate, strToU8, unzipSync, Zip, ZipDeflate, zipSync } from "fflate";
import { expect, it, vi } from "vitest";
import { canonicalJson, sha256Hex } from "@blanco/model";
import type { Result, Scene } from "@blanco/model";
import { readNativeFile, writeNativeFile } from "./native";

const empty: Scene = {
  format: "blanco",
  version: 1,
  id: "board",
  title: "白板",
  nodes: [],
  edges: [],
  assets: [],
};
function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}
function problem<T>(result: Result<T>, code: string): void {
  expect(result).toMatchObject({ ok: false, problem: { code } });
  expect(result).not.toHaveProperty("value");
}
function png(): Uint8Array {
  // Complete 1×1 PNG.
  return Uint8Array.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082".match(
      /../g,
    ) ?? [],
    (s) => Number.parseInt(s, 16),
  );
}
function fixture() {
  const data = png(),
    sha = sha256Hex(data);
  const asset = {
    id: "asset",
    sha256: sha,
    name: "image.png",
    mediaType: "image/png" as const,
    size: data.length,
    width: 1,
    height: 1,
  };
  const node = {
    id: "object",
    type: "vendor.unknown",
    v: 12,
    parentId: null,
    order: "h",
    pose: { x: 2, y: 3, w: 4, h: 5, r: 0, futurePivot: "center" },
    props: { parts: { stable: { value: [1, { future: "資料" }] } } },
    texts: { "stable/title": "Label" },
    assetIds: ["asset"],
  };
  const scene = {
    ...empty,
    nodes: [node],
    edges: [
      {
        id: "edge",
        type: "vendor.edge",
        v: 1,
        order: "m",
        a: { kind: "bound" as const, target: "object", portId: "stable", fallback: { x: 0, y: 0 } },
        b: { kind: "point" as const, x: 2, y: 3 },
        props: {},
        texts: {},
      },
    ],
    assets: [asset, { ...asset, id: "alias" }],
    plugins: [{ id: "vendor", version: "12" }],
    futureRoot: { flag: true },
  };
  return { scene, data, sha };
}
it("A-01: native round-trip preserves unknown fields, part IDs, relationships and deduplicated asset bytes", () => {
  const { scene, data, sha } = fixture();
  const bytes = value(writeNativeFile(scene, new Map([[sha, data]])));
  expect(Object.keys(unzipSync(bytes))).toEqual(["scene.json", `assets/${sha}`]);
  const restored = value(readNativeFile(bytes));
  expect(restored.scene).toEqual(scene);
  expect(canonicalJson(restored.scene)).toBe(canonicalJson(scene));
  expect(restored.assets.get(sha)).toEqual(data);
});

it("arch p6: deterministic archive with fixed times and no empty assets directory", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2024-01-01"));
    const first = value(writeNativeFile(empty, new Map()));
    vi.setSystemTime(new Date("2030-02-03"));
    expect(value(writeNativeFile(empty, new Map()))).toEqual(first);
    expect(Object.keys(unzipSync(first))).toEqual(["scene.json"]);
  } finally {
    vi.useRealTimers();
  }
});

const archive = (scene: unknown, entries: Record<string, Uint8Array> = {}) =>
  zipSync({ "scene.json": strToU8(JSON.stringify(scene)), ...entries });
it.each(["/x", "../scene.json", "assets\\x", "assets/", "unrelated", "assets/" + "A".repeat(64)])(
  "arch p6: invalid entry %s rejects",
  (name) => {
    problem(readNativeFile(archive(empty, { [name]: new Uint8Array() })), "VALIDATION");
  },
);
it("arch p6: rejects duplicate entry names even with valid ZIP headers", () => {
  const bytes = archive(empty, { "other.json": Uint8Array.of(1) });
  for (let i = 0; i < bytes.length - 10; i++)
    if (String.fromCharCode(...bytes.subarray(i, i + 10)) === "other.json")
      bytes.set(strToU8("scene.json"), i);
  problem(readNativeFile(bytes), "VALIDATION");
});
it("arch p6: limits reject entries, total bytes and single assets", () => {
  const { scene, data, sha } = fixture();
  const bytes = archive(scene, { [`assets/${sha}`]: data });
  problem(readNativeFile(bytes, { archiveEntries: 1 }), "TOO_LARGE");
  problem(readNativeFile(bytes, { archiveBytes: 25 }), "TOO_LARGE");
  problem(readNativeFile(bytes, { assetBytes: data.length - 1 }), "TOO_LARGE");
  expect(readNativeFile(bytes, { assetBytes: data.length, archiveEntries: 2 }).ok).toBe(true);
});
it("arch p6: high-ratio ZIP stops at the actual output limit, even with a forged small size", () => {
  const bomb = archive({ ...empty, title: "x".repeat(2_000_000) });
  const view = new DataView(bomb.buffer, bomb.byteOffset, bomb.byteLength);
  view.setUint32(22, 32, true);
  const central = view.getUint32(bomb.length - 6, true);
  view.setUint32(central + 24, 32, true);
  const push = vi.spyOn(Inflate.prototype, "push");
  try {
    problem(readNativeFile(bomb, { archiveBytes: 4096 }), "TOO_LARGE");
    expect(push.mock.calls.length).toBeGreaterThan(0);
    expect(push.mock.calls.reduce((bytes, [chunk]) => bytes + chunk.length, 0)).toBeLessThan(
      view.getUint32(18, true),
    );
  } finally {
    push.mockRestore();
  }
});
it("arch p6: missing, tampered, mis-sized and wrong-media assets reject", () => {
  const { scene, data, sha } = fixture();
  const entry = `assets/${sha}`;
  problem(readNativeFile(archive(scene)), "VALIDATION");
  problem(
    readNativeFile(archive(scene, { [entry]: Uint8Array.from(data, (x) => x ^ 1) })),
    "VALIDATION",
  );
  problem(
    readNativeFile(
      archive(
        { ...scene, assets: scene.assets.map((a) => ({ ...a, size: a.size + 1 })) },
        { [entry]: data },
      ),
    ),
    "VALIDATION",
  );
  problem(
    readNativeFile(
      archive(
        { ...scene, assets: scene.assets.map((a) => ({ ...a, mediaType: "image/webp" })) },
        { [entry]: data },
      ),
    ),
    "VALIDATION",
  );
  problem(writeNativeFile(scene, new Map()), "VALIDATION");
});
it("arch p5: unknown version and malformed scenes return distinct codes", () => {
  problem(readNativeFile(archive({ ...empty, version: 2 })), "INCOMPATIBLE_VERSION");
  problem(readNativeFile(archive({ ...empty, format: "other" })), "VALIDATION");
  problem(readNativeFile(archive({ ...empty, nodes: [null] })), "VALIDATION");
  const { scene, data, sha } = fixture();
  problem(
    readNativeFile(
      archive({ ...scene, nodes: [...scene.nodes, ...scene.nodes] }, { [`assets/${sha}`]: data }),
    ),
    "VALIDATION",
  );
});
it("arch p6: corrupted CRC, central filename disagreement and malformed UTF-8 reject", () => {
  const crc = archive(empty);
  const view = new DataView(crc.buffer, crc.byteOffset, crc.byteLength);
  const central = view.getUint32(crc.length - 6, true);
  view.setUint32(14, 0, true);
  view.setUint32(central + 16, 0, true);
  problem(readNativeFile(crc), "VALIDATION");
  const mismatch = archive(empty);
  mismatch[30] = 120;
  problem(readNativeFile(mismatch), "VALIDATION");
  problem(readNativeFile(zipSync({ "scene.json": Uint8Array.of(0xc0, 0xaf) })), "VALIDATION");
});

it("arch p6: reads ZIP entries using a streamed data descriptor", () => {
  const chunks: Uint8Array[] = [];
  const zip = new Zip((error, bytes) => {
    if (error) throw error;
    chunks.push(bytes);
  });
  const entry = new ZipDeflate("scene.json");
  zip.add(entry);
  entry.push(strToU8(JSON.stringify(empty)), true);
  zip.end();
  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  expect(value(readNativeFile(bytes)).scene).toEqual(empty);
});

it("X-04, hard rule 11: native round-trip retains the marker and unknown freehand properties", () => {
  const marker = {
    id: "marker",
    type: "core.freehand",
    v: 1,
    parentId: null,
    order: "a0",
    pose: { x: 0, y: 0, w: 40, h: 20, r: 0 },
    assetIds: [],
    texts: {},
    props: {
      points: [0, 0, 40, 20],
      width: 16,
      stroke: "marker.blue",
      highlighter: true,
      futureBrush: { pressure: [0.4, 0.8] },
    },
  };
  const archive = value(writeNativeFile({ ...empty, nodes: [marker] }, new Map()));
  expect(value(readNativeFile(archive)).scene.nodes).toEqual([marker]);
});
