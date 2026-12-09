import { expect, test, type Locator, type Page } from "@playwright/test";

const chinese = "走路時間";

function fontFamily(locator: Locator): Promise<string> {
  return locator.evaluate((element) => getComputedStyle(element).fontFamily);
}

async function loadedFamilies(page: Page): Promise<readonly string[]> {
  return page.evaluate(() =>
    [...document.fonts]
      .filter((face) => face.status === "loaded")
      .map((face) => face.family.replaceAll('"', "")),
  );
}

async function hasNoto(page: Page, text: string): Promise<boolean> {
  return page.evaluate(async (sample) => {
    await document.fonts.load('14px "Noto Sans TC"', sample);
    return document.fonts.check('14px "Noto Sans TC"', sample);
  }, text);
}

async function renameBoard(page: Page, name: string): Promise<void> {
  await page.getByRole("link", { name: "Your boards" }).click();
  const item = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: "Untitled board" }) });
  await item.getByRole("button", { name: "Rename" }).click();
  await page.getByRole("textbox", { name: "Board name" }).fill(name);
  await page.getByRole("button", { name: "Save name" }).click();
  await page.getByRole("link", { name, exact: true }).click();
}

test("R-27, ADR-02: header and inspector use Inter and Chinese uses Noto Sans TC", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  const header = page.getByRole("heading", { name: "Untitled board" });
  await expect(header).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => fontFamily(header)).toContain("Inter");
  expect(await loadedFamilies(page)).toContain("Inter");

  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details" })
    .click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const body = inspector.getByLabel("body");
  await expect(body).toBeVisible();
  await expect.poll(() => fontFamily(body)).toContain("Inter");
  await body.fill(chinese);
  await expect.poll(() => hasNoto(page, chinese)).toBe(true);
  expect(await loadedFamilies(page)).toContain("Noto Sans TC");
});

test("R-27, ADR-02: a Chinese board title renders with Noto Sans TC", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("heading", { name: "Untitled board" })).toBeVisible();
  await renameBoard(page, chinese);
  const header = page.getByRole("heading", { name: chinese });
  await expect(header).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => hasNoto(page, chinese)).toBe(true);
  await expect.poll(() => fontFamily(header)).toContain("Noto Sans TC");
  expect(await loadedFamilies(page)).toContain("Noto Sans TC");
});
