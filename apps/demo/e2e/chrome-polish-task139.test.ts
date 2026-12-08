import { expect, test, type Page } from "@playwright/test";
import { color } from "@blanco/theme";
import { saveState, phoneViewport } from "./demo-example.config";

function hexToRgb(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${String((n >> 16) & 255)}, ${String((n >> 8) & 255)}, ${String(n & 255)})`;
}

async function blankBoard(page: Page, phone = false): Promise<void> {
  await page.goto("/");
  const create = page.getByRole("button", { name: "Blank board", exact: true });
  if (phone) await create.tap();
  else await create.click();
  await expect(saveState(page)).toHaveText("Saved locally");
}

test("P5: Search Enter/Shift+Enter steps matches without editing, shows n of N, Escape closes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 100, y: 100, w: 160, h: 160, r: 0 },
      texts: { body: "Match probe alpha" },
    });
    window.__blancoTest?.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 400, y: 100, w: 160, h: 160, r: 0 },
      texts: { body: "Match probe beta" },
    });
  });

  await page.getByRole("button", { name: "Search", exact: true }).click();
  const field = page.getByRole("combobox", { name: "Search board" });
  await field.fill("Match probe");
  await field.press("Enter");

  const resultBar = page.getByRole("region", { name: "Search result" });
  await expect(resultBar).toContainText("1 of 2");
  await expect(page.locator("textarea")).toHaveCount(0);

  await page.keyboard.press("Enter");
  await expect(resultBar).toContainText("2 of 2");
  await expect(page.locator("textarea")).toHaveCount(0);

  await page.keyboard.press("Shift+Enter");
  await expect(resultBar).toContainText("1 of 2");
  await expect(page.locator("textarea")).toHaveCount(0);

  const exportBtn = page.getByRole("button", { name: "Export", exact: true });
  for (let step = 0; step < 30; step++) {
    await page.keyboard.press("Tab");
    if (await exportBtn.evaluate((el) => document.activeElement === el)) break;
  }
  await expect(exportBtn).toBeFocused();
  await page.keyboard.press("Enter");
  const exportDialog = page.getByRole("dialog", { name: /Export/ });
  await expect(exportDialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(exportDialog).toHaveCount(0);
  await expect(resultBar).toContainText("1 of 2");

  await page.keyboard.press("Escape");
  await expect(resultBar).toHaveCount(0);
});

test("P10, P12, P24: Unlock button unlocks, disabled Redo uses muted ink, shortcut sheet lists keymap", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);

  const redo = page.getByRole("button", { name: /^Redo/ });
  await expect(redo).toHaveAttribute("aria-disabled", "true");
  const redoIconColor = await redo.locator("svg").evaluate((el) => getComputedStyle(el).color);
  expect(redoIconColor).toBe(hexToRgb(color["text.secondary"]));

  const stage = page.locator("[data-blanco-stage]");
  for (let step = 0; step < 45; step++) {
    await page.keyboard.press("Tab");
    if (await stage.evaluate((element) => document.activeElement === element)) break;
  }
  await expect(stage).toBeFocused();
  await page.keyboard.press("?");
  const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("Fit", { exact: true })).toBeVisible();
  await expect(sheet.getByText("Zoom to 100%", { exact: true })).toBeVisible();
  await expect(sheet.getByText("Frame", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();

  await page.evaluate(() => {
    window.__blancoTest?.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 100, y: 100, w: 160, h: 160, r: 0 },
    });
    const id = window.__blancoTest?.snapshot().nodes[0]?.id;
    if (id) {
      window.__blancoTest?.execute("core.lock.set", { ids: [id], locked: true });
      window.__blancoTest?.execute("core.select.set", { ids: [id] });
    }
  });
  const unlock = page.getByRole("button", { name: "Unlock", exact: true });
  await expect(unlock).toBeVisible();
  await unlock.click();
  await expect(unlock).toHaveCount(0);
});

test("P21 & TASK-133b: phone Actions Delete is destructive and More tools Undo clears Snap to grid by >= 8px", async ({
  browser,
}) => {
  const context = await browser.newContext(phoneViewport);
  const page = await context.newPage();
  await blankBoard(page, true);

  await page.getByRole("button", { name: "More", exact: true }).tap();
  const moreSheet = page.getByRole("dialog", { name: "More tools" });
  const snap = moreSheet.getByRole("switch", { name: "Snap to grid" });
  const undo = moreSheet.getByRole("button", { name: /Undo/u });
  const snapBox = await snap.boundingBox();
  const undoBox = await undo.boundingBox();
  if (!snapBox || !undoBox) throw new Error("Missing Snap or Undo bounds");
  expect(undoBox.y - (snapBox.y + snapBox.height)).toBeGreaterThanOrEqual(8);
  await page.keyboard.press("Escape");

  await page.evaluate(() => {
    window.__blancoTest?.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 100, y: 100, w: 160, h: 160, r: 0 },
    });
    const id = window.__blancoTest?.snapshot().nodes[0]?.id;
    if (id) window.__blancoTest?.execute("core.select.set", { ids: [id] });
  });
  await page.getByRole("button", { name: "More selection actions" }).tap();
  const actionsSheet = page.getByRole("dialog", { name: "Selection actions" });
  const del = actionsSheet.getByRole("button", { name: "Delete", exact: true });
  const delColor = await del.evaluate((el) => getComputedStyle(el).color);
  expect(delColor).toBe(hexToRgb(color["text.danger"]));
  await context.close();
});

test("P22: Home page lists Your boards above the first example card", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const yourBoards = page.getByRole("heading", { name: "Your boards" });
  const firstExample = page.locator(".examples-grid > *").first();
  const yourBox = await yourBoards.boundingBox();
  const exBox = await firstExample.boundingBox();
  if (!yourBox || !exBox) throw new Error("Missing Home page layout boxes");
  expect(yourBox.y).toBeLessThan(exBox.y);
});
