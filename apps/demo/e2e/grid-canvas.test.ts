import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { readNativeFile } from "@blanco/export";
import type { HttpBodies } from "@blanco/model";
import { PNG } from "pngjs";
import type {} from "../src/index";
import { launchSharedServer } from "./shared-server-process.test";
import { identity, request, watchRoom } from "./shared-server-wire.test";

const grid = (page: Page) => page.locator("[data-blanco-stage] [data-blanco-grid]");
const major = (page: Page) => page.locator("[data-blanco-stage] [data-blanco-grid-major]");
const stage = (page: Page) => page.locator("[data-blanco-stage]");
const save = (page: Page) => page.getByRole("status", { name: "Save state" });

const origin = (page: Page, layer = grid(page)) =>
  layer.evaluate((element) => {
    const canvas = element.closest("[data-blanco-stage]")?.getBoundingClientRect();
    if (!canvas) throw new Error("Missing canvas bounds");
    const tile = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const gap = parseFloat(style.backgroundSize);
    const wrap = (value: number): number => ((value % gap) + gap) % gap;
    return [
      wrap(tile.left - canvas.left + parseFloat(style.backgroundPositionX) + gap / 2),
      wrap(tile.top - canvas.top + parseFloat(style.backgroundPositionY) + gap / 2),
    ];
  });

async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(save(page)).toHaveText("Saved locally");
}

async function viewMenu(page: Page) {
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await page.getByRole("menuitem", { name: "View", exact: true }).press("ArrowRight");
  return page.getByRole("menu", { name: "View", exact: true });
}

async function mode(page: Page, name: "Dots" | "Lines" | "None") {
  await (await viewMenu(page)).getByRole("menuitemradio", { name, exact: true }).click();
  await expect(grid(page)).toHaveAttribute("data-blanco-grid", name.toLowerCase());
}

async function seed(page: Page) {
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 160, y: 160, w: 100, h: 80 },
      texts: { body: "Grid reference" },
    });
  });
  await expect.poll(() => note(page)).toMatchObject({ pose: { x: 160, y: 160 } });
  await expect(save(page)).toHaveText("Saved locally");
}

const note = (page: Page) =>
  page.evaluate(() =>
    window.__blancoTest?.snapshot().nodes.find(({ type }) => type === "core.sticky"),
  );
const writes = (page: Page) => page.evaluate(() => window.__blancoTest?.writes());

async function download(page: Page, name: string, includeGrid = false) {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const option = page.getByRole("switch", { name: "Include grid" });
  await expect(option).not.toBeChecked();
  if (includeGrid) await option.click();
  await page.getByRole("button", { name, exact: true }).click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const filePath = await file.path();
  if (!filePath) throw new Error("Missing download");
  return readFile(filePath);
}

