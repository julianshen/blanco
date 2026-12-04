import { expect, test } from "@playwright/test";
import { canvas, loadBoard } from "./frames-panels-fixture.config";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

test("Q-04 E-02: keyboard traverses objects, edits, selects all and opens shortcut help", async ({
  page,
}, info) => {
  await loadBoard(page);
  for (let step = 0; step < 45; step++) {
    await page.keyboard.press("Tab");
    if (await canvas(page).evaluate((element) => document.activeElement === element)) break;
  }
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('[data-blanco-keyboard-object="left"]')).toBeFocused();
  await page.keyboard.press("ArrowRight");
  const second = page.locator('[data-blanco-keyboard-object="right"]');
  await expect(second).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Edit text" })).toBeFocused();
  await expect(page.getByRole("textbox", { name: "Edit text" })).toHaveValue("Second note");
  await page.keyboard.press("Escape");
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.selection()))
    .toEqual(["left", "right"]);
  await page.keyboard.press("?");
  const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(help).toBeVisible();
  await expect(help.getByText("Select all objects", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("keyboard-shortcuts.png") });
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await expect(canvas(page)).toBeFocused();
});
