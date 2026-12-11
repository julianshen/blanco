import { projectNode } from "./camera-projection.config";

import { expect, test, type Page } from "@playwright/test";
import { saveState } from "./demo-example.config";
test.use({ viewport: { width: 1440, height: 900 } });
async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
}
test("X-02: keyboard palette aligns the selection, restores focus and hands a query to Search", async ({
  page,
}, info) => {
  await blank(page);
  const stage = page.locator("[data-blanco-stage]");
  const ids = await page.evaluate(() => {
    const b = window.__blancoTest!;
    const ids = [200, 400].map((x) => {
      b.execute("core.node.create", {
        type: "core.rect",
        exact: true,
        pose: { x, y: x, w: 80, h: 80, r: 0 },
      });
      return b.selection()[0]!;
    });
    b.execute("core.select.set", { ids });
    return ids;
  });
  await stage.focus();
  await page.keyboard.press("Control+k");
  const box = page.getByRole("combobox", { name: "Command palette" });
  await page.screenshot({ path: info.outputPath("palette-open.png") });
  await box.fill("align le");
  await page.screenshot({ path: info.outputPath("palette-results.png") });
  await expect(page.getByRole("option").last()).toHaveText("Search board for 'align le'");
  await box.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(
        (ids) =>
          window
            .__blancoTest!.snapshot()
            .nodes.filter((n) => ids.includes(n.id))
            .map((n) => n.pose.x),
        ids,
      ),
    )
    .toEqual([200, 200]);
  await stage.focus();
  await stage.press("Control+k");
  await box.press("Escape");
  await expect(stage).toBeFocused();
  await stage.press("Control+k");
  await box.fill("nonexistent zebra");
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("palette-no-match.png") });
  await box.press("Enter");
  await expect(page.locator('input[value="nonexistent zebra"]')).toBeVisible();
});

test.describe("phone palette", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("X-02: More opens a full-width palette with touch-sized results", async ({ page }, info) => {
    await blank(page);
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Command palette…" }).tap();
    const dialog = page.getByRole("dialog", { name: "Command palette" });
    await expect(dialog).toBeVisible();
    expect((await dialog.boundingBox())?.width).toBe(390);
    await dialog.getByRole("combobox").fill("note");
    expect((await dialog.getByRole("option").first().boundingBox())?.height).toBeGreaterThanOrEqual(
      44,
    );
    await page.screenshot({ path: info.outputPath("phone-palette.png") });
  });
});

test("X-02: Board actions opens the palette while a sticky editor keeps Ctrl+K", async ({
  page,
}) => {
  await blank(page);
  const id = await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", { type: "core.sticky", pose: { x: 300, y: 200 }, exact: true });
    return b.selection()[0]!;
  });
  const box = await projectNode(page, id);
  await page.mouse.dblclick(box.centerX, box.centerY);
  const input = page.getByRole("textbox", { name: "Edit text" });
  await expect(input).toBeFocused();
  await input.press("Control+k");
  await expect(page.getByRole("combobox", { name: "Command palette" })).toHaveCount(0);
  await expect(input).toBeFocused();
  await input.press("Escape");
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Command palette…" }).click();
  const query = page.getByRole("combobox", { name: "Command palette" });
  await query.fill("note");
  await expect(page.getByRole("option").first()).toContainText("Sticky note");
  await query.press("Escape");
  await expect(page.getByRole("button", { name: "Board actions", exact: true })).toBeFocused();
});
