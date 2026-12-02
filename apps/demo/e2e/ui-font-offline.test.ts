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

test("R-27, ADR-02: offline reload keeps Chinese text in Noto Sans TC", async ({
  context,
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("status", { name: "Offline availability" })).toHaveText(
    "Ready offline",
  );
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("heading", { name: "Untitled board" })).toBeVisible();
  await renameBoard(page, chinese);
  const header = page.getByRole("heading", { name: chinese });
  await expect(header).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => hasNoto(page, chinese)).toBe(true);

  const url = page.url();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.clearBrowserCache");
  await context.setOffline(true);
  await page.close();

  const reopened = await context.newPage();
  const response = await reopened.goto(url);
  expect(response?.fromServiceWorker()).toBe(true);
  const reopenedHeader = reopened.getByRole("heading", { name: chinese });
  await expect(reopenedHeader).toBeVisible();
  await reopened.evaluate(() => document.fonts.ready);
  await expect.poll(() => hasNoto(reopened, chinese)).toBe(true);
  await expect.poll(() => fontFamily(reopenedHeader)).toContain("Noto Sans TC");
  expect(await loadedFamilies(reopened)).toContain("Noto Sans TC");
});
