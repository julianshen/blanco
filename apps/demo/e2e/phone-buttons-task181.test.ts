import { expect, test, type Locator } from "@playwright/test";
import { size } from "@blanco/theme";

async function checkText(button: Locator, width: number) {
  const metrics = await button.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = Array.from(range.getClientRects()).filter((rect) => rect.width > 0);
    const box = el.getBoundingClientRect();
    return {
      font: getComputedStyle(el).fontSize,
      width: box.width,
      height: box.height,
      fits: box.left >= 0 && box.right <= innerWidth && el.scrollWidth <= el.clientWidth,
      wraps: new Set(lines.map((line) => Math.round(line.top))).size > 1,
      pageWidth: document.documentElement.scrollWidth,
    };
  });
  expect.soft(metrics.font).toBe("16px");
  expect.soft(metrics.width).toBeGreaterThanOrEqual(size["target.min"]);
  expect.soft(metrics.height).toBeGreaterThanOrEqual(size["target.min"]);
  expect.soft(metrics.fits).toBe(true);
  expect.soft(metrics.wraps).toBe(false);
  expect.soft(metrics.pageWidth).toBeLessThanOrEqual(width);
}
test.use({ hasTouch: true, isMobile: true });
for (const width of [320, 360, 390]) {
  test("R7-B: phone action text fits at " + String(width), async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/?shared=1");
    const create = page.getByRole("button", { name: "Create shared board" });
    await expect(create).toBeVisible();
    await page.screenshot({ path: info.outputPath("shared-form.png") });
    await checkText(create, width);
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).tap();
    await page.getByRole("button", { name: "Export", exact: true }).tap();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: "Download" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("export.png") });
    for (const name of ["Transparent background", "Include grid"]) {
      const toggle = dialog.getByRole("switch", { name });
      const track = await toggle.evaluate((root) => {
        const painted = [root, ...root.querySelectorAll("*")].find(
          (el) => getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)",
        );
        const box = painted?.getBoundingClientRect();
        return box && { width: box.width, height: box.height };
      });
      expect.soft(track?.width).toBe(size["target.chip"]);
      expect.soft(track?.height).toBe(size.space["4"] + 2 * size.space["1"]);
      const box = await toggle.boundingBox();
      expect.soft(box?.height).toBeGreaterThanOrEqual(size["target.min"]);
      expect.soft(box?.width).toBeGreaterThanOrEqual(size["target.min"]);
      const checked = await toggle.isChecked();
      await toggle.tap({ position: { x: 2, y: 2 } });
      await expect(toggle).toBeChecked({ checked: !checked });
    }
    for (const name of ["Download", "Close", "PNG"])
      await checkText(dialog.getByRole("button", { name, exact: true }), width);
    await dialog.getByRole("button", { name: "Close" }).tap();
    await page.getByRole("button", { name: "Board actions", exact: true }).tap();
    const command = page.getByRole("menuitem", { name: "Command palette…", exact: true });
    await expect(command).toBeVisible();
    await page.screenshot({ path: info.outputPath("board-actions.png") });
    for (const item of await page.getByRole("menuitem").all()) await checkText(item, width);
  });
}
