import { expect, test, type Page } from "@playwright/test";
import { openExample } from "./demo-example.config";
import { projectNode } from "./camera-projection.config";
test.use({ viewport: { width: 1440, height: 900 } });
const stage = (page: Page) => page.getByRole("region", { name: "Whiteboard" });
const map = (page: Page) => page.getByRole("application", { name: "Minimap" });
const camera = (page: Page) => page.evaluate(() => window.__blancoTest!.camera());
test("X-03: minimap choice survives reload, switches off in Fit and is absent on phone", async ({
  page,
}, info) => {
  await openExample(page, "ER tables");
  await expect(map(page)).toHaveCount(0);
  await stage(page).press("Shift+m");
  await expect(map(page)).toBeVisible();
  await page.screenshot({ path: info.outputPath("example-map.png") });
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
  await mini.press("Escape");
  await expect(stage(page)).toBeFocused();
  const before = await view.boundingBox();
  await page.mouse.move(630, 420);
  await page.mouse.wheel(3100, 0);
  await expect.poll(() => view.boundingBox()).not.toEqual(before);
  await page.screenshot({ path: info.outputPath("outside-content.png") });
});
