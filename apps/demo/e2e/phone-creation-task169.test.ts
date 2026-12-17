import { expect, test, type Page } from "@playwright/test";
import { phoneViewport } from "./demo-example.config";
import { waitForCameraSettled } from "./camera-projection.config";
import { stationaryTouchEnd } from "./touch-drag";

test.use(phoneViewport);
const camera = (page: Page) => page.evaluate(() => window.__blancoTest!.camera());
const sheet = (page: Page) => page.locator(".blanco-phone-sheet");
async function swipe(page: Page, x: number, y: number, dx: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + dx, y: y + dy }],
    });
    await cdp.send("Input.dispatchTouchEvent", await stationaryTouchEnd());
  } finally {
    await cdp.detach();
  }
}
async function create(page: Page, action: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await page.getByRole("button", { name: action, exact: true }).tap();
  await waitForCameraSettled(page);
}
test("R5-I: changing the sticky colour preserves a manual pan", async ({ page }, info) => {
  await create(page, "Add a sticky");
  const initial = await camera(page);
  await swipe(page, 18, 140, 230, 25);
  await expect.poll(async () => (await camera(page)).offsetX).toBe(initial.offsetX + 230);
  const panned = await camera(page);
  const pink = sheet(page).getByRole("button", { name: "Pink", exact: true });
  await pink.tap();
  await expect(pink).toHaveAttribute("aria-pressed", "true");
  await waitForCameraSettled(page);
  await page.screenshot({ path: info.outputPath("colour-after-pan.png"), animations: "disabled" });
  expect(await camera(page)).toEqual(panned);
  expect(
    await sheet(page).evaluate((el) => el.style.getPropertyValue("--phone-creation-sheet-limit")),
  ).toBe("");
});
test("R5-I: Edit after panning an Add object selection opens an uncapped sheet", async ({
  page,
}) => {
  await create(page, "Add object");
  await expect(sheet(page)).toHaveCount(0);
  const initial = await camera(page);
  await swipe(page, 18, 180, 0, -95);
  await expect.poll(async () => (await camera(page)).offsetY).toBe(initial.offsetY - 95);
  const panned = await camera(page);
  await page
    .getByRole("toolbar", { name: "Object actions" })
    .getByRole("button", { name: "Edit", exact: true })
    .tap();
  await expect(sheet(page)).toBeVisible();
  await waitForCameraSettled(page);
  expect.soft(await camera(page)).toEqual(panned);
  expect(
    await sheet(page).evaluate((el) => el.style.getPropertyValue("--phone-creation-sheet-limit")),
  ).toBe("");
});
test("R5-I: re-opening Edit after explicitly closing the creation inspector preserves the pan", async ({
  page,
}) => {
  await create(page, "Add object");
  const edit = page
    .getByRole("toolbar", { name: "Object actions" })
    .getByRole("button", { name: "Edit", exact: true });
  await edit.tap();
  await sheet(page).getByRole("button", { name: "Close inspector" }).tap();
  await expect(sheet(page)).toHaveCount(0);
  const initial = await camera(page);
  await swipe(page, 18, 180, 210, 0);
  await expect.poll(async () => (await camera(page)).offsetX).toBe(initial.offsetX + 210);
  const panned = await camera(page);
  await edit.tap();
  await expect(sheet(page)).toBeVisible();
  await waitForCameraSettled(page);
  expect(await camera(page)).toEqual(panned);
});
test("R5-I: resizing the open phone sheet retires the creation cap", async ({ page }) => {
  await create(page, "Add a sticky");
  const dialog = sheet(page);
  const cap = () =>
    dialog.evaluate((el) => el.style.getPropertyValue("--phone-creation-sheet-limit"));
  await expect.poll(cap).not.toBe("");
  await page.setViewportSize({ width: 390, height: 644 });
  await expect.poll(cap).toBe("");
});
test("R5-I: swiping the new sticky sheet to full releases its creation cap", async ({ page }) => {
  await create(page, "Add a sticky");
  const dialog = sheet(page);
  await expect(dialog).toHaveAttribute("data-height", "half");
  const handle = await dialog.getByRole("button", { name: "Expand sheet" }).boundingBox();
  if (!handle) throw new Error("Missing sheet handle");
  await swipe(page, handle.x + handle.width / 2, handle.y + handle.height / 2, 0, -90);
  await expect(dialog).toHaveAttribute("data-height", "full");
  expect(
    await dialog.evaluate((el) => el.style.getPropertyValue("--phone-creation-sheet-limit")),
  ).toBe("");
});
test("R5-I Q-05: opening and scrolling the soft keyboard leaves the creation camera alone", async ({
  page,
}) => {
  await create(page, "Add a sticky");
  await sheet(page).getByRole("textbox", { name: "body" }).tap();
  const before = await camera(page);
  await page.evaluate(() => {
    const view = window.visualViewport!;
    Object.defineProperty(view, "height", { configurable: true, value: 440 });
    view.dispatchEvent(new Event("resize"));
    Object.defineProperty(view, "offsetTop", { configurable: true, value: 160 });
    view.dispatchEvent(new Event("scroll"));
  });
  await expect(page.locator(".blanco-phone")).toHaveAttribute("data-keyboard", "true");
  await waitForCameraSettled(page);
  expect(await camera(page)).toEqual(before);
});
