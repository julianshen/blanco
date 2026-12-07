import { expect, test, type Locator } from "@playwright/test";
import { size } from "@blanco/theme";
import { canvas, loadBoard } from "./frames-panels-fixture.config";

async function bounds(item: Locator) {
  const rect = await item.boundingBox();
  if (!rect) throw new Error("Control is not visible");
  return rect;
}

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

test.describe("R-29 phone header", () => {
  test.use(phone);

  test("floats above the canvas with a truncated title and announced save dot", async ({
    page,
  }, info) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).tap();
    const header = page.locator("header.blanco-header");
    await header.getByRole("button", { name: "Untitled board" }).tap();
    const title = "Design review notes from the cross-functional accessibility workshop";
    const input = header.getByRole("textbox", { name: "Board title" });
    await input.fill(title);
    await input.press("Enter");
    const trigger = header.getByRole("button", { name: title, exact: true });
    await trigger.waitFor();
    await page.screenshot({ path: info.outputPath("phone-header.png") });
    const h = await bounds(header);
    const stage = await bounds(canvas(page));
    const inset = size.space["2"];
    expect(h.x).toBe(inset);
    expect(h.y).toBe(inset);
    expect(h.width).toBe(390 - 2 * inset);
    await expect(header).toHaveCSS("border-radius", `${String(size.radius.pill)}px`);
    expect(stage.y).toBeLessThan(h.y);
    expect(await header.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
    expect(await trigger.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(trigger).toHaveCSS("text-overflow", "ellipsis");
    const save = header.getByRole("status", { name: "Save state" });
    await expect(save).toHaveText("Saved locally");
    expect((await bounds(save)).width).toBe(size.space["2"]);
    expect(await save.evaluate((el) => getComputedStyle(el, "::before").width)).toBe("8px");
    await header.getByRole("button", { name: "Board outline", exact: true }).tap();
    await expect(page.getByRole("dialog", { name: "Board outline" })).toBeVisible();
  });

  test("Export is an accessible 44 px icon action that opens the output panel", async ({
    page,
  }, info) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).tap();
    const action = page.locator("header").getByRole("button", { name: "Export", exact: true });
    await action.waitFor();
    await page.screenshot({ path: info.outputPath("phone-export-action.png") });
    await expect(action.locator("svg")).toBeVisible();
    await expect(action.locator("span")).toBeHidden();
    const box = await bounds(action);
    expect(box.width).toBe(size["target.min"]);
    expect(box.height).toBe(size["target.min"]);
    await action.tap();
    await expect(page.getByRole("group", { name: "Export format" })).toBeVisible();
  });
});

test("R-29 tablet retains 44 px tools in a 52 px dock and pans past the 320 px inspector", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loadBoard(page);
  await page.screenshot({ path: info.outputPath("desktop-header.png") });
  await page.setViewportSize({ width: 768, height: 900 });
  const stage = canvas(page);
  const viewport = await bounds(stage);
  const before = await page.evaluate(() => window.__blancoTest!.camera());
  await page.mouse.click(
    viewport.x + 440 * before.zoom + before.offsetX,
    viewport.y + 375 * before.zoom + before.offsetY,
  );
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details" })
    .click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.waitFor();
  await page.screenshot({ path: info.outputPath("tablet-inspector.png") });
  const panel = await bounds(inspector);
  expect(panel.width).toBe(size["inspector.width"]);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const c = window.__blancoTest!.camera();
        return 550 * c.zoom + c.offsetX;
      }),
    )
    .toBeLessThanOrEqual(panel.x - viewport.x);
  expect((await page.evaluate(() => window.__blancoTest!.camera())).zoom).toBe(before.zoom);
  const dock = page.getByRole("toolbar", { name: "Board tools" });
  expect((await bounds(dock)).height).toBe(size["dock.heightTouch"]);
  for (const button of await dock.getByRole("button").all()) {
    const b = await bounds(button);
    expect(b.width).toBeGreaterThanOrEqual(size["target.min"]);
    expect(b.height).toBeGreaterThanOrEqual(size["target.min"]);
  }
  await page.getByRole("button", { name: "Board outline" }).click();
  await expect(inspector).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Board outline" })).toBeVisible();
});
