import { writeNativeFile } from "@blanco/export";
import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

const state = (page: Page) =>
  page.evaluate(() => ({
    scene: window.__blancoTest!.snapshot(),
    camera: window.__blancoTest!.camera(),
  }));

async function openBoard(page: Page, viewport?: { width: number; height: number }): Promise<void> {
  if (viewport) await page.setViewportSize(viewport);
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await expect.poll(() => page.evaluate(() => Boolean(window.__blancoTest))).toBe(true);
}

test("M5: reloading a board restores its last camera", async ({ page }) => {
  await openBoard(page, { width: 1440, height: 900 });
  await page.mouse.move(720, 450);
  await page.mouse.wheel(200, 300);
  await expect.poll(async () => (await state(page)).camera.offsetX).not.toBe(0);
  const before = (await state(page)).camera;
  await page.reload();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await expect.poll(() => page.evaluate(() => Boolean(window.__blancoTest))).toBe(true);
  await expect.poll(async () => (await state(page)).camera.offsetX).toBeCloseTo(before.offsetX, 4);
  expect((await state(page)).camera.zoom).toBeCloseTo(before.zoom, 6);
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`M5 N19: import fits all four content edges inside the ${String(viewport.width)}px workspace`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const pose = { x: 2000, y: 1500, w: 2400, h: 1600, r: 0 };
    const file = writeNativeFile(
      {
        format: "blanco",
        version: 1,
        id: "far",
        title: "Distant shape",
        assets: [],
        edges: [],
        nodes: [
          {
            id: "r",
            type: "core.rect",
            v: 1,
            order: "h",
            parentId: null,
            pose,
            props: {},
            texts: {},
            assetIds: [],
          },
        ],
      },
      new Map(),
    );
    if (!file.ok) throw new Error(file.problem.message);
    await page.goto("/");
    await page.getByLabel("Import file").setInputFiles({
      name: "far.blanco",
      mimeType: "application/zip",
      buffer: Buffer.from(file.value),
    });
    await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
    const top = await page.locator("header.blanco-header").boundingBox();
    const dock = await page
      .locator(viewport.width === 390 ? ".blanco-phone-fit" : ".blanco-dock")
      .boundingBox();
    if (!top || !dock) throw new Error("Missing workspace chrome");
    await expect
      .poll(async () => {
        const { camera: c } = await state(page);
        return (
          pose.x * c.zoom + c.offsetX >= 0 &&
          (pose.x + pose.w) * c.zoom + c.offsetX <= viewport.width &&
          pose.y * c.zoom + c.offsetY >= top.y + top.height &&
          (pose.y + pose.h) * c.zoom + c.offsetY <= dock.y
        );
      })
      .toBe(true);
  });
}
