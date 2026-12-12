import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { openExample } from "./demo-example.config";
import { projectNode } from "./camera-projection.config";
test.use({ viewport: { width: 1440, height: 900 } });
const stage = (page: Page) => page.getByRole("region", { name: "Whiteboard" });
const map = (page: Page) => page.getByRole("application", { name: "Minimap" });
const camera = (page: Page) => page.evaluate(() => window.__blancoTest!.camera());
// A keyboard toggle updates the view before the board's IndexedDB settings transaction commits.
const savedMinimap = (page: Page): Promise<boolean | undefined> =>
  page.evaluate(
    () =>
      new Promise<boolean | undefined>((resolve, reject) => {
        const key = `grid:${window.__blancoTest!.snapshot().id}`;
        const open = indexedDB.open("blanco");
        open.onerror = () => {
          reject(new Error("Could not open board settings", { cause: open.error }));
        };
        open.onsuccess = () => {
          const db = open.result;
          const request = db.transaction("settings").objectStore("settings").get([key]);
          db.close();
          request.onerror = () => {
            reject(new Error("Could not read board settings", { cause: request.error }));
          };
          request.onsuccess = () => {
            const row = request.result as { value: { minimap?: boolean } } | undefined;
            resolve(row?.value.minimap);
          };
        };
      }),
  );

test("X-03: minimap choice survives reload, switches off in Fit and is absent on phone", async ({
  page,
}, info) => {
  await openExample(page, "ER tables");
  await expect(map(page)).toHaveCount(0);
  await stage(page).press("Shift+m");
  await expect(map(page)).toBeVisible();
  await page.screenshot({ path: info.outputPath("example-map.png") });
  await map(page).press("Shift+m");
  await expect(stage(page)).toBeFocused();
  await expect.poll(() => savedMinimap(page)).toBe(false);
  await stage(page).press("Shift+m");
  await expect.poll(() => savedMinimap(page)).toBe(true);
  await page.reload();
  await expect(map(page)).toBeVisible();
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  const toggle = page.getByRole("menuitemcheckbox", { name: "Minimap" });
  await expect(toggle).toBeChecked();
  await page.screenshot({ path: info.outputPath("zoom-menu.png") });
  await toggle.click();
  await expect(map(page)).toHaveCount(0);
  await stage(page).press("Control+k");
  await page.getByRole("combobox").fill("Minimap");
  await page.keyboard.press("Enter");
  await expect(map(page)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(map(page)).toHaveCount(0);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await expect(page.getByText("Fit board", { exact: true })).toBeVisible();
  await expect(page.getByText("Minimap", { exact: true })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("phone-view.png") });
});
test("X-03: minimap click centres an object, drag and keys pan, and the viewport tracks wheel pan", async ({
  page,
}, info) => {
  await openExample(page, "ER tables");
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      exact: true,
      pose: { x: 3500, y: 400, w: 160, h: 160 },
    });
  });
  const id = await page.evaluate(() => window.__blancoTest!.selection()[0]!);
  await stage(page).press("Shift+m");
  const mini = map(page);
  const live = mini.locator('[aria-live="polite"]');
  await expect(live).toBeEmpty();
  const view = mini.locator("[data-minimap-view]");
  await expect(mini.locator("canvas")).toBeVisible();
  const box = await view.boundingBox(),
    object = await projectNode(page, id);
  if (!box) throw Error("Missing viewport");
  const x = box.x + (box.width * (object.centerX - object.stage.x)) / object.stage.width;
  const y = box.y + (box.height * (object.centerY - object.stage.y)) / object.stage.height;
  const initial = await camera(page);
  await page.mouse.click(x, y);
  await expect
    .poll(async () =>
      Math.abs((await projectNode(page, id)).centerX - object.stage.x - object.stage.width / 2),
    )
    .toBeLessThan(30);
  expect(
    Math.abs((await projectNode(page, id)).centerY - object.stage.y - object.stage.height / 2),
  ).toBeLessThan(30);
  expect((await camera(page)).zoom).toBe(initial.zoom);
  const active = await view.boundingBox();
  if (!active) throw Error("Missing viewport");
  const centre = active.x + active.width / 2;
  await page.mouse.move(centre, active.y + active.height / 2);
  await page.mouse.down();
  const start = await camera(page);
  await page.mouse.move(centre - 12, active.y + active.height / 2, { steps: 5 });
  await expect.poll(async () => (await camera(page)).offsetX).toBeGreaterThan(start.offsetX);
  await page.mouse.up();
  const drag = await camera(page);
  await mini.press("ArrowRight");
  await expect.poll(async () => (await camera(page)).offsetX).toBeLessThan(drag.offsetX);
  const one = await camera(page);
  await mini.press("Shift+ArrowRight");
  await expect
    .poll(async () => (await camera(page)).offsetX)
    .toBeCloseTo(one.offsetX + 10 * (one.offsetX - drag.offsetX));
  await expect.poll(async () => live.textContent()).toBe(await mini.locator("[id]").innerText());
  const announced = await live.textContent();
  await mini.press("Escape");
  await expect(stage(page)).toBeFocused();
  const before = await view.boundingBox();
  await page.mouse.move(630, 420);
  await page.mouse.wheel(3100, 0);
  await expect.poll(() => view.boundingBox()).not.toEqual(before);
  await expect(live).toHaveText(announced ?? "");
  await expect(mini).not.toHaveAccessibleDescription(announced ?? "");
  await page.screenshot({ path: info.outputPath("outside-content.png") });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate((id) => window.__blancoTest!.snapshot().nodes.some((n) => n.id === id), id),
    )
    .toBe(false);
});

