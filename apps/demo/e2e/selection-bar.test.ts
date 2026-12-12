import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

async function blankBoard(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("heading", { name: "Untitled board" })).toBeVisible();
}

async function create(
  page: Page,
  type: string,
  pose: { x: number; y: number; w: number; h: number; r: number },
  texts: Record<string, string> = {},
  props: Record<string, string> = {},
): Promise<string> {
  const id = await page.evaluate(
    ({ type, pose, texts, props }) => {
      const hook = window.__blancoTest;
      if (!hook) throw new Error("Missing test hook");
      hook.execute("core.node.create", { type, pose, texts, props }, "host");
      return hook.snapshot().nodes.at(-1)?.id;
    },
    { type, pose, texts, props },
  );
  if (!id) throw new Error("Node was not created");
  return id;
}

async function select(page: Page, ids: readonly string[]): Promise<void> {
  await page.evaluate((selected) => {
    window.__blancoTest?.execute("core.select.set", { ids: [...selected] }, "host");
  }, ids);
}

function bar(page: Page) {
  return page.locator("[data-blanco-selection-bar]");
}

async function nodes(page: Page) {
  return (await page.evaluate(() => window.__blancoTest?.snapshot().nodes)) ?? [];
}

test("R-28, G-13: the bar follows the selection and flips near the top edge", async ({ page }) => {
  await blankBoard(page);
  const above = await create(
    page,
    "core.sticky",
    { x: 40, y: 320, w: 160, h: 160, r: 0 },
    { body: "Above" },
    { color: "yellow" },
  );
  await select(page, [above]);
  await expect(bar(page)).toBeVisible();
  await expect(bar(page)).not.toHaveAttribute("data-flipped", "");

  const nearTop = await create(
    page,
    "core.sticky",
    { x: 240, y: 0, w: 160, h: 160, r: 0 },
    { body: "Near top" },
    { color: "yellow" },
  );
  await select(page, [nearTop]);
  await expect(bar(page)).toHaveAttribute("data-flipped", "");
});

test("R-28: the bar avoids the dock and the top groups", async ({ page }) => {
  await blankBoard(page);
  const low = await create(
    page,
    "core.sticky",
    { x: 120, y: 700, w: 160, h: 160, r: 0 },
    { body: "Low" },
    { color: "yellow" },
  );
  await select(page, [low]);
  const barBox = await bar(page).boundingBox();
  const dockBox = await page.locator(".blanco-dock").boundingBox();
  if (!barBox || !dockBox) throw new Error("Missing bar or dock");
  expect(barBox.y + barBox.height).toBeLessThanOrEqual(dockBox.y + 1);

  const high = await create(
    page,
    "core.sticky",
    { x: 320, y: 0, w: 160, h: 160, r: 0 },
    { body: "High" },
    { color: "yellow" },
  );
  await select(page, [high]);
  const topBar = await bar(page).boundingBox();
  const header = await page.locator(".blanco-header-identity").boundingBox();
  if (!topBar || !header) throw new Error("Missing bar or header");
  expect(topBar.y).toBeGreaterThanOrEqual(header.y + header.height);
});

test("hard rule 6: the bar is absent during a drag and while editing text", async ({ page }) => {
  await blankBoard(page);
  const id = await create(
    page,
    "core.sticky",
    { x: 120, y: 300, w: 160, h: 160, r: 0 },
    { body: "Drag me" },
    { color: "yellow" },
  );
  await select(page, [id]);
  await expect(bar(page)).toBeVisible();

  await page.evaluate(() => {
    window.__blancoTest?.execute("core.tool.set", { tool: "demo.drag" }, "host");
  });
  const state = await page.evaluate(() => {
    const hook = window.__blancoTest;
    const node = hook?.snapshot().nodes.find((item) => item.type === "core.sticky");
    return { camera: hook?.camera(), node };
  });
  const stage = await page.locator("[data-blanco-stage]").boundingBox();
  if (!stage || !state.camera || !state.node) throw new Error("Missing drag geometry");
  const x =
    stage.x + state.node.pose.x * state.camera.zoom + state.camera.offsetX + state.node.pose.w / 2;
  const y =
    stage.y + state.node.pose.y * state.camera.zoom + state.camera.offsetY + state.node.pose.h / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y + 20, { steps: 3 });
  await expect(bar(page)).toHaveCount(0);
  await page.mouse.up();
  await expect(bar(page)).toBeVisible();

  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Edit text")).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(bar(page)).toBeVisible();
});

