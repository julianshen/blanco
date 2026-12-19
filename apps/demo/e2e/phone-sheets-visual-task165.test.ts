import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";
import { projectNode } from "./camera-projection.config";
import { phoneViewport, saveState } from "./demo-example.config";

async function blankBoard(page: Page, phone = false): Promise<void> {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Blank board" });
  if (phone) await button.tap();
  else await button.click();
  await expect(saveState(page)).toHaveText("Saved locally");
}

for (const size of [
  { width: 390, height: 844 },
  { width: 393, height: 659 },
]) {
  test.describe(`F4 TASK-165 Export footer at ${String(size.width)}x${String(size.height)}`, () => {
    test.use({ viewport: size, hasTouch: true, isMobile: true });

    test("Close, Copy, Download stay in viewport without scrolling while body scrolls", async ({
      page,
    }) => {
      await blankBoard(page, true);
      await page.evaluate(() => {
        window.__blancoTest!.execute("core.node.create", {
          type: "core.sticky",
          pose: { x: 40, y: 40, w: 180, h: 140, r: 0 },
          texts: { body: "Export test" },
        });
        Object.defineProperty(navigator, "clipboard", {
          value: { write: () => Promise.reject(new Error("clipboard blocked")) },
          configurable: true,
        });
      });
      await page.getByRole("button", { name: "Export", exact: true }).tap();
      const dialog = page.getByRole("dialog", { name: "Export", exact: true });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "PNG", exact: true }).tap();

      const body = dialog.locator("[data-export-body]");
      await expect(body).toBeVisible();
      expect(await body.evaluate((el) => el.scrollTop)).toBe(0);

      for (const name of ["Close", "Copy", "Download"] as const) {
        const box = await dialog.getByRole("button", { name, exact: true }).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
      }

      // Scroll body to its bottom option ("Include grid")
      const gridSwitch = dialog.getByRole("switch", { name: "Include grid" });
      await gridSwitch.scrollIntoViewIfNeeded();
      await expect(gridSwitch).toBeVisible();
      if (size.height === 659) {
        const scrolled = await body.evaluate((el) => el.scrollTop);
        expect(scrolled).toBeGreaterThan(0);
      }
      for (const name of ["Close", "Copy", "Download"] as const) {
        const box = await dialog.getByRole("button", { name, exact: true }).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
      }

      await body.evaluate((el) => {
        el.lastElementChild?.scrollIntoView({ block: "end" });
      });
      await dialog.getByRole("button", { name: "Copy", exact: true }).tap();
      const alert = dialog.getByRole("alert");
      await expect(alert).toBeVisible();
      const bodyBox = await body.boundingBox();
      const alertBox = await alert.boundingBox();
      expect(bodyBox).not.toBeNull();
      expect(alertBox).not.toBeNull();
      expect(alertBox!.y).toBeGreaterThanOrEqual(bodyBox!.y - 1);
      expect(alertBox!.y + alertBox!.height).toBeLessThanOrEqual(bodyBox!.y + bodyBox!.height + 1);
    });
  });
}

