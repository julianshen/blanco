import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

const OPAQUE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFUlEQVR42mMUP6rJgA0wMeAApEsAAGXMAQ0bvhEpAAAAAElFTkSuQmCC",
  "base64",
);

function imagePixel(page: Page): Promise<number[]> {
  return page
    .locator("#board canvas")
    .first()
    .evaluate((canvas) =>
      Array.from((canvas as HTMLCanvasElement).getContext("2d")!.getImageData(60, 60, 1, 1).data),
    );
}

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
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Editable file (.blanco)", exact: true }).click(),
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