test("R-28, G-13: Fill on three stickies is one transaction and one undo restores each fill", async ({
  page,
}) => {
  await blankBoard(page);
  const ids = [
    await create(
      page,
      "core.sticky",
      { x: 40, y: 280, w: 160, h: 160, r: 0 },
      { body: "One" },
      { color: "yellow" },
    ),
    await create(
      page,
      "core.sticky",
      { x: 240, y: 280, w: 160, h: 160, r: 0 },
      { body: "Two" },
      { color: "yellow" },
    ),
    await create(
      page,
      "core.sticky",
      { x: 440, y: 280, w: 160, h: 160, r: 0 },
      { body: "Three" },
      { color: "purple" },
    ),
  ];
  await select(page, ids);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const before = await page.evaluate(() => window.__blancoTest?.writes());
  await bar(page).getByRole("button", { name: "Fill" }).click();
  await expect(page.getByText("Mixed", { exact: true })).toBeVisible();
  await page.getByRole("menuitem", { name: "Purple" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await expect
    .poll(async () => (await page.evaluate(() => window.__blancoTest?.writes())) ?? 0)
    .toBe((before ?? 0) + 1);
  expect((await nodes(page)).map((node) => node.props["color"])).toEqual([
    "purple",
    "purple",
    "purple",
  ]);

  await page.evaluate(() => {
    window.__blancoTest?.execute("core.history.undo", {}, "host");
  });
  await expect
    .poll(async () => (await nodes(page)).map((node) => node.props["color"]))
    .toEqual(["yellow", "yellow", "purple"]);
});

test("R-28, G-13: Move to frame moves the object without dragging", async ({ page }) => {
  await blankBoard(page);
  const section = await create(
    page,
    "core.section",
    { x: 0, y: 0, w: 800, h: 600, r: 0 },
    { title: "Review" },
  );
  const sticky = await create(
    page,
    "core.sticky",
    { x: 200, y: 200, w: 160, h: 160, r: 0 },
    { body: "Move me" },
    { color: "yellow" },
  );
  await select(page, [sticky]);
  await bar(page).getByRole("button", { name: "Selection actions" }).click();
  await page.getByRole("menuitem", { name: "Move to frame…", exact: true }).click();
  await page.getByRole("menuitem", { name: "Review" }).click();
  await expect
    .poll(async () => (await nodes(page)).find((node) => node.id === sticky)?.parentId)
    .toBe(section);
});

test("Q-04: Alt+Enter reaches the bar, arrows move, Escape returns to the canvas", async ({
  page,
}) => {
  await blankBoard(page);
  const id = await create(
    page,
    "core.sticky",
    { x: 120, y: 300, w: 160, h: 160, r: 0 },
    { body: "Keyboard" },
    { color: "yellow" },
  );
  await select(page, [id]);
  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("Alt+Enter");
  const fill = bar(page).getByRole("button", { name: "Fill" });
  await expect(fill).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(bar(page).getByRole("button", { name: "Edit selected text" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(bar(page).getByRole("button", { name: "Selection actions" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-blanco-stage]")).toBeFocused();
});

test("R-28, G-13: a multi-selection exposes Align", async ({ page }) => {
  await blankBoard(page);
  const ids = [
    await create(page, "core.sticky", { x: 40, y: 280, w: 160, h: 160, r: 0 }, { body: "A" }),
    await create(page, "core.sticky", { x: 240, y: 280, w: 160, h: 160, r: 0 }, { body: "B" }),
    await create(page, "core.sticky", { x: 440, y: 280, w: 160, h: 160, r: 0 }, { body: "C" }),
  ];
  await select(page, ids);
  await expect(bar(page).getByRole("button", { name: "Align" })).toBeVisible();
});
