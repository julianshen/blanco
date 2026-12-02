import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

async function blankBoard(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("heading", { name: "Untitled board" })).toBeVisible();
}

async function createSticky(
  page: Page,
  pose: { x: number; y: number; w: number; h: number; r: number },
  body: string,
  color: string,
): Promise<string> {
  const id = await page.evaluate(
    ({ pose, body, color }) => {
      const hook = window.__blancoTest;
      if (!hook) throw new Error("Missing test hook");
      hook.execute(
        "core.node.create",
        { type: "core.sticky", pose, texts: { body }, props: { color } },
        "host",
      );
      return hook.snapshot().nodes.at(-1)?.id;
    },
    { pose, body, color },
  );
  if (!id) throw new Error("Missing sticky");
  return id;
}

async function select(page: Page, ids: readonly string[]): Promise<void> {
  await page.evaluate((selected) => {
    window.__blancoTest?.execute("core.select.set", { ids: [...selected] }, "host");
  }, ids);
}

test("R-28, G-10, Q-02: the phone More tools sheet has one tool style and segmented View", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blankBoard(page);
  await page.getByRole("button", { name: "More" }).click();
  const entries = page.locator(".blanco-phone-menu .blanco-phone-tool");
  await expect(entries.first()).toBeVisible();
  expect(await entries.count()).toBeGreaterThan(5);
  for (const entry of await entries.all())
    expect(await entry.getAttribute("class")).toContain("blanco-phone-tool");

  const undo = page.getByRole("button", { name: /^Undo/ });
  await expect(undo).toHaveAttribute("aria-disabled", "true");
  expect(await undo.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
    "rgba(0, 0, 0, 0)",
  );
  await expect(
    page.getByRole("group", { name: "Grid" }).getByRole("button", { name: "Dots" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("switch", { name: "Snap to grid" })).toBeVisible();
});

test("R-28, G-10: the disabled desktop Redo has no fill and names its reason", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await blankBoard(page);
  const redo = page.getByRole("button", { name: /^Redo/ });
  await expect(redo).toHaveAttribute("aria-disabled", "true");
  expect(await redo.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
    "rgba(0, 0, 0, 0)",
  );
  const describedBy = await redo.getAttribute("aria-describedby");
  expect(
    await page.evaluate((id) => (id ? document.getElementById(id)?.textContent : ""), describedBy),
  ).toContain("Nothing to redo");
});

test("R-28, G-10: the Fill menu drops the repeated heading and keeps Mixed", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await blankBoard(page);
  const one = await createSticky(page, { x: 120, y: 300, w: 160, h: 160, r: 0 }, "One", "yellow");
  await select(page, [one]);
  const bar = page.locator("[data-blanco-selection-bar]");
  await bar.getByRole("button", { name: "Fill" }).click();
  await expect(page.locator(".blanco-selection-mixed")).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Yellow" })).toBeVisible();
  await page.keyboard.press("Escape");

  const ids = [
    one,
    await createSticky(page, { x: 320, y: 300, w: 160, h: 160, r: 0 }, "Two", "yellow"),
    await createSticky(page, { x: 520, y: 300, w: 160, h: 160, r: 0 }, "Three", "purple"),
  ];
  await select(page, ids);
  await bar.getByRole("button", { name: "Fill" }).click();
  await expect(page.getByText("Mixed", { exact: true })).toBeVisible();
});

test("R-28, G-10: the Kanban inspector does not repeat its card header heading", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.goto("/");
  await page.getByRole("button", { name: /Kanban task board/ }).click();
  await page.getByRole("button", { name: "TR-46 Walking time" }).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { name: "Card properties" })).toHaveCount(0);
  const list = page.getByRole("button", { name: "List view" });
  expect(await list.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
    "rgb(255, 255, 255)",
  );
});
