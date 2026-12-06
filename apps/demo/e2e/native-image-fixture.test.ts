import { readFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { canonicalJson, type Scene } from "@blanco/model";
import { readNativeFile } from "@blanco/export";
import { expect, test, type Download, type Page } from "@playwright/test";
import type {} from "../src/index";

const fixture = new URL("./fixtures/one-image.blanco", import.meta.url);

async function fixtureBytes(): Promise<Uint8Array> {
  return new Uint8Array(await readFile(fixture));
}

async function readDownload(download: Download): Promise<Uint8Array> {
  const stream = await download.createReadStream();
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) {
    if (!(chunk instanceof Uint8Array)) throw new Error("Expected raw download bytes");
    chunks.push(chunk);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

async function importArchive(page: Page, bytes: Uint8Array, title: string): Promise<void> {
  await page.goto("/");
  await page.getByLabel("Import file").setInputFiles({
    name: "one-image.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(bytes),
  });
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

async function snapshot(page: Page): Promise<Scene> {
  const scene = await page.evaluate(() => window.__blancoTest?.snapshot());
  if (!scene) throw new Error("Missing demo scene");
  return scene;
}

async function exportEditable(page: Page): Promise<Uint8Array> {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "Editable file (.blanco)", exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  return await readDownload(download);
}

function worldCentre(scene: Scene, id: string): { x: number; y: number } {
  const node = scene.nodes.find((item) => item.id === id);
  if (!node) throw new Error(`Missing node ${id}`);
  let x = node.pose.x + node.pose.w / 2;
  let y = node.pose.y + node.pose.h / 2;
  let parentId = node.parentId;
  while (parentId) {
    const parent = scene.nodes.find((item) => item.id === parentId);
    if (!parent) throw new Error(`Missing parent ${parentId}`);
    x += parent.pose.x;
    y += parent.pose.y;
    parentId = parent.parentId;
  }
  return { x, y };
}

async function pixelAt(page: Page, point: { x: number; y: number }): Promise<number[]> {
  const canvas = page.locator("canvas").first();
  const box = await canvas.boundingBox();
  const camera = await page.evaluate(() => window.__blancoTest?.camera());
  if (!box || !camera) throw new Error("Missing canvas or camera");
  const image = PNG.sync.read(await canvas.screenshot());
  const x = Math.round(((point.x * camera.zoom + camera.offsetX) * image.width) / box.width);
  const y = Math.round(((point.y * camera.zoom + camera.offsetY) * image.height) / box.height);
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return [];
  const offset = (y * image.width + x) * 4;
  return [...image.data.subarray(offset, offset + 4)];
}

test("A-01, D-02, T-01: the native image fixture survives import, export and a second profile", async ({
  page,
  browser,
}) => {
  const bytes = await fixtureBytes();
  const source = readNativeFile(bytes);
  if (!source.ok) throw new Error(source.problem.message);
  const expected = source.value.scene;
  const asset = expected.assets[0];
  if (!asset) throw new Error("Missing fixture asset");
  const assetBytes = source.value.assets.get(asset.sha256);
  if (!assetBytes) throw new Error("Missing fixture asset bytes");

  await importArchive(page, bytes, expected.title);
  const imported = await snapshot(page);
  expect(canonicalJson({ ...imported, id: expected.id })).toBe(canonicalJson(expected));

  const image = imported.nodes.find(({ id }) => id === "image");
  const group = imported.nodes.find(({ id }) => id === "group");
  const note = imported.nodes.find(({ id }) => id === "note");
  const mystery = imported.nodes.find(({ id }) => id === "mystery");
  expect(group).toMatchObject({ type: "core.group", order: "a1" });
  expect(image).toMatchObject({
    type: "core.image",
    parentId: "group",
    order: "a2",
    assetIds: [asset.id],
    props: { assetId: asset.id },
    texts: { alt: "Blue swatch" },
  });
  expect(note).toMatchObject({
    type: "core.sticky",
    parentId: "group",
    order: "a3",
    texts: { body: "Fixture note" },
  });
  expect(mystery).toMatchObject({
    type: "vendor.mystery",
    order: "b1",
    v: 3,
    texts: { title: "Opaque fixture node" },
    fixtureNodeExtra: { keep: ["bytes", { exact: true }] },
    props: { widget: { label: "preserve", weight: 7, flags: [true, null, "x"] } },
  });
  expect(imported.edges).toEqual(expected.edges);
  expect((imported as Scene & { fixtureExtra?: unknown }).fixtureExtra).toEqual(
    (expected as Scene & { fixtureExtra?: unknown }).fixtureExtra,
  );

  await expect
    .poll(async () => pixelAt(page, worldCentre(imported, "image")))
    .toEqual([34, 72, 150, 255]);

  const firstExport = await exportEditable(page);
  const first = readNativeFile(firstExport);
  if (!first.ok) throw new Error(first.problem.message);
  expect(canonicalJson(first.value.scene)).toBe(canonicalJson(imported));
  expect(Buffer.from(first.value.assets.get(asset.sha256) ?? [])).toEqual(Buffer.from(assetBytes));

  const profile = await browser.newContext();
  const secondPage = await profile.newPage();
  try {
    await importArchive(secondPage, firstExport, expected.title);
    const second = await snapshot(secondPage);
    expect(canonicalJson({ ...second, id: imported.id })).toBe(canonicalJson(imported));
    expect(second.nodes.find(({ id }) => id === "mystery")).toEqual(mystery);
    await expect
      .poll(async () => pixelAt(secondPage, worldCentre(second, "image")))
      .toEqual([34, 72, 150, 255]);

    const secondExport = await exportEditable(secondPage);
    const again = readNativeFile(secondExport);
    if (!again.ok) throw new Error(again.problem.message);
    expect(canonicalJson(again.value.scene)).toBe(canonicalJson(second));
    expect(Buffer.from(again.value.assets.get(asset.sha256) ?? [])).toEqual(
      Buffer.from(assetBytes),
    );
  } finally {
    await profile.close();
  }
});
