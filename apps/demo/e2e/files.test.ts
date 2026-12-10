import { test, expect, type Page, type Download } from "@playwright/test";
import { canonicalJson, sha256Hex, type JsonValue } from "@blanco/model";
import { readNativeFile, writeNativeFile } from "@blanco/export";
import type {} from "../src/index";

async function createStickies(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "Sticky note" }).click();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  }
}
async function downloadAs(page: Page, name: string, transparent = false): Promise<Download> {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name, exact: true }).click();
  if (transparent) await page.getByRole("switch", { name: "Transparent background" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  return download;
}

async function readDownload(download: Download): Promise<Buffer> {
  const stream = await download.createReadStream();
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) {
    if (!(chunk instanceof Uint8Array)) throw new Error("Expected raw PNG bytes");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

test("D-02: PNG is 2× the document bounds and paints the two sticky notes with no selection overlay", async ({
  page,
}) => {
  await createStickies(page);
  const selected = await page.evaluate(() => {
    const scene = window.__blancoTest!.snapshot();
    const id = scene.nodes[0]!.id;
    window.__blancoTest!.execute("core.select.set", { ids: [id] }, "host");
    return id;
  });
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.selection()))
    .toEqual([selected]);
  // The dock inserts land at the view centre and step aside (G-17), so the document bounds
  // and the painted pixels are derived from the scene instead of fixed positions.
  const doc = await page.evaluate(() => {
    const poses = window.__blancoTest!.snapshot().nodes.map((node) => node.pose);
    const minX = Math.min(...poses.map((pose) => pose.x)) - 16;
    const minY = Math.min(...poses.map((pose) => pose.y)) - 16;
    const maxX = Math.max(...poses.map((pose) => pose.x + pose.w)) + 16;
    const maxY = Math.max(...poses.map((pose) => pose.y + pose.h)) + 16;
    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      centres: poses.map((pose) => ({
        x: pose.x + pose.w / 2,
        y: pose.y + pose.h / 2,
      })),
      corners:
        poses[0]!.w > 0
          ? [
              { x: poses[0]!.x, y: poses[0]!.y },
              { x: poses[0]!.x + poses[0]!.w, y: poses[0]!.y },
              { x: poses[0]!.x + poses[0]!.w, y: poses[0]!.y + poses[0]!.h },
              { x: poses[0]!.x, y: poses[0]!.y + poses[0]!.h },
            ]
          : [],
    };
  });

  const download = await downloadAs(page, "PNG", true);
  const data = (await readDownload(download)).toString("base64");
  const image = await page.evaluate(
    async ([base64, doc]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${base64}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Cannot inspect exported PNG");
      ctx.drawImage(img, 0, 0);
      const at = (world: { x: number; y: number }): [number, number] => [
        Math.round((world.x - doc.x) * 2),
        Math.round((world.y - doc.y) * 2),
      ];
      const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
      const handleBlue = (rgba: readonly number[]): boolean =>
        (rgba[3] ?? 0) > 0 &&
        (rgba[2] ?? 0) > 170 &&
        (rgba[0] ?? 255) < 140 &&
        (rgba[1] ?? 255) < 170;
      const samples = [at({ x: doc.x + 10, y: doc.y + 10 }), ...doc.corners.map(at)].map(([x, y]) =>
        pixel(x, y),
      );
      return {
        width: canvas.width,
        height: canvas.height,
        first: pixel(...at(doc.centres[0]!)),
        second: pixel(...at(doc.centres[1]!)),
        margin: pixel(0, 0),
        hasHandleBlue: samples.some((rgba) => handleBlue(rgba)),
      };
    },
    [data, doc] as const,
  );
  expect(image).toEqual({
    width: doc.width * 2,
    height: doc.height * 2,
    first: [255, 240, 179, 255],
    second: [255, 240, 179, 255],
    margin: [0, 0, 0, 0],
    hasHandleBlue: false,
  });
});

test("D-02, A-01: native import opens a new board, survives reload, and keeps the original", async ({
  page,
}) => {
  await createStickies(page);
  const originalUrl = page.url();
  const original = await page.evaluate(() => window.__blancoTest!.snapshot());
  const download = await downloadAs(page, "Editable file (.blanco)");
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Import .blanco", exact: true }).click();
  await page.getByLabel("Import .blanco").setInputFiles(await download.path());
  await expect(page).toHaveURL(/#board\//);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().id))
    .not.toBe(original.id);
  const imported = await page.evaluate(() => window.__blancoTest!.snapshot());
  expect(imported.id).not.toBe(original.id);
  expect(imported.title).toBe(original.title + " (copy)");
  expect(canonicalJson({ ...imported, id: original.id, title: original.title })).toBe(
    canonicalJson(original),
  );
  await page.reload();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  expect(canonicalJson(await page.evaluate(() => window.__blancoTest!.snapshot()))).toBe(
    canonicalJson(imported),
  );
  await page.goto(originalUrl);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().id))
    .toBe(original.id);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  expect(canonicalJson(await page.evaluate(() => window.__blancoTest!.snapshot()))).toBe(
    canonicalJson(original),
  );
});