test("R-28 G-06 G-08: the origin-anchored grid thins on zoom, hides in Present and restores", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await blank(page);
  await seed(page);
  await expect(grid(page)).toHaveAttribute("data-blanco-grid", "dots");
  await expect(grid(page)).toHaveCSS("background-size", "16px 16px");
  await page.screenshot({ path: info.outputPath("grid-dots-1100.png") });
  const menu = await viewMenu(page);
  await expect(menu.getByRole("menuitemradio", { name: "Dots" })).toBeChecked();
  await page.screenshot({ path: info.outputPath("grid-view-menu-1100.png") });
  await menu.getByRole("menuitemradio", { name: "Lines" }).click();
  await expect(grid(page)).toHaveAttribute("data-blanco-grid", "lines");
  await expect(major(page)).toHaveCSS("background-size", "64px 64px");
  await expect(grid(page)).toHaveCSS("background-image", /rgb\(236, 235, 242\)/u);
  await expect(major(page)).toHaveCSS("background-image", /rgb\(224, 222, 233\)/u);
  await expect.poll(() => origin(page)).toEqual([0, 0]);
  await page.screenshot({ path: info.outputPath("grid-lines-1100.png") });
  await mode(page, "None");
  await expect(grid(page)).toHaveCSS("background-image", "none");
  await page.screenshot({ path: info.outputPath("grid-none-1100.png") });
  await mode(page, "Lines");

  await page.evaluate(() => {
    window.__blancoTest?.execute("core.view.pan", { dx: 53, dy: -21 });
  });
  await expect.poll(() => origin(page)).toEqual([5, 11]);
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.view.zoom", { factor: 0.8, at: { x: 0, y: 0 } });
  });
  await expect(grid(page)).toHaveCSS("background-size", "12.8px 12.8px");
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.view.zoom", { factor: 0.625, at: { x: 0, y: 0 } });
  });
  await expect(page.getByLabel("Zoom level")).toHaveText("50%");
  await expect(grid(page)).toHaveCSS("background-size", "16px 16px");
  await expect.poll(() => note(page)).toMatchObject({ pose: { x: 160, y: 160 } });
  await page.screenshot({ path: info.outputPath("grid-lines-50-1100.png") });

  await page.evaluate(() => {
    window.__blancoTest?.execute("core.node.create", {
      type: "core.section",
      pose: { x: 96, y: 96, w: 400, h: 350 },
      texts: { title: "Overview" },
    });
  });
  await page.getByRole("button", { name: "Board outline" }).click();
  await page
    .getByRole("dialog", { name: "Board outline" })
    .getByRole("button", { name: "Present", exact: true })
    .click();
  await expect(grid(page)).toHaveAttribute("data-blanco-grid", "none");
  await page
    .getByRole("region", { name: "Present sections" })
    .getByRole("button", { name: "Exit", exact: true })
    .click();
  await expect(grid(page)).toHaveAttribute("data-blanco-grid", "lines");
  await expect(page.getByLabel("Zoom level")).toHaveText("50%");

  await page.evaluate(() => {
    window.__blancoTest?.execute("core.view.zoom", { factor: 256, at: { x: 0, y: 0 } });
  });
  await expect(grid(page)).toHaveCSS("background-size", "2048px 2048px");
  const bounds = await stage(page).boundingBox();
  await expect.poll(() => grid(page).boundingBox()).toEqual(bounds);
  await expect(major(page)).toHaveCSS("transform", "none");
  await expect.poll(() => major(page).boundingBox()).toEqual(bounds);
  const expectedPhase = () =>
    page.evaluate(() => {
      const { offsetX, offsetY, zoom } = window.__blancoTest!.camera();
      const gap = Math.max(16 * zoom, 16) * 4;
      return [offsetX, offsetY].map((v) => ((v % gap) + gap) % gap);
    });
  await expect.poll(() => origin(page, major(page))).toEqual(await expectedPhase());
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.view.zoom", { factor: 1 / 128, at: { x: 0, y: 0 } });
  });
  await expect(major(page)).not.toHaveCSS("transform", "none");
  await expect.poll(() => origin(page, major(page))).toEqual(await expectedPhase());
});

test("R-28 G-07 hard rules 6 and 12: drag preview, inspector coordinates and nudge agree", async ({
  page,
}) => {
  await blank(page);
  await seed(page);
  const base = (await writes(page)) ?? 0;
  await (await viewMenu(page)).getByRole("menuitemcheckbox", { name: "Snap to grid" }).click();
  const area = await stage(page).boundingBox();
  if (!area) throw new Error("Missing canvas");
  await page.mouse.move(area.x + 190, area.y + 180);
  await page.mouse.down();
  await page.mouse.move(area.x + 215, area.y + 193, { steps: 4 });
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.preview()?.nodes[0]?.pose))
    .toMatchObject({ x: 192, y: 176 });
  expect(await writes(page)).toBe(base);
  await page.mouse.up();
  await expect.poll(() => note(page)).toMatchObject({ pose: { x: 192, y: 176 } });
  await expect.poll(() => writes(page)).toBe(base + 1);

  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details" })
    .click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Position and size" }).click();
  await inspector.getByLabel("X", { exact: true }).fill("235");
  await inspector.getByLabel("Y", { exact: true }).fill("111");
  await inspector.getByRole("button", { name: "Apply", exact: true }).click();
  await expect.poll(() => note(page)).toMatchObject({ pose: { x: 240, y: 112 } });
  await expect.poll(() => writes(page)).toBe(base + 2);

  await page.mouse.click(area.x + 270, area.y + 147);
  await expect(stage(page)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => note(page)).toMatchObject({ pose: { x: 240, y: 128 } });
  await expect.poll(() => writes(page)).toBe(base + 3);
});

