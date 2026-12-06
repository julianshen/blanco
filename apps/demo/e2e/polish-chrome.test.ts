import { test, expect, type Page } from "@playwright/test";
import { size } from "@blanco/theme";
import { openExample, phoneViewport } from "./demo-example.config";
import type {} from "../src/index";

async function blank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

for (const phone of [false, true]) {
  test.describe(phone ? "phone" : "desktop", () => {
    test.use(phone ? phoneViewport : { viewport: { width: 1440, height: 900 } });
    test("R-29 §4.2, §4.4: board identity, empty choices and tool menu", async ({ page }, info) => {
      await blank(page);
      const empty = page.getByRole("region", { name: "Empty board" });
      await page.screenshot({ path: info.outputPath("empty.png") });
      expect.soft(await empty.innerText()).toContain("Start with a sticky, or pick an example.");
      const saved = page.getByRole("status", { name: "Save state" });
      expect
        .soft(await saved.evaluate((el) => getComputedStyle(el).backgroundColor))
        .toBe("rgba(0, 0, 0, 0)");
      const toolbar = page.getByRole("toolbar", { name: phone ? "Phone tools" : "Board tools" });
      await toolbar.getByRole("button", { name: /^More(?: tools)?$/u }).click();
      await page.screenshot({ path: info.outputPath("empty-menu.png") });
      await expect.soft(empty).toBeHidden();
      if (!phone) {
        const row = page.locator(".blanco-ui-menu button:visible").first();
        expect((await row.boundingBox())?.height).toBe(size["target.chip"]);
      }
      await page.keyboard.press("Escape");
      await expect(empty).toBeVisible();
    });

    test("R-29 §4.4: Search can move to another result and dismiss its Back chip", async ({
      page,
    }, info) => {
      await openExample(page, "Kanban task board", phone);
      if (phone) await page.getByRole("button", { name: "More", exact: true }).click();
      await page.getByRole("button", { name: "Search", exact: true }).click();
      const field = page.getByRole("combobox", { name: "Search board" });
      await field.fill("TR-");
      await page.screenshot({ path: info.outputPath("search.png") });
      const result = page.getByRole("option", { name: /Walking time/u });
      await result.click();
      const id = await page.evaluate(() => window.__blancoTest!.selection()[0]);
      await page.screenshot({ path: info.outputPath("search-picked.png") });
      await page.getByRole("button", { name: "Next result" }).click({ timeout: 2500 });
      await expect
        .poll(() => page.evaluate(() => window.__blancoTest!.selection()[0]))
        .not.toBe(id);
      await page.getByRole("button", { name: "Show search results" }).click();
      await expect(field).toHaveValue("TR-");
      await result.click();
      await page.getByRole("button", { name: "Dismiss search result" }).click();
      await expect(page.getByRole("region", { name: "Search result" })).toBeHidden();
    });

    test("R-29 §4.4: Outline has single-line rows, type icons and keyboard jump", async ({
      page,
    }, info) => {
      await openExample(page, "Kanban task board", phone);
      await page.getByRole("button", { name: "Board outline", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Board outline" });
      const field = dialog.getByRole("searchbox");
      await field.fill("Walking time");
      await field.press("ArrowDown");
      const row = dialog.locator("[data-blanco-outline-row] button").first();
      await page.screenshot({ path: info.outputPath("outline.png") });
      await expect.soft(row.locator("svg.blanco-outline-type")).toBeVisible({ timeout: 1800 });
      expect
        .soft((await row.boundingBox())?.height)
        .toBe(phone ? size["target.min"] : size["target.chip"]);
      await row.press("Enter");
      await expect
        .poll(() => page.evaluate(() => window.__blancoTest!.selection()))
        .toEqual(["TR-46"]);
    });
    test("R-29 §4.4: Kanban checklist toggles through a compact labelled control", async ({
      page,
    }, info) => {
      await openExample(page, "Kanban task board", phone);
      await page.getByRole("button", { name: "TR-46 Walking time", exact: true }).click();
      const expand = page.getByRole("button", { name: "Expand sheet" });
      if (
        phone &&
        (await expand.isVisible()) &&
        !(await page.getByRole("checkbox").first().isVisible())
      )
        await expand.click();
      const box = page.getByRole("checkbox").first();
      await expect(box).toBeVisible();
      await page.screenshot({ path: info.outputPath("kanban.png") });
      const column = await page.getByText(/^Column · /u).boundingBox();
      const move = await page.getByRole("button", { name: "Move to", exact: true }).boundingBox();
      expect
        .soft(
          column && move && column.y < move.y + move.height && column.y + column.height > move.y,
        )
        .toBe(true);
      const assignee = page.getByRole("textbox", { name: "Assignee" });
      expect
        .soft((await assignee.boundingBox())?.height)
        .toBe(phone ? size["target.min"] : size["target.chip"]);
      const mark = box.locator("[data-check-mark]");
      await expect(mark).toHaveCSS("width", `${String(size.space["4"])}px`);
      if (phone)
        expect((await box.boundingBox())?.height).toBeGreaterThanOrEqual(size["target.min"]);
      const before = await box.isChecked();
      await box.press("Space");
      expect(await box.isChecked()).toBe(!before);
      await expect(box).toHaveAttribute("data-state", before ? "unchecked" : "checked", {
        timeout: 2000,
      });
    });
  });
}

test("R-29 §4.2: board pill, ghost Export, selected tool and keyboard tooltip", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blank(page);
  const logo = page.getByRole("link", { name: "Your boards" });
  const toolbar = page.getByRole("toolbar", { name: "Board tools" });
  const pen = toolbar.getByRole("button", { name: "Pen", exact: true });
  await pen.click();
  await page.mouse.move(1100, 800);
  expect.soft((await logo.boundingBox())?.width).toBeGreaterThanOrEqual(size["target.desktop"]);
  const tile = await logo.evaluate((el) => getComputedStyle(el, "::before").width);
  expect.soft(tile).toBe("28px");
  await expect
    .soft(page.getByRole("button", { name: "Export", exact: true }))
    .toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  expect.soft(await pen.evaluate((el) => el.matches(":focus-visible"))).toBe(false);
  await expect.soft(pen.locator("svg")).toHaveCSS("color", "rgb(102, 80, 199)");
  const sticky = toolbar.getByRole("button", { name: "Sticky note", exact: true });
  await sticky.hover();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.screenshot({ path: info.outputPath("dock-tooltip.png") });
  await expect(page.locator(".blanco-ui-tooltip kbd")).toHaveText("N", { timeout: 1800 });
});

test("R-29 §4.2: keyboard tool focus has a two-pixel offset after pointer use", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blank(page);
  const toolbar = page.getByRole("toolbar", { name: "Board tools" });
  const pen = toolbar.getByRole("button", { name: "Pen", exact: true });
  await pen.click();
  await expect(page.locator("[data-blanco-stage]")).toBeFocused();
  await pen.press("Tab");
  const keyboardTarget = toolbar.locator("button:focus-visible");
  await expect(keyboardTarget).toHaveCSS("outline-offset", "2px");
  await expect(keyboardTarget).toHaveCSS("outline-width", "2px");
});