test("D-02: corrupt import reports the native problem and leaves the open board untouched", async ({
  page,
}) => {
  await createStickies(page);
  const originalUrl = page.url();
  const original = await page.evaluate(() => window.__blancoTest!.snapshot());
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Import .blanco", exact: true }).click();
  await page.getByLabel("Import .blanco").setInputFiles({
    name: "corrupt.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from("not a ZIP"),
  });
  await expect(page.getByRole("alert")).toHaveText(/zip/i);
  expect(canonicalJson(await page.evaluate(() => window.__blancoTest!.snapshot()))).toBe(
    canonicalJson(original),
  );
  expect(page.url()).toBe(originalUrl);
});

test("A-01, P-05: imported image bytes and unknown plugin data survive edits and raster export", async ({
  page,
}) => {
  await page.goto("/");
  const source = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Cannot create a source image");
    ctx.fillStyle = "rgb(34, 72, 150)";
    ctx.fillRect(0, 0, 2, 2);
    return canvas.toDataURL();
  });
  const bytes = Buffer.from(source.slice(source.indexOf(",") + 1), "base64");
  const digest = sha256Hex(bytes);
  const scene = {
    format: "blanco",
    version: 1,
    id: "fixture",
    title: "Image example",
    portableExtra: { note: "keep me" },
    plugins: [{ id: "outside", version: "1.0.0" }],
    assets: [
      {
        id: "swatch",
        sha256: digest,
        name: "swatch.png",
        mediaType: "image/png",
        size: bytes.length,
        width: 2,
        height: 2,
      },
    ],
    nodes: [
      {
        id: "photo",
        type: "core.image",
        v: 1,
        parentId: null,
        order: "a1",
        pose: { x: 100, y: 100, w: 60, h: 60, r: 0 },
        props: { assetId: "swatch" },
        assetIds: ["swatch"],
        texts: { alt: "" },
      },
      {
        id: "plugin-node",
        type: "outside.widget",
        v: 3,
        parentId: null,
        order: "a2",
        pose: { x: 200, y: 100, w: 80, h: 60, r: 0 },
        props: { unknown: { label: "preserve", weight: 7 } },
        assetIds: [],
        texts: {},
        boardId: "portable-node-extra",
      },
    ],
    edges: [
      {
        id: "connector",
        v: 1,
        type: "core.connector",
        order: "a3",
        a: { kind: "point", x: 155, y: 180 },
        b: { kind: "point", x: 205, y: 180 },
        props: { route: "straight" },
        texts: {},
      },
    ],
  } as const;
  const archive = writeNativeFile(scene, new Map([[digest, bytes]]));
  if (!archive.ok) throw new Error(archive.problem.message);
  await page.getByLabel("Import file").setInputFiles({
    name: "image.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(archive.value),
  });
  await expect(page.getByRole("heading", { name: scene.title })).toBeVisible();
  await page.getByRole("button", { name: "Sticky note" }).click();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.reload();
  await expect(page.getByRole("heading", { name: scene.title })).toBeVisible();
  const restored = await page.evaluate(() => window.__blancoTest!.snapshot());
  expect(restored.nodes).toHaveLength(3);
  expect(restored).toMatchObject({
    assets: scene.assets.map((asset) => ({ ...asset, id: `asset-${asset.sha256}` })),
    edges: scene.edges,
    portableExtra: scene.portableExtra,
    plugins: scene.plugins,
  });
  expect(restored.nodes.find((node) => node.id === "plugin-node")).toEqual(scene.nodes[1]);
  expect(restored.nodes.find((node) => node.id === "photo")).toMatchObject({
    assetIds: [`asset-${digest}`],
    props: { assetId: `asset-${digest}` },
  });

  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "SVG", exact: true }).click();
  await page.getByRole("button", { name: "Show objects" }).click();
  const fallback = page.getByRole("group", { name: "Export fallback" });
  await expect(fallback.getByRole("listitem")).toHaveText("outside.widget · No vector exporter");
  const [svg] = await Promise.all([
    page.waitForEvent("download"),
    fallback.getByRole("button", { name: "Omit unavailable objects" }).click(),
  ]);
  const xml = (await readDownload(svg)).toString("utf8");
  expect(xml).toContain(`href="${source}"`);
  expect(xml).not.toContain('data-id="plugin-node"');

  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "PNG", exact: true }).click();
  await page.getByRole("button", { name: "Show objects" }).click();
  const [png] = await Promise.all([
    page.waitForEvent("download"),
    fallback.getByRole("button", { name: "Export with placeholders" }).click(),
  ]);
  const pixel = await page.evaluate(
    async (base64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Cannot read image pixels");
      context.drawImage(image, 0, 0);
      return [...context.getImageData(60, 60, 1, 1).data];
    },
    (await readDownload(png)).toString("base64"),
  );
  expect(pixel).toEqual([34, 72, 150, 255]);

  const exported = await readDownload(await downloadAs(page, "Editable file (.blanco)"));
  const decoded = readNativeFile(exported);
  if (!decoded.ok) throw new Error(decoded.problem.message);
  expect(canonicalJson(decoded.value.scene)).toBe(canonicalJson(restored));
  expect(Buffer.from(decoded.value.assets.get(digest) ?? [])).toEqual(bytes);
});

