import { writeNativeFile } from "@blanco/export";
import { expect, test, type Page } from "@playwright/test";
import { loadBoard } from "./frames-panels-fixture.config";

test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });

function scenePixels(page: Page): Promise<string> {
  const layer = page.locator("[data-blanco-stage] canvas").first();
  return layer.evaluate((el: HTMLCanvasElement) => {
    const context = el.getContext("2d");
    if (!context) throw new Error("Missing scene canvas");
    const data = context.getImageData(0, 0, el.width, el.height).data;
    let opaque = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] === 255) opaque++;
    return opaque > 1000 ? el.toDataURL() : "";
  });
}

test("B01: pan and zoom paint the same pixels as reopening at that camera", async ({
  page,
}, info) => {
  await loadBoard(page, true);
  const pixels = () => scenePixels(page);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await expect.poll(pixels).not.toBe("");
  const initial = await pixels();
  const initialCamera = await page.evaluate(() => window.__blancoTest!.camera());
  await page.mouse.move(600, 410);
  await page.mouse.wheel(60, 25);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -65);
  await page.keyboard.up("Control");
  const camera = () => page.evaluate(() => window.__blancoTest!.camera());
  await expect.poll(async () => (await camera()).zoom).not.toBe(initialCamera.zoom);
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.cameraSettled())).toBe(true);
  await expect.poll(pixels).not.toBe(initial);
  const expected = await pixels();
  const finalCamera = await camera();
  await page.screenshot({ path: info.outputPath("pan-zoom.png") });
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__blancoTest?.camera())).toEqual(finalCamera);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await expect.poll(async () => (await pixels()) === expected).toBe(true);
});

test("B01: a wheel gesture saves its settled camera once and reload flushes the last move", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const set = Object.getOwnPropertyDescriptor(Storage.prototype, "setItem")
      ?.value as Storage["setItem"];
    Storage.prototype.setItem = function (key: string, value: string): void {
      if (key.startsWith("blanco.camera.")) performance.mark("camera-write");
      set.call(this, key, value);
    };
  });
  await loadBoard(page);
  await page.mouse.move(600, 410);
  for (let step = 0; step < 6; step++) await page.mouse.wheel(4, 2);
  const saved = () => page.evaluate(() => performance.getEntriesByName("camera-write").length);
  await expect.poll(saved).toBe(1);
  const before = await page.evaluate(() => window.__blancoTest!.camera());
  await page.mouse.wheel(30, 10);
  await page.waitForFunction((x) => window.__blancoTest?.camera().offsetX !== x, before.offsetX, {
    polling: "raf",
  });
  const latest = await page.evaluate(() => window.__blancoTest!.camera());
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__blancoTest?.camera())).toEqual(latest);
});

test("B01: a dense pan reuses only exact device pixels, including the newly exposed border", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const draw = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, "drawImage")
      ?.value as CanvasRenderingContext2D["drawImage"];
    CanvasRenderingContext2D.prototype.drawImage = function (
      ...args: [CanvasImageSource, ...number[]]
    ) {
      const [image] = args;
      if (
        image instanceof HTMLCanvasElement &&
        image.width > this.canvas.width &&
        this.canvas === document.querySelector("[data-blanco-stage] canvas")
      ) {
        if (args.length === 3) {
          performance.mark("integer-pan-blit");
          Object.assign(this.canvas, { lastPanSurface: image });
        }
        if (args.length === 5 && args[3] !== image.width) performance.mark("scaled-scene");
      }
      Reflect.apply(draw, this, args);
    };
  });
  const nodes = Array.from({ length: 48 }, (_, i) => ({
    id: String(i),
    type: "core.sticky",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: (i % 8) * 170 - 50, y: Math.floor(i / 8) * 150 - 25, w: 160, h: 160, r: 0 },
    props: { color: "yellow" },
    texts: { body: "Planning note " + String(i) },
    assetIds: [],
  }));
  const file = writeNativeFile(
    { format: "blanco", version: 1, id: "dense", title: "Dense", assets: [], edges: [], nodes },
    new Map(),
  );
  if (!file.ok) throw new Error(file.problem.message);
  await page.goto("/");
  await page.getByLabel("Import file").setInputFiles({
    name: "dense.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(file.value),
  });
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await expect.poll(() => scenePixels(page)).not.toBe("");
  const start = await scenePixels(page);
  await page.mouse.move(640, 440);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(17, 7);
  await expect
    .poll(() => page.evaluate(() => performance.getEntriesByName("integer-pan-blit").length))
    .toBeGreaterThan(0);
  await expect.poll(() => scenePixels(page)).not.toBe(start);
  const camera = await page.evaluate(() => window.__blancoTest!.camera());
  await expect
    .poll(() =>
      page
        .locator("[data-blanco-stage] canvas")
        .first()
        .evaluate(
          (el) =>
            (el as HTMLCanvasElement & { lastPanSurface?: HTMLCanvasElement }).lastPanSurface
              ?.width,
        ),
    )
    .toBe(0);
  const pan = await scenePixels(page);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__blancoTest?.camera())).toEqual(camera);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await expect.poll(async () => (await scenePixels(page)) === pan).toBe(true);
  await page.mouse.move(640, 440);
  await page.keyboard.down("Control");
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -4);
  await page.keyboard.up("Control");
  await expect
    .poll(() => page.evaluate(() => performance.getEntriesByName("scaled-scene").length))
    .toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.cameraSettled())).toBe(true);
  const settled = await scenePixels(page);
  const zoomedCamera = await page.evaluate(() => window.__blancoTest!.camera());
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__blancoTest?.camera())).toEqual(zoomedCamera);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await expect.poll(async () => (await scenePixels(page)) === settled).toBe(true);
});
