import { expect, test } from "@playwright/test";
import { breakpoint, color, size, type as typography } from "@blanco/theme";

const focusColor =
  "rgb(" +
  [1, 3, 5].map((at) => Number.parseInt(color["focus.ring"].slice(at, at + 2), 16)).join(", ") +
  ")";

for (const phone of [false, true]) {
  const width = phone ? breakpoint.phone.verifyAt[1] : breakpoint.desktop.verifyAt[0];
  test(`R5-M Q-02: shared form controls at ${String(width)} px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: phone ? 844 : 900 });
    await page.goto("/?shared=1");
    const select = page.getByRole("combobox", { name: "Demo identity" });
    const title = page.getByRole("textbox", { name: "Board title" });
    const create = page.getByRole("button", { name: "Create shared board" });
    await expect(select).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(select).toBeFocused();
    await expect(select).toHaveCSS("outline-style", "solid");
    await expect(select).toHaveCSS("outline-width", String(size["selection.outline"]) + "px");
    await expect(select).toHaveCSS("outline-color", focusColor);
    await create.hover();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.screenshot({ path: info.outputPath(`shared-form-${String(width)}.png`) });
    for (const control of [select, title, create]) {
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      if (phone) {
        expect(box!.height).toBeGreaterThanOrEqual(size["target.min"]);
        await expect(control).toHaveCSS("font-size", `${String(typography["input.phone"].size)}px`);
      } else {
        expect(box!.height).toBe(size["target.desktop"]);
      }
    }
    if (phone) {
      const link = page.getByRole("link", { name: "Your boards" });
      const linkBox = await link.boundingBox();
      expect(linkBox?.width).toBeGreaterThanOrEqual(size["target.min"]);
      expect(linkBox?.height).toBeGreaterThanOrEqual(size["target.min"]);
    }
  });
}

test("R5-O: Create shared board hover only applies when enabled", async ({ page }) => {
  await page.goto("/?shared=1");
  const title = page.getByRole("textbox", { name: "Board title" });
  const create = page.getByRole("button", { name: "Create shared board" });
  await expect(create).toBeDisabled();
  const disabledResting = await create.evaluate((el) => getComputedStyle(el).backgroundColor);
  await create.hover();
  expect(await create.evaluate((el) => el.matches(":hover"))).toBe(true);
  await expect(create).toHaveCSS("background-color", disabledResting);

  await page.mouse.move(0, 0);
  await title.fill("Hover check");
  await expect(create).toBeEnabled();
  const enabledResting = await create.evaluate((el) => getComputedStyle(el).backgroundColor);
  await create.hover();
  expect(await create.evaluate((el) => el.matches(":hover"))).toBe(true);
  const enabledHover = await create.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(enabledHover).not.toBe(enabledResting);
});
