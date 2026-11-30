import { Buffer } from "node:buffer";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL, URL } from "node:url";
import { sha256Hex } from "@blanco/model";
import { writeNativeFile } from "@blanco/export";

const BLUE_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAEklEQVR42mNQ8pj2HxkzkC4AACc4H/Fz7SvrAAAAAElFTkSuQmCC";

export const FIXTURE_PATH = new URL(
  "../../apps/demo/e2e/fixtures/one-image.blanco",
  import.meta.url,
);

function node(id, type, order, pose, parentId, patch = {}) {
  return {
    id,
    type,
    v: patch.v ?? 1,
    parentId,
    order,
    pose,
    props: patch.props ?? {},
    texts: patch.texts ?? {},
    assetIds: patch.assetIds ?? [],
  };
}

export function buildFixture() {
  const imageBytes = Uint8Array.from(Buffer.from(BLUE_PNG, "base64"));
  const digest = sha256Hex(imageBytes);
  const assetId = `asset-${digest}`;
  const scene = {
    format: "blanco",
    version: 1,
    id: "one-image-fixture",
    title: "One image fixture",
    plugins: [{ id: "vendor.mystery", version: "7.0.0" }],
    assets: [
      {
        id: assetId,
        sha256: digest,
        name: "blue-swatch.png",
        mediaType: "image/png",
        size: imageBytes.length,
        width: 4,
        height: 4,
      },
    ],
    nodes: [
      node("group", "core.group", "a1", { x: 30, y: 30, w: 420, h: 220, r: 0 }, null),
      node("image", "core.image", "a2", { x: 40, y: 30, w: 120, h: 120, r: 0 }, "group", {
        props: { assetId },
        texts: { alt: "Blue swatch" },
        assetIds: [assetId],
      }),
      node("note", "core.sticky", "a3", { x: 210, y: 40, w: 180, h: 120, r: 0 }, "group", {
        props: { color: "yellow" },
        texts: { body: "Fixture note" },
      }),
      {
        ...node("mystery", "vendor.mystery", "b1", { x: 500, y: 50, w: 160, h: 100, r: 0 }, null, {
          props: {
            widget: { label: "preserve", weight: 7, flags: [true, null, "x"] },
          },
          texts: { title: "Opaque fixture node" },
          v: 3,
        }),
        fixtureNodeExtra: { keep: ["bytes", { exact: true }] },
      },
    ],
    edges: [
      {
        id: "link",
        type: "core.connector",
        v: 1,
        order: "b2",
        a: {
          kind: "bound",
          target: "image",
          portId: "e",
          fallback: { x: 190, y: 120 },
        },
        b: {
          kind: "bound",
          target: "note",
          portId: "w",
          fallback: { x: 330, y: 130 },
        },
        props: { route: "straight" },
        texts: { label: "attachment link" },
      },
    ],
    fixtureExtra: { note: "preserve the whole fixture", values: [1, "two", { three: true }] },
  };
  const file = writeNativeFile(scene, new Map([[digest, imageBytes]]));
  if (!file.ok) throw new Error(file.problem.message);
  return { scene, assets: new Map([[digest, imageBytes]]), bytes: file.value };
}

async function main() {
  const fixture = buildFixture();
  const path = fileURLToPath(FIXTURE_PATH);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, fixture.bytes);
  process.stdout.write(`${path} ${String(fixture.bytes.length)} bytes\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
