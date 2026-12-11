import { expect, test, type Page } from "@playwright/test";
import { color, size } from "@blanco/theme";
import { saveState } from "./demo-example.config";
test.use({ viewport: { width: 1440, height: 900 } });
async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
}
async function line(page: Page, x: number, y: number, endX: number, endY: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(endX, endY, { steps: 10 });
  await page.mouse.up();
}
async function pixel(page: Page, x: number, y: number) {
  return page.evaluate(
    ({ x, y }) => {
      const result = document.createElement("canvas");
      result.width = 1;
      result.height = 1;
      const ctx = result.getContext("2d")!;
      for (const canvas of document.querySelectorAll<HTMLCanvasElement>(
        "[data-blanco-stage] canvas",
      )) {
        const r = canvas.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        ctx.drawImage(
          canvas,
          Math.floor(((x - r.left) * canvas.width) / r.width),
          Math.floor(((y - r.top) * canvas.height) / r.height),
          1,
          1,
          0,
          0,
          1,
          1,
        );
      }
      return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
    },
    { x, y },
  );
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
test("X-04 R7: presets paint red and blue strokes and restore a personal edit after reload", async ({
  page,
}, info) => {
  await blank(page);
  const pen = page.getByRole("button", { name: "Pen", exact: true });
  await pen.click();
  const options = page.getByRole("region", { name: "Pen options" });
  await options.getByRole("button", { name: "Pen settings" }).click();
  await page.screenshot({ path: info.outputPath("pen-options.png") });
  await options.getByRole("button", { name: "Red", exact: true }).click();
  await line(page, 300, 360.5, 600, 360.5);
  await expect.poll(() => pixel(page, 450, 360)).toEqual(rgb(color["pen.red"]));
  await options.getByRole("button", { name: "Pen: preset 3", exact: true }).click();
  await line(page, 300, 460, 600, 460);
  await expect.poll(() => pixel(page, 450, 461)).toEqual(rgb(color["pen.blue"]));
  await page.screenshot({ path: info.outputPath("red-blue.png") });
  await page.reload();
  await pen.click();
  await options.getByRole("button", { name: "Pen: preset 1", exact: true }).click();
  await expect(options.getByRole("button", { name: "Pen settings" })).toContainText("Red");
});
test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("X-04: phone pen presets use touch targets", async ({ page }, info) => {
    await blank(page);
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Pen", exact: true }).tap();
    const pen = page.getByRole("toolbar", { name: "Pen tools" });
    await page.screenshot({ path: info.outputPath("phone-presets.png") });
    for (const i of [1, 2, 3]) {
      const chip = pen.getByRole("button", { name: "Pen: preset " + String(i) });
      await chip.tap();
      await expect(chip).toHaveAttribute("aria-pressed", "true");
      const b = await chip.boundingBox();
      expect(b?.height).toBeGreaterThanOrEqual(size["target.min"]);
      expect(b?.width).toBeGreaterThanOrEqual(size["target.min"]);
    }
  });
});
