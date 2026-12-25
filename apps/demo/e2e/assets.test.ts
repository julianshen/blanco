import { sampleImage } from "./image-sample";
import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";
const imagePixel = (page: Page) => page.locator("#board canvas").first().evaluate(sampleImage);

const OPAQUE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFUlEQVR42mMUP6rJgA0wMeAApEsAAGXMAQ0bvhEpAAAAAElFTkSuQmCC",
  "base64",
);

test("D-02, A-01: insert PNG shows image, survives reload, and exports/imports in .blanco", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page).toHaveURL(/#board\//);
  await expect(page.getByRole("heading", { name: "Untitled board" })).toBeVisible();

  const input = page.locator('input[type="file"][aria-label="Insert image file"]');
  await input.setInputFiles({
    name: "pixel.png",
    mimeType: "image/png",
    buffer: OPAQUE_PNG,
  });
  await expect.poll(() => imagePixel(page)).toEqual([23, 197, 41, 255]);

  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().assets.length))
    .toBe(1);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  // Reload keeps the image node and asset
  await page.reload();
  await expect(page.getByRole("heading", { name: "Untitled board" })).toBeVisible();
  await expect.poll(() => imagePixel(page)).toEqual([23, 197, 41, 255]);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().assets.length))
    .toBe(1);

  // Export .blanco and re-import as a new board keeping the image
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "Editable file (.blanco)", exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const exportedPath = await download.path();
  if (!exportedPath) throw new Error("Missing exported .blanco file");

  await page.getByRole("link", { name: "Your boards" }).click();
  await expect(page.getByRole("heading", { name: "Examples" })).toBeVisible();
  await page.getByLabel("Import file").setInputFiles(exportedPath);
  await expect.poll(() => imagePixel(page)).toEqual([23, 197, 41, 255]);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().assets.length))
    .toBe(1);
});

test("RV30-04, RV30-05: Insert image is keyboard focusable and surfaces file read errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page).toHaveURL(/#board\//);

  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "More", exact: true })
    .press("Enter");
  await page.keyboard.press("ArrowDown");
  const insertImage = page.getByRole("menuitem", { name: "Insert image", exact: true });
  await expect(insertImage).toBeFocused();
  const chooser = page.waitForEvent("filechooser");
  await insertImage.press("Enter");
  await chooser;

  await page.evaluate(() => {
    Blob.prototype.arrayBuffer = () => Promise.reject(new Error("Simulated read error"));
  });
  await page.locator('input[type="file"][aria-label="Insert image file"]').setInputFiles({
    name: "fail.png",
    mimeType: "image/png",
    buffer: OPAQUE_PNG,
  });
  await expect(page.getByRole("alert")).toContainText("Could not read");
  expect(errors).toEqual([]);
});

test("R8-F: waiting for an online image insertion leaves the desktop camera in place", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByLabel("Save state")).toHaveText("Saved locally");
  const camera = { zoom: 1, offsetX: 200, offsetY: 180 };
  const selected = await page.evaluate((camera) => {
    const board = window.__blancoTest!;
    // The image's default pose is already visible. The selected rectangle is under the waiting row.
    board.execute("core.view.set", { camera, selection: [] });
    board.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 1110, y: 610, w: 80, h: 60, r: 0 },
    });
    const id = board.snapshot().nodes[0]!.id;
    board.execute("core.select.set", { ids: [id] });
    return id;
  }, camera);
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.cameraSettled())).toBe(true);
  const [row] = await Promise.all([
    page.evaluate(
      () =>
        new Promise<{ x: number; y: number; right: number; bottom: number }>((resolve) => {
          const observer = new MutationObserver(() => {
            const waiting = document.querySelector("[data-blanco-insertion-name]");
            if (!waiting) return;
            observer.disconnect();
            const { x, y, right, bottom } = waiting.getBoundingClientRect();
            resolve({ x, y, right, bottom });
          });
          observer.observe(document.body, { childList: true, subtree: true });
        }),
    ),
    page
      .getByLabel("Insert image file")
      .setInputFiles({ name: "rack-photo.png", mimeType: "image/png", buffer: OPAQUE_PNG }),
  ]);
  expect(row.x).toBeLessThan(1390);
  expect(row.right).toBeGreaterThan(1310);
  expect(row.y).toBeLessThan(850);
  expect(row.bottom).toBeGreaterThan(790);
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__blancoTest!.snapshot().nodes.some((n) => n.type === "core.image"),
      ),
    )
    .toBe(true);
  await expect(page.locator("[data-blanco-insertion-name]")).toHaveCount(0);
  // Read after the placement observer has had a frame to run.
  const after = await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const board = window.__blancoTest!;
    return { camera: board.camera(), selection: board.selection() };
  });
  expect(after).toEqual({ camera, selection: [selected] });
});
