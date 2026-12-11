import { expect, test, type Page } from "@playwright/test";
import { color, size } from "@blanco/theme";
import { projectNode } from "./camera-projection.config";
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
test("X-04: a single highlighter loop blends with the sticky once and exports to PNG", async ({
  page,
}, info) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      exact: true,
      pose: { x: 250, y: 200, w: 350, h: 340, r: 0 },
      props: { color: "pink" },
    });
    window.__blancoTest!.execute("core.select.set", { ids: [] });
  });
  const stage = page.locator("[data-blanco-stage]");
  await stage.press("Shift+d");
  const group = page.getByRole("group", { name: "Highlighter colour" });
  await group.getByRole("button", { name: "Blue" }).click();
  const id = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.id);
  const b = await projectNode(page, id);
  const x = b.centerX,
    y = b.centerY;
  const bg = rgb(color["sticky.pink"]);
  const marker = rgb(color["marker.blue"]);
  const expected = marker.map((v, i) =>
    Math.round(v * size["marker.opacity"] + bg[i]! * (1 - size["marker.opacity"])),
  );
  await expect.poll(() => pixel(page, x - 40, y)).toEqual(bg);
  await page.mouse.move(x - 80, y);
  await page.mouse.down();
  for (const [dx, dy] of [
    [80, 0],
    [0, 0],
  ])
    await page.mouse.move(x + dx!, y + dy!, { steps: 12 });
  await page.mouse.up();
  for (const dx of [-40, 40])
    await expect
      .poll(async () =>
        Math.max(...(await pixel(page, x + dx, y)).map((v, i) => Math.abs(v - expected[i]!))),
      )
      .toBeLessThanOrEqual(2);
  await page.screenshot({ path: info.outputPath("highlighter.png") });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page
    .getByRole("group", { name: "Export format" })
    .getByRole("button", { name: "PNG", exact: true })
    .click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  await (await downloading).saveAs(info.outputPath("highlighter-export.png"));
});
