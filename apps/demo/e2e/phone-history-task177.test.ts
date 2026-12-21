import { expect, test, type Locator, type Page } from "@playwright/test";
import { size } from "@blanco/theme";

test.use({ viewport: { width: 390, height: 844 } });

async function blank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Saved locally");
}

async function placeSticky(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Sticky", exact: true }).tap();
  await page.locator("[data-blanco-stage]").tap({ position: { x: 180, y: 260 } });
  const id = (await page.evaluate(() => window.__blancoTest?.selection()[0])) ?? "";
  expect(id).not.toBe("");
  return id;
}

function history(page: Page): Locator {
  return page.getByRole("group", { name: "History", exact: true });
}

test("R6-B: phone header shows Undo/Redo and they work", async ({ page }) => {
  await blank(page);
  const undo = history(page).getByRole("button", { name: "Undo" });
  const redo = history(page).getByRole("button", { name: "Redo" });
  await expect(undo).toBeVisible();
  await expect(redo).toBeVisible();
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();

  const undoBox = await undo.boundingBox();
  const redoBox = await redo.boundingBox();
  expect(undoBox?.width).toBeGreaterThanOrEqual(size["target.min"]);
  expect(undoBox?.height).toBeGreaterThanOrEqual(size["target.min"]);
  expect(redoBox?.width).toBeGreaterThanOrEqual(size["target.min"]);
  expect(redoBox?.height).toBeGreaterThanOrEqual(size["target.min"]);

  await placeSticky(page);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.selection() ?? null))
    .toEqual([]);
  await expect(redo).toBeEnabled();
  await redo.click();
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.selection().length ?? 0))
    .toBe(1);

  // Board title and selection bar remain uncovered.
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Select multiple" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.locator("[data-blanco-stage]").tap({ position: { x: 180, y: 260 } });
  const title = page.locator(".blanco-header-title");
  const selectionBar = page.getByRole("toolbar", { name: "Object actions" });
  await expect(title).toBeVisible();
  await expect(selectionBar).toBeVisible();
  const [titleBox, barBox, uBox, rBox] = await Promise.all([
    title.boundingBox(),
    selectionBar.boundingBox(),
    undo.boundingBox(),
    redo.boundingBox(),
  ]);
  for (const control of [uBox!, rBox!]) {
    for (const other of [titleBox!, barBox!]) {
      const separated =
        control.x + control.width <= other.x + 1 ||
        other.x + other.width <= control.x + 1 ||
        control.y + control.height <= other.y + 1 ||
        other.y + other.height <= control.y + 1;
      expect(separated).toBe(true);
    }
  }
});

test("R6-B: phone More sheet keeps History and header also shows it", async ({ page }) => {
  await blank(page);
  await page.getByRole("button", { name: "More" }).click();
  const dialog = page.getByRole("dialog", { name: "More" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Redo" })).toBeVisible();
  // Header history remains visible outside the sheet.
  await expect(
    page.locator(".blanco-phone-history").getByRole("button", { name: "Undo" }),
  ).toBeVisible();
});
