import { navigationWorkspace } from "./navigation-workspace.config";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";
import { openExample, phoneViewport } from "./demo-example.config";

const panel = (page: Page) => page.getByRole("dialog", { name: "Search board" });
const field = (page: Page) => panel(page).getByRole("combobox", { name: "Search board" });
const results = (page: Page) => panel(page).getByRole("listbox", { name: "Search results" });

async function view(page: Page) {
  return page.evaluate(() => ({
    camera: window.__blancoTest?.camera(),
    selection: window.__blancoTest?.selection(),
  }));
}

async function centred(page: Page) {
  await expect.poll(() => page.evaluate(() => window.__blancoTest?.selection())).toEqual(["TR-46"]);
  await expect
    .poll(async () =>
      page.evaluate(
        ({ centerX, centerY }) => {
          const hook = window.__blancoTest;
          const stage = document.querySelector("[data-blanco-stage]");
          const nodes = hook?.snapshot().nodes;
          const card = nodes?.find(({ id }) => id === "TR-46");
          const column = nodes?.find(({ id }) => id === card?.parentId);
          const board = nodes?.find(({ id }) => id === column?.parentId);
          if (!hook || !stage || !card || !column || !board) return undefined;
          const camera = hook.camera();
          return {
            x:
              (card.pose.x + column.pose.x + board.pose.x + card.pose.w / 2) * camera.zoom +
              camera.offsetX -
              centerX,
            y:
              (card.pose.y + column.pose.y + board.pose.y + card.pose.h / 2) * camera.zoom +
              camera.offsetY -
              centerY,
          };
        },
        await navigationWorkspace(page),
      ),
    )
    .toEqual({ x: expect.closeTo(0, 3), y: expect.closeTo(0, 3) });
}

async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .include(".blanco-search-panel")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(result.violations).toEqual([]);
}

test("TASK-84 E-06: desktop search focuses a card and restores the exact prior view", async ({
  page,
}, info) => {
  await openExample(page, "Kanban task board");
  const header = page.locator("header.blanco-header");
  const search = header.getByRole("button", { name: "Search", exact: true });
  await page.keyboard.press("Tab");
  await expect(header.getByRole("link", { name: "Your boards" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(header.getByRole("button", { name: "Board outline" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(header.getByRole("heading").getByRole("button")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(header.getByRole("button", { name: "Board actions" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(search).toBeFocused();
  const title = await header.getByRole("heading").boundingBox();
  const trigger = await search.boundingBox();
  if (!title || !trigger) throw new Error("The header was not laid out");
  expect(trigger.x).toBeGreaterThan(title.x + title.width - 1);
  const original = page.getByRole("button", { name: "TR-41 Offline route map", exact: true });
  await original.click();
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.view.pan", { dx: 73, dy: -29 });
  });
  const before = await view(page);
  await expect(page.getByRole("button", { name: "Search", exact: true })).toBeVisible({
    timeout: 5_000,
  });
  await original.press("/");
  await expect(field(page)).toBeFocused();
  await field(page).fill("WALKING TIME");
  const count = panel(page).getByRole("status");
  await expect(count).toHaveText("1 result");
  await expect(count).toHaveAttribute("aria-live", "polite");
  const found = results(page).getByRole("option", { name: /Walking time.*Kanban card.*Backlog/u });
  await expect(found).toBeVisible();
  await axe(page);
  await page.screenshot({ path: info.outputPath("desktop-search.png"), animations: "disabled" });
  await field(page).press("ArrowDown");
  await expect(field(page)).toBeFocused();
  await expect(found).toHaveAttribute("aria-selected", "true");
  const activeId = await found.getAttribute("id");
  if (!activeId) throw new Error("Search result is missing its active-descendant ID");
  await expect(field(page)).toHaveAttribute("aria-activedescendant", activeId);
  await field(page).press("Enter");
  await expect(page.getByText("Section: Backlog", { exact: true })).toBeVisible();
  await centred(page);
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.view.pan", { dx: -97, dy: 35 });
  });
  await page.getByRole("button", { name: "Back", exact: true }).click();
  expect(await view(page)).toEqual(before);
  await expect(original).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Search", exact: true }).click();
  await field(page).fill("tr-46");
  await expect(results(page).getByRole("option", { name: /Walking time/u })).toHaveCount(1);
  await field(page).fill("cafe focus probe");
  await expect(
    panel(page).getByText("Nothing on this board matches.", { exact: true }),
  ).toBeVisible();
  const input = await field(page).elementHandle();
  await field(page).dispatchEvent("compositionstart", { data: "e" });
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.node.create", {
      type: "core.sticky",
      texts: { body: "Café focus probe" },
    });
  });
  await expect(results(page).getByRole("option", { name: /Café focus probe/u })).toBeVisible();
  expect(
    await input.evaluate((element) => document.activeElement === element && element.isConnected),
  ).toBe(true);
  await expect(field(page)).toHaveValue("cafe focus probe");
  await field(page).press("Enter");
  await expect(field(page)).toBeFocused();
  await field(page).dispatchEvent("compositionend", { data: "e" });
});

test("TASK-84 E-06 Q-02: phone More opens the search sheet and Back restores the diagram", async ({
  browser,
  baseURL,
}, info) => {
  if (!baseURL) throw new Error("Playwright baseURL is required");
  const context = await browser.newContext({ ...phoneViewport, baseURL });
  const phone = await context.newPage();
  try {
    await openExample(phone, "Kanban task board", true);
    const priorCard = phone.getByRole("button", { name: "TR-41 Offline route map", exact: true });
    await priorCard.tap();
    const priorSheet = phone.getByRole("dialog", { name: /Offline route map/u });
    await expect(priorSheet).toBeVisible();
    const before = await view(phone);
    await phone.getByRole("button", { name: "More", exact: true }).tap();
    await phone
      .getByRole("dialog", { name: "More" })
      .getByRole("button", { name: "Search", exact: true })
      .tap();
    await field(phone).fill("walking");
    const row = results(phone).getByRole("option", { name: /Walking time/u });
    await expect(row).toBeVisible();
    const rowBox = await row.boundingBox();
    expect(rowBox?.height).toBeGreaterThanOrEqual(44);
    expect(rowBox?.width).toBeGreaterThanOrEqual(44);
    const sheet = await panel(phone).boundingBox();
    if (!sheet) throw new Error("Search sheet not laid out");
    expect(sheet.y + sheet.height).toBeGreaterThan(740);
    await axe(phone);
    await phone.screenshot({ path: info.outputPath("phone-search.png"), animations: "disabled" });
    await row.tap();
    await expect(phone.getByText("Section: Backlog", { exact: true })).toBeVisible();
    await centred(phone);
    await expect(priorSheet).toHaveCount(0);
    const back = phone.getByRole("button", { name: "Back", exact: true });
    expect((await back.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await back.tap();
    expect(await view(phone)).toEqual(before);
    await expect(priorCard).toHaveAttribute("aria-pressed", "true");
    await expect(priorSheet).toBeVisible();
    await expect(
      phone.getByRole("button", { name: "TR-46 Walking time", exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