test.describe("F6, F8, #38 TASK-165 phone selection bar and Pen style", () => {
  test.use(phoneViewport);

  test("F6: phone Actions button matches Link fontSize, background, and height", async ({
    page,
  }) => {
    await blankBoard(page, true);
    await page.getByRole("button", { name: "Sticky", exact: true }).tap();
    await page.touchscreen.tap(195, 320);
    await page.keyboard.press("Escape");

    const stickyId = await page.evaluate(
      () => window.__blancoTest?.snapshot().nodes.find((n) => n.type === "core.sticky")?.id,
    );
    expect(stickyId).toBeTruthy();
    const stickyBox = await projectNode(page, stickyId!);
    await page.touchscreen.tap(stickyBox.centerX, stickyBox.centerY);

    const bar = page.getByRole("toolbar", { name: "Object actions" });
    const linkBtn = bar.getByRole("button", { name: "Link", exact: true });
    const actionsBtn = bar.getByRole("button", { name: "More selection actions", exact: true });
    await expect(linkBtn).toBeVisible();
    await expect(actionsBtn).toBeVisible();

    const readStyles = (el: HTMLElement) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        fontSize: s.fontSize,
        backgroundColor: s.backgroundColor,
        height: Math.round(r.height),
      };
    };
    const linkStyles = await linkBtn.evaluate(readStyles);
    const actionsStyles = await actionsBtn.evaluate(readStyles);
    expect(actionsStyles).toEqual(linkStyles);
  });

  test("F8 & #38: phone Pen style dialog semantics, Esc focus return, and single-row widths", async ({
    page,
  }) => {
    await blankBoard(page, true);
    await page
      .getByRole("toolbar", { name: "Phone tools" })
      .getByRole("button", { name: "More" })
      .tap();
    await page
      .getByRole("dialog", { name: "More tools" })
      .getByRole("button", { name: "Pen", exact: true })
      .tap();

    const trigger = page
      .getByRole("toolbar", { name: "Pen tools" })
      .getByRole("button", { name: "Pen style" });
    await expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");

    await trigger.tap();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    const dialog = page.getByRole("dialog", { name: "Pen style options" });
    await expect(dialog).toBeVisible();

    const panelBox = await dialog.boundingBox();
    expect(panelBox).not.toBeNull();
    expect(panelBox!.x).toBeGreaterThanOrEqual(0);
    expect(panelBox!.x + panelBox!.width).toBeLessThanOrEqual(390);

    const thinButton = dialog.getByRole("button", { name: "Thin", exact: true });
    const thinBox = await thinButton.boundingBox();
    const medBox = await dialog.getByRole("button", { name: "Medium", exact: true }).boundingBox();
    const thickBox = await dialog.getByRole("button", { name: "Thick", exact: true }).boundingBox();
    expect(thinBox).not.toBeNull();
    expect(medBox).not.toBeNull();
    expect(thickBox).not.toBeNull();
    expect(Math.abs(medBox!.y - thinBox!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(thickBox!.y - thinBox!.y)).toBeLessThanOrEqual(1);

    await thinButton.focus();
    await expect(thinButton).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
  });

  test("TASK-170: Esc closes phone Pen style panel before ending active search at 390x844", async ({
    page,
  }) => {
    await blankBoard(page, true);
    await page.evaluate(() => {
      window.__blancoTest!.execute("core.node.create", {
        type: "core.sticky",
        pose: { x: 40, y: 40, w: 180, h: 140, r: 0 },
        texts: { body: "Find me" },
      });
    });

    await page
      .getByRole("toolbar", { name: "Phone tools" })
      .getByRole("button", { name: "More" })
      .tap();
    await page
      .getByRole("dialog", { name: "More tools" })
      .getByRole("button", { name: "Pen", exact: true })
      .tap();

    await page.locator("[data-blanco-stage]").focus();
    await page.keyboard.press("/");
    const searchDialog = page.getByRole("dialog", { name: "Search board" });
    await searchDialog.getByRole("combobox", { name: "Search board" }).fill("Find me");
    await searchDialog
      .getByRole("listbox", { name: "Search results" })
      .getByRole("option", { name: /Find me/ })
      .tap();

    const searchResult = page.getByRole("region", { name: "Search result" });
    await expect(searchResult).toBeVisible();

    const trigger = page
      .getByRole("toolbar", { name: "Pen tools" })
      .getByRole("button", { name: "Pen style" });
    await trigger.tap();
    const penDialog = page.getByRole("dialog", { name: "Pen style options" });
    await expect(penDialog).toBeVisible();
    await trigger.focus();
    await expect(trigger).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(penDialog).toHaveCount(0);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(searchResult).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(searchResult).toHaveCount(0);
  });
});

test("F8 TASK-165: desktop Pen style Thin, Medium, Thick share one row at 1440x900", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);
  await page.getByRole("button", { name: "Pen", exact: true }).click();
  const trigger = page.locator('.blanco-dock [role="region"] button[aria-expanded]').first();
  await trigger.click();

  const panel = page.locator(".blanco-dock .blanco-pen-panel");
  await expect(panel).toBeVisible();
  const thinBox = await panel.getByRole("button", { name: "Thin", exact: true }).boundingBox();
  const medBox = await panel.getByRole("button", { name: "Medium", exact: true }).boundingBox();
  const thickBox = await panel.getByRole("button", { name: "Thick", exact: true }).boundingBox();
  expect(thinBox).not.toBeNull();
  expect(medBox).not.toBeNull();
  expect(thickBox).not.toBeNull();
  expect(Math.abs(medBox!.y - thinBox!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(thickBox!.y - thinBox!.y)).toBeLessThanOrEqual(1);
});

test("TASK-170: Esc ends active desktop search when focus is on the header Search button at 1440x900", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 40, y: 40, w: 180, h: 140, r: 0 },
      texts: { body: "Desktop find" },
    });
  });

  const searchButton = page.getByRole("button", { name: "Search", exact: true });
  await searchButton.click();
  const searchDialog = page.getByRole("dialog", { name: "Search board" });
  await searchDialog.getByRole("combobox", { name: "Search board" }).fill("Desktop find");
  await searchDialog
    .getByRole("listbox", { name: "Search results" })
    .getByRole("option", { name: /Desktop find/ })
    .click();

  const searchResult = page.getByRole("region", { name: "Search result" });
  await expect(searchResult).toBeVisible();
  await expect(searchButton).toHaveAttribute("aria-expanded", "true");
  await searchButton.focus();
  await expect(searchButton).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(searchResult).toHaveCount(0);
});

test("R5-L: desktop Escape closes Pen style before ending search", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      texts: { body: "Desktop pen" },
    });
  });
  await page.getByRole("button", { name: "Pen", exact: true }).click();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Search board" });
  await search.getByRole("combobox").fill("Desktop pen");
  await search.getByRole("option", { name: /Desktop pen/ }).click();
  const result = page.getByRole("region", { name: "Search result" });
  await expect(result).toBeVisible();
  const trigger = page.getByRole("button", { name: "Pen style", exact: true });
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "Pen style options" });
  await expect(panel).toBeVisible();
  await expect(trigger).toBeFocused();
  await page.screenshot({ path: info.outputPath("desktop-pen-search.png") });
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(result).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(result).toHaveCount(0);
});
