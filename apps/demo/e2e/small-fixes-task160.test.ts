import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";
import { phoneViewport, saveState } from "./demo-example.config";

async function blankBoard(page: Page, phone = false): Promise<void> {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Blank board" });
  if (phone) await button.tap();
  else await button.click();
  await expect(saveState(page)).toHaveText("Saved locally");
}

test.describe("B21 TASK-160 phone export targets", () => {
  test.use(phoneViewport);

  test("At 390x844 every button in the Export dialog is at least 44x44", async ({ page }, info) => {
    await blankBoard(page, true);
    await page.getByRole("button", { name: "Export", exact: true }).tap();
    const dialog = page.getByRole("dialog", { name: "Export", exact: true });
    await expect(dialog).toBeVisible();

    const buttons = await dialog.getByRole("button").all();
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    await page.screenshot({
      path: info.outputPath("export-dialog-phone.png"),
      animations: "disabled",
    });
  });
});

test("B16 TASK-160: dismissing Pen settings leaves no dot, deliberate tap draws a dot", async ({
  page,
}) => {
  await blankBoard(page);
  await page.getByRole("button", { name: "Pen", exact: true }).click();
  const settings = page.getByRole("button", { name: "Pen settings" });
  await settings.click();
  await expect(settings).toHaveAttribute("aria-expanded", "true");

  const stage = page.locator("[data-blanco-stage]");
  const box = await stage.boundingBox();
  expect(box).not.toBeNull();
  const x = box!.x + box!.width / 2;
  const y = box!.y + box!.height / 2;

  // First click dismisses Pen settings without creating a dot
  await page.mouse.click(x, y);
  await expect(settings).toHaveAttribute("aria-expanded", "false");
  const afterDismiss = await page.evaluate(() => window.__blancoTest!.snapshot().nodes.length);
  expect(afterDismiss).toBe(0);

  // Second click with popover closed draws a deliberate dot
  await page.mouse.click(x + 40, y);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const nodes = window.__blancoTest!.snapshot().nodes;
        return { count: nodes.length, type: nodes[0]?.type };
      }),
    )
    .toEqual({ count: 1, type: "core.freehand" });
});

test("P0 TASK-160: Start a board works when crypto.randomUUID is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(globalThis.crypto, "randomUUID", {
      value: undefined,
      configurable: true,
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  await expect(page.getByRole("alert")).toHaveCount(0);
});
