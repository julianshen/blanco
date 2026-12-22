import { expect, test, type Page } from "@playwright/test";
import { size } from "@blanco/theme";
import { openExample, phoneViewport } from "./demo-example.config";
import type {} from "../src/index";

test.use(phoneViewport);

async function visualArea(page: Page, height?: number, top = 0): Promise<void> {
  await page.evaluate(
    ({ height, top }) => {
      const view = window.visualViewport;
      if (!view) throw new Error("Missing visual viewport");
      if (height === undefined) {
        Reflect.deleteProperty(view, "height");
        Reflect.deleteProperty(view, "offsetTop");
      } else {
        Object.defineProperty(view, "height", { configurable: true, value: height });
        Object.defineProperty(view, "offsetTop", { configurable: true, value: top });
      }
      view.dispatchEvent(new Event("resize"));
      view.dispatchEvent(new Event("scroll"));
    },
    { height, top },
  );
}

test("R-29 §5 Q-02: the sheet handle has a 36 by 4 mark and a touch target for stepping", async ({
  page,
}, info) => {
  await openExample(page, "Kanban task board", true);
  await page.getByRole("button", { name: "TR-46 Walking time", exact: true }).tap();
  const sheet = page.getByRole("dialog", { name: /Walking time/ });
  const up = sheet.getByRole("button", { name: "Expand sheet" });
  await page.screenshot({ path: info.outputPath("editor-peek-390.png") });
  await expect(sheet).toHaveAttribute("data-height", "peek");
  await expect(up.locator("span")).toHaveCSS("width", "36px");
  await expect(up.locator("span")).toHaveCSS("height", "4px");
  const bounds = await up.boundingBox();
  expect(bounds?.width).toBeGreaterThanOrEqual(size["target.min"]);
  expect(bounds?.height).toBeGreaterThanOrEqual(size["target.min"]);
  await up.tap();
  await expect(sheet).toHaveAttribute("data-height", "half");
  await up.press("Enter");
  await expect(sheet).toHaveAttribute("data-height", "full");
  await sheet.getByRole("button", { name: "Collapse sheet" }).tap();
  await expect(sheet).toHaveAttribute("data-height", "half");
});

test("R-29 §5: a short landscape card peeks until Details opens the full editor", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await openExample(page, "Kanban task board", true);
  await page.getByRole("button", { name: "TR-46 Walking time", exact: true }).tap();
  const sheet = page.getByRole("dialog", { name: /Walking time/ });
  const title = sheet.getByRole("textbox", { name: "Title", exact: true });
  await page.screenshot({ path: info.outputPath("editor-card-peek-844.png") });
  await expect(sheet).toHaveAttribute("data-height", "peek");
  await expect(title).toBeHidden();
  expect((await sheet.boundingBox())?.height).toBeLessThan(390);
  await page
    .getByRole("toolbar", { name: "Object actions" })
    .getByRole("button", { name: "Details", exact: true })
    .tap();
  await page.screenshot({ path: info.outputPath("editor-card-full-844.png") });
  await expect(sheet).toHaveAttribute("data-height", "full");
  await expect(title).toBeVisible();
  await expect.poll(async () => (await sheet.boundingBox())?.height).toBe(390);
});

test("R-29 §5: a short record editor scrolls its fields independently of Done", async ({
  page,
}, info) => {
  await openExample(page, "Kanban task board", true);
  await page.getByRole("button", { name: "TR-46 Walking time", exact: true }).tap();
  const sheet = page.getByRole("dialog", { name: /Walking time/ });
  await sheet.getByRole("button", { name: "Expand sheet" }).tap();
  await visualArea(page, 300);
  await expect.poll(async () => (await sheet.boundingBox())?.height).toBe(300);
  const body = sheet.locator(".blanco-phone-body");
  const done = sheet.getByRole("button", { name: "Done", exact: true });
  const before = await done.boundingBox();
  await body.hover();
  await page.mouse.wheel(0, 240);
  await page.screenshot({ path: info.outputPath("editor-scroll-390.png") });
  await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await done.boundingBox()).toEqual(before);
  const geometry = await sheet.boundingBox();
  expect(geometry?.y).toBe(0);
  expect(geometry?.height).toBe(300);
  await done.tap();
  await expect(sheet).toHaveCount(0);
});

test("R-29 §5 Q-05: a short editor follows the visual viewport and retains composition through dismissal and rotation", async ({
  page,
  context,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await page
    .getByRole("toolbar", { name: "Phone tools" })
    .getByRole("button", { name: "Sticky", exact: true })
    .tap();
  await page.touchscreen.tap(160, 165);
  const sheet = page.getByRole("dialog");
  const field = sheet.getByRole("textbox", { name: "body", exact: true });
  const done = sheet.getByRole("button", { name: "Done", exact: true });
  await expect(field).toBeFocused();
  const original = await field.elementHandle();
  const state = () =>
    page.evaluate(() => ({
      selection: window.__blancoTest!.selection(),
      zoom: window.__blancoTest!.camera().zoom,
    }));
  const before = await state();
  expect(before.selection).toHaveLength(1);
  const id = before.selection[0];
  const savedText = () =>
    page.evaluate(
      (id) => window.__blancoTest!.snapshot().nodes.find((n) => n.id === id)?.texts["body"] ?? "",
      id,
    );
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "草稿", selectionStart: 2, selectionEnd: 2 });
  await expect(field).toHaveValue("草稿");
  await visualArea(page, 480, 24);
  await expect.poll(async () => (await sheet.boundingBox())?.height).toBeLessThan(480);
  await visualArea(page, 479, 24);
  await page.screenshot({ path: info.outputPath("editor-short-390.png") });
  const checkViewport = async (top: number, height: number) => {
    await expect
      .configure({ soft: true, timeout: 1500 })
      .poll(async () => {
        const r = await sheet.boundingBox();
        return r && [Math.round(r.y), Math.round(r.height)];
      })
      .toEqual([top, height]);
    const footer = await done.boundingBox();
    expect.soft(footer && footer.y + footer.height).toBeLessThanOrEqual(top + height);
    expect.soft(footer && footer.y + footer.height).toBeGreaterThan(top + height - 20);
  };
  await checkViewport(24, 479);
  await visualArea(page);
  await expect(field).toHaveValue("草稿");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.screenshot({ path: info.outputPath("editor-rotated-844.png") });
  await checkViewport(0, 390);
  await expect(field).toBeFocused();
  expect(await original.evaluate((el) => el.isConnected && el === document.activeElement)).toBe(
    true,
  );
  expect(await state()).toEqual(before);
  expect(await savedText()).toBe("");
  await page.keyboard.insertText("草稿");
  await done.tap();
  await expect(sheet).toHaveCount(0);
  await expect.poll(savedText).toBe("草稿");
  expect(await state()).toEqual(before);
  await cdp.detach();
});