async function settings(page: Page) {
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await page.getByRole("menuitem", { name: "View", exact: true }).press("ArrowRight");
  return page.getByRole("menu", { name: "View", exact: true });
}
test("X-07: trackpad and mouse wheel modes preserve the pointer anchor and remember the choice", async ({
  page,
}, info) => {
  await openExample(page, "ER tables");
  const s = await stage(page).boundingBox();
  if (!s) throw Error("No canvas");
  const x = 400,
    y = 350;
  async function wheel(delta: number, key?: string) {
    await page.mouse.move(s!.x + x, s!.y + y);
    if (key) await page.keyboard.down(key);
    await page.mouse.wheel(0, delta);
    if (key) await page.keyboard.up(key);
  }
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeDisabled();
  const start = await camera(page);
  await wheel(100);
  await expect.poll(() => camera(page)).toMatchObject({ ...start, offsetY: start.offsetY - 100 });
  async function zoom(delta: number, key?: string) {
    const before = await camera(page);
    await wheel(delta, key);
    await expect.poll(async () => (await camera(page)).zoom).not.toBe(before.zoom);
    const after = await camera(page);
    expect((x - after.offsetX) / after.zoom).toBeCloseTo((x - before.offsetX) / before.zoom);
    expect((y - after.offsetY) / after.zoom).toBeCloseTo((y - before.offsetY) / before.zoom);
  }
  await zoom(-10, "Control");
  await zoom(-1.5, "Control");
  const menu = await settings(page);
  await expect(menu.getByRole("menuitemradio", { name: "Trackpad" })).toBeChecked();
  await menu.getByRole("menuitemradio", { name: "Mouse", exact: true }).click();
  await expect(undo).toBeDisabled();
  await page.reload();
  const persisted = await settings(page);
  await expect(persisted.getByRole("menuitemradio", { name: "Mouse", exact: true })).toBeChecked();
  await page.screenshot({ path: info.outputPath("settings.png") });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await zoom(-100);
  await zoom(12, "Control");
  const before = await camera(page);
  await wheel(100, "Shift");
  await expect.poll(() => camera(page)).toMatchObject({ ...before, offsetX: before.offsetX - 100 });
  const shifted = await camera(page);
  await wheel(100, "Control");
  await expect
    .poll(() => camera(page))
    .toMatchObject({ ...shifted, offsetY: shifted.offsetY - 100 });
  await expect(undo).toBeDisabled();
});

