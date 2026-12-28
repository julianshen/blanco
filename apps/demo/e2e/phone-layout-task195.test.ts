import { expect, test, type Locator, type Page } from "@playwright/test";
import { size } from "@blanco/theme";
import { projectNode } from "./camera-projection.config";
import { phoneViewport, saveState } from "./demo-example.config";
import type {} from "../src/index";

test.use({ ...phoneViewport, viewport: { width: 393, height: 852 } });

async function selectSticky(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await expect(saveState(page)).toHaveText("Saved locally");
  await page.getByRole("button", { name: "Sticky", exact: true }).tap();
  await page.touchscreen.tap(195, 312);
  await page.keyboard.press("Escape");
  const id = await page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]?.id);
  if (!id) throw new Error("Missing sticky");
  const box = await projectNode(page, id);
  await page.touchscreen.tap(box.centerX, box.centerY);
  return page.getByRole("toolbar", { name: "Object actions" });
}

async function bounds(control: Locator) {
  const rect = await control.boundingBox();
  if (!rect) throw new Error("Missing layout box");
  return rect;
}

async function keyboard(page: Page, height?: number, offsetTop = 0) {
  await page.evaluate(
    ({ height, offsetTop }) => {
      const view = window.visualViewport;
      if (!view) throw new Error("Missing visual viewport");
      if (height === undefined) {
        Reflect.deleteProperty(view, "height");
        Reflect.deleteProperty(view, "offsetTop");
      } else {
        Object.defineProperties(view, {
          height: { configurable: true, value: height },
          offsetTop: { configurable: true, value: offsetTop },
        });
      }
      view.dispatchEvent(new Event("resize"));
      view.dispatchEvent(new Event("scroll"));
    },
    { height, offsetTop },
  );
}

for (const height of [852, 667]) {
  test(`R8-L: phone Size follows the keyboard at 393 × ${String(height)}`, async ({ page }) => {
    await page.setViewportSize({ width: 393, height });
    const actions = await selectSticky(page);
    await actions.getByRole("button", { name: "Size", exact: true }).tap();
    const dialog = page.getByRole("dialog", { name: "Position and size" });
    await expect(dialog.getByRole("heading")).toBeFocused();
    const original = await bounds(dialog);
    expect(original.y + original.height / 2).toBeCloseTo(height / 2, 0);
    const field = dialog.getByRole("spinbutton", { name: "W", exact: true });
    await field.tap();
    await field.fill("240");
    const bottom = height - 336;
    for (const top of [0, 90]) {
      await keyboard(page, bottom - top, top);
      await expect
        .poll(async () => {
          const box = await bounds(dialog);
          return Math.abs(box.y + box.height / 2 - (bottom + top) / 2);
        })
        .toBeLessThan(1);
      const box = await bounds(dialog);
      expect(box.y).toBeGreaterThanOrEqual(top);
      expect(box.y + box.height).toBeLessThanOrEqual(bottom);
      if (bottom - top < original.height) {
        expect(await dialog.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
      }
      for (const control of [
        field,
        dialog.getByRole("button", { name: "Apply" }),
        dialog.getByRole("button", { name: "Close" }),
      ]) {
        await control.scrollIntoViewIfNeeded();
        const rect = await bounds(control);
        expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(size["target.min"]);
        expect(rect.y).toBeGreaterThanOrEqual(box.y);
        expect(rect.y + rect.height).toBeLessThanOrEqual(box.y + box.height);
        await control.tap({ trial: true });
      }
      await expect(field).toBeFocused();
      await expect(field).toHaveValue("240");
    }
    await keyboard(page);
    await expect.poll(() => bounds(dialog)).toEqual(original);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("240");
  });
}

test("R8-L: Delete from More selection actions keeps the full stage and Undo above the dock", async ({
  page,
}) => {
  const actions = await selectSticky(page);
  const pane = page.locator(".demo-view");
  const root = pane.locator(".blanco-root");
  const stage = root.locator("[data-blanco-stage]");
  const original = await bounds(pane);
  expect(original.height).toBe(852);
  const fullBoard = async () => {
    expect(await bounds(pane)).toEqual(original);
    expect(await bounds(root)).toEqual(original);
    expect(await bounds(stage)).toEqual(original);
  };
  await fullBoard();
  await actions.getByRole("button", { name: "More selection actions" }).tap();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).tap();
  const notice = root.locator(".blanco-notification").filter({ hasText: "Deleted 1 object" });
  await expect(notice).toBeVisible();
  await fullBoard();
  const dock = await bounds(root.getByRole("toolbar", { name: "Phone tools" }));
  const undo = notice.getByRole("button", { name: "Undo", exact: true });
  for (const control of [notice, undo]) {
    const rect = await bounds(control);
    expect(rect.y).toBeGreaterThanOrEqual(original.y);
    expect(rect.y + rect.height).toBeLessThanOrEqual(dock.y);
    expect(rect.x).toBeGreaterThanOrEqual(original.x);
    expect(rect.x + rect.width).toBeLessThanOrEqual(original.x + original.width);
  }
  await undo.tap();
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  await fullBoard();
});