test("TASK52-01: native copy keeps opaque records and Duplicate explains why it is unavailable", async ({
  page,
}) => {
  const detail: JsonValue = [true, null, { width: 7 }];
  const scene = {
    format: "blanco",
    version: 1,
    id: "unknown-copy",
    title: "Unknown plugin copy",
    plugins: [{ id: "outside", version: "1.0.0" }],
    assets: [],
    nodes: [
      {
        id: "plugin-node",
        type: "outside.widget",
        v: 3,
        parentId: null,
        order: "a2",
        pose: { x: 200, y: 100, w: 80, h: 60, r: 0 },
        props: {
          unknown: { label: "preserve", weight: 7 },
          parts: { "part-a": { partId: "part-a", detail } },
        },
        assetIds: [],
        texts: { "part-a/title": "  Opaque part · 部品  " },
        boardId: "portable-node-extra",
      },
    ],
    edges: [
      {
        id: "plugin-edge",
        type: "outside.link",
        v: 4,
        order: "a3",
        a: {
          kind: "bound",
          target: "plugin-node",
          portId: "plugin-port",
          fallback: { x: 240, y: 130 },
        },
        b: { kind: "point", x: 360, y: 130 },
        props: { unknown: { style: "curved", weight: 3 } },
        texts: { label: "  opaque relationship  " },
        portableEdge: { source: "foreign", keep: [4, 8] },
      },
    ],
  } as const;
  const archive = writeNativeFile(scene, new Map());
  if (!archive.ok) throw new Error(archive.problem.message);
  await page.goto("/");
  await page.getByLabel("Import file").setInputFiles({
    name: "unknown-copy.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(archive.value),
  });
  await expect(page.getByRole("heading", { name: scene.title })).toBeVisible();
  const snapshot = () => page.evaluate(() => window.__blancoTest!.snapshot());
  expect((await snapshot()).nodes).toEqual(scene.nodes);
  expect((await snapshot()).edges).toEqual(scene.edges);

  const original = await snapshot();
  const exported = await downloadAs(page, "Editable file (.blanco)");
  const decoded = readNativeFile(await readDownload(exported));
  if (!decoded.ok) throw new Error(decoded.problem.message);
  expect(canonicalJson(decoded.value.scene)).toBe(canonicalJson(original));
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Import .blanco", exact: true }).click();
  await page.getByLabel("Import .blanco").setInputFiles(await exported.path());
  await expect.poll(async () => (await snapshot()).id).not.toBe(original.id);
  const copied = await snapshot();
  expect(canonicalJson(copied)).toBe(
    canonicalJson({ ...original, id: copied.id, title: original.title + " (copy)" }),
  );
  await page.reload();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  expect(canonicalJson(await snapshot())).toBe(canonicalJson(copied));
  const reexport = readNativeFile(
    await readDownload(await downloadAs(page, "Editable file (.blanco)")),
  );
  if (!reexport.ok) throw new Error(reexport.problem.message);
  expect(canonicalJson(reexport.value.scene)).toBe(canonicalJson(copied));

  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("toolbar", { name: "Phone tools" })
    .getByRole("button", { name: "More" })
    .click();
  await page.getByRole("button", { name: "Select multiple" }).click();
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.select.set", { ids: ["plugin-node"] });
  });
  const duplicate = page
    .getByRole("toolbar", { name: "Selection tools" })
    .getByRole("button", { name: "Duplicate" });
  await expect(duplicate).toBeDisabled();
  await expect(duplicate).toHaveAccessibleDescription("outside.widget is not installed");
  expect(canonicalJson(await snapshot())).toBe(canonicalJson(copied));
});
