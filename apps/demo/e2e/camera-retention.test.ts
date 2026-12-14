import { expect, test } from "@playwright/test";
import { loadBoard } from "./frames-panels-fixture.config";

test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });

test("B01: pan and zoom paint the same pixels as reopening at that camera", async ({
  page,
}, info) => {
  await loadBoard(page, true);
  const layer = page.locator("[data-blanco-stage] canvas").first();
  const pixels = () =>
    layer.evaluate((el: HTMLCanvasElement) => {
      const context = el.getContext("2d");
      if (!context) throw new Error("Missing scene canvas");
      const data = context.getImageData(0, 0, el.width, el.height).data;
      let opaque = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] === 255) opaque++;
      return opaque > 1000 ? el.toDataURL() : "";
    });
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