test("X-10: live resize and placement dimensions follow the gesture, announce on release and export ignores live previews", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(stage(page)).toBeVisible();
  const id = await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", {
      type: "core.rect",
      exact: true,
      pose: { x: 300, y: 300, w: 200, h: 100, r: 0 },
    });
    return b.selection()[0]!;
  });
  const readout = page.locator("[data-blanco-dimensions]");
  async function exportPng() {
    await page.getByRole("button", { name: "Export", exact: true }).press("Enter");
    await page
      .getByRole("group", { name: "Export format" })
      .getByRole("button", { name: "PNG", exact: true })
      .press("Enter");
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download", exact: true }).press("Enter");
    return readFile(await (await pending).path());
  }
  const reference = await exportPng();
  const b = await projectNode(page, id);
  await page.mouse.click(b.centerX, b.centerY);
  const corner = { x: b.x + b.width, y: b.y + b.height };
  const zoom = (await camera(page)).zoom;
  async function resize() {
    await page.mouse.move(corner.x, corner.y);
    await page.mouse.down();
    await page.mouse.move(corner.x + 40 * zoom, corner.y + 60 * zoom, { steps: 6 });
  }
  await resize();
  await expect(readout).toHaveText("240 × 160");
  await page.screenshot({ path: info.outputPath("resize.png") });
  expect((await exportPng()).equals(reference)).toBe(true);
  await page.mouse.up();
  await expect(readout).toHaveCount(0);
  // Start a fresh gesture to exercise the live announcement independently of dialog focus.
  const current = await projectNode(page, id);
  await page.mouse.click(current.centerX, current.centerY);
  await page.mouse.move(current.x + current.width, current.y + current.height);
  await page.mouse.down();
  await page.mouse.move(
    current.x + current.width + 20 * zoom,
    current.y + current.height + 20 * zoom,
    { steps: 5 },
  );
  const final = await readout.innerText();
  await page.mouse.up();
  await expect(page.getByRole("status", { name: "Object dimensions" })).toHaveText(
    "Resized to " + final,
  );
  await stage(page).press("r");
  await page.mouse.move(740, 410);
  await page.mouse.down();
  await page.mouse.move(860, 470, { steps: 5 });
  await expect(readout).toHaveText(
    String(Math.round(120 / zoom)) + " × " + String(Math.round(60 / zoom)),
  );
  await page.screenshot({ path: info.outputPath("create.png") });
  await page.mouse.up();
  await expect(readout).toHaveCount(0);
  await stage(page).press("n");
  await page.mouse.move(950, 490);
  await page.mouse.down();
  await page.mouse.move(1130, 670, { steps: 5 });
  await expect(readout).toHaveText(
    String(Math.round(180 / zoom)) + " × " + String(Math.round(180 / zoom)),
  );
  await page.mouse.up();
  await stage(page).press("Escape");
  const menu = await settings(page);
  await menu.getByRole("menuitemcheckbox", { name: "Show dimensions" }).click();
  await page.reload();
  const restored = await settings(page);
  await expect(
    restored.getByRole("menuitemcheckbox", { name: "Show dimensions" }),
  ).not.toBeChecked();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await stage(page).press("r");
  await page.mouse.move(740, 600);
  await page.mouse.down();
  await page.mouse.move(860, 660, { steps: 5 });
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.preview()?.marquee?.w))
    .toBeGreaterThan(0);
  await expect(readout).toHaveCount(0);
  await page.mouse.up();
});

test("X-03: Fit board keeps the lower corner of content above the open minimap", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(stage(page)).toBeVisible();
  const id = await page.evaluate(() => {
    const b = window.__blancoTest!;
    for (const [x, y] of [
      [0, 0],
      [1320, 760],
    ] as const)
      b.execute("core.node.create", {
        type: "core.rect",
        exact: true,
        pose: { x, y, w: 120, h: 100 },
      });
    return b.selection()[0]!;
  });
  await stage(page).press("Escape");
  await stage(page).press("Shift+m");
  const panel = await map(page).boundingBox();
  if (!panel) throw Error("Missing minimap");
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await page.getByRole("menuitem", { name: "Fit board", exact: true }).click();
  await expect
    .poll(async () => {
      const b = await projectNode(page, id);
      return b.y + b.height;
    })
    .toBeLessThanOrEqual(panel.y);
});

test.describe("high-density display", () => {
  test.use({ deviceScaleFactor: 2 });
  test("X-03: resizing the window updates the minimap at the same camera", async ({ page }) => {
    await openExample(page, "ER tables");
    await stage(page).press("Shift+m");
    const mini = map(page);
    await expect(mini.locator("canvas")).toHaveAttribute("width", "400");
    const cameraBefore = await camera(page);
    const view = mini.locator("[data-minimap-view]");
    const height = (await view.boundingBox())!.height;
    const description = await mini.locator("[id]").innerText();
    await page.setViewportSize({ width: 1440, height: 650 });
    await expect.poll(async () => (await view.boundingBox())?.height).toBeLessThan(height);
    await expect(mini).not.toHaveAccessibleDescription(description);
    expect(await camera(page)).toEqual(cameraBefore);
  });
});