test("R-28 G-06 G-08 hard rule 3: local preference reloads by board and is absent from the native file", async ({
  page,
}) => {
  await blank(page);
  await seed(page);
  const first = page.url();
  const before = await writes(page);
  await mode(page, "Lines");
  await (await viewMenu(page)).getByRole("menuitemcheckbox", { name: "Snap to grid" }).click();
  expect(await writes(page)).toBe(before);
  expect(await page.evaluate(() => window.__blancoTest?.snapshot())).not.toHaveProperty("grid");

  const saved = readNativeFile(await download(page, "Editable file (.blanco)"));
  expect(saved).toMatchObject({ ok: true });
  if (!saved.ok) throw new Error(saved.problem.message);
  expect(saved.value.scene).not.toHaveProperty("grid");
  expect(saved.value.scene).not.toHaveProperty("snap");
  await blank(page);
  expect(page.url()).not.toBe(first);
  await expect(grid(page)).toHaveAttribute("data-blanco-grid", "dots");
  await expect(
    (await viewMenu(page)).getByRole("menuitemcheckbox", { name: "Snap to grid" }),
  ).not.toBeChecked();
  await page.goto(first);
  await expect(grid(page)).toHaveAttribute("data-blanco-grid", "lines");
  await expect(
    (await viewMenu(page)).getByRole("menuitemcheckbox", { name: "Snap to grid" }),
  ).toBeChecked();
});

test("R-28 G-08: SVG and PNG include a grid only after explicit opt-in", async ({ page }) => {
  await blank(page);
  await seed(page);
  await mode(page, "Lines");
  const plainSvg = await download(page, "SVG");
  expect(plainSvg.toString()).not.toContain("blanco-grid");
  const griddedSvg = await download(page, "SVG", true);
  expect(griddedSvg.toString()).toContain('fill="url(#blanco-grid)"');
  expect(griddedSvg.toString()).toContain('fill="url(#blanco-grid-major)"');
  const plainPng = PNG.sync.read(await download(page, "PNG"));
  const gridPng = PNG.sync.read(await download(page, "PNG", true));
  expect([gridPng.width, gridPng.height]).toEqual([plainPng.width, plainPng.height]);
  expect(plainPng.data[3]).toBe(0);
  expect(gridPng.data[3]).toBe(255);
});

test("R-28 G-06 G-07: phone View controls change independently", async ({
  browser,
  baseURL,
}, info) => {
  if (!baseURL) throw new Error("Missing demo base URL");
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    await blank(page);
    await page
      .getByRole("toolbar", { name: "Phone tools" })
      .getByRole("button", { name: "More", exact: true })
      .tap();
    const view = page
      .getByRole("dialog", { name: "More tools" })
      .getByRole("region", { name: "View" });
    const snap = view.getByRole("switch", { name: "Snap to grid" });
    await expect(snap).not.toBeChecked();
    await view.getByRole("button", { name: "Lines", exact: true }).tap();
    await expect(view.getByRole("button", { name: "Lines", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(grid(page)).toHaveAttribute("data-blanco-grid", "lines");
    await expect(snap).not.toBeChecked();
    await snap.tap();
    await expect(snap).toBeChecked();
    await expect(grid(page)).toHaveAttribute("data-blanco-grid", "lines");
    await page.screenshot({ path: info.outputPath("grid-phone-view.png") });
  } finally {
    await page.close();
  }
});

test("R-28 G-06 hard rule 3: shared grid stays with one person and sends no document edit", async ({
  browser,
}) => {
  const service = await launchSharedServer();
  const context = await browser.newContext();
  try {
    const { token } = await identity(service.server, "ian");
    const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
      token,
      key: "task117-grid-fixture",
      body: { title: "Shared grid test" },
    });
    await service.stop();
    await service.provisionMembers(boardId);
    await service.start();
    const ian = await context.newPage();
    const yuki = await context.newPage();
    const wire = await watchRoom(ian);
    const route = `${service.origin}/?shared=1&room=${encodeURIComponent(boardId)}`;
    await ian.goto(`${route}&identity=ian`);
    await expect(save(ian)).toHaveText("Synced");
    await mode(ian, "Lines");
    await expect(save(ian)).toHaveText("Synced");
    expect(wire.sent.some(({ t }) => t === "submit")).toBe(false);
    await yuki.goto(`${route}&identity=yuki`);
    await expect(save(yuki)).toHaveText("Synced");
    await expect(grid(yuki)).toHaveAttribute("data-blanco-grid", "dots");
    await ian.reload();
    await expect(grid(ian)).toHaveAttribute("data-blanco-grid", "lines");
  } finally {
    await context.close();
    await service.close();
  }
});
