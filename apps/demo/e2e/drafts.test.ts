import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type {} from "./drafts-page";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function open(page: Page) {
  await page.goto("/e2e/drafts.html");
  const alice = page.getByRole("region", { name: "Alice view" });
  await expect(alice.getByRole("status", { name: "Save state" })).toHaveText("Synced");
  return alice;
}

async function openCardDetails(board: Locator) {
  await board.getByRole("button", { name: "Select card" }).click();
  await board.getByRole("button", { name: "More selection actions" }).click();
  await board.getByRole("button", { name: "Details", exact: true }).click();
}

test("C-05: a rejected edit is copyable after reload and discard clears the draft", async ({
  context,
  page,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const alice = await open(page);
  await page.evaluate(() => {
    window.__drafts?.deny();
  });
  await openCardDetails(alice);
  const title = alice.getByRole("textbox", { name: "title", exact: true });
  await title.fill("Keep this title");
  await title.press("Tab");
  const banner = alice.getByRole("alert");
  await expect(banner).toContainText("Walking time");
  await expect(banner).toContainText("RULE_VIOLATION");
  await expect(page.getByRole("region", { name: "Bob view" }).getByRole("alert")).toHaveCount(0);
  await page.reload();
  await expect(banner).toContainText("RULE_VIOLATION");
  await banner.getByRole("button", { name: "Review" }).click();
  const dialog = alice.getByRole("dialog", { name: "Drafts" });
  await expect(dialog.getByRole("textbox", { name: "title" })).toHaveValue("Keep this title");
  await expect(dialog.locator("time")).toHaveText("now");
  const isolatedAt = await dialog.locator("time").getAttribute("datetime");
  if (!isolatedAt) throw new Error("Missing isolation timestamp");
  expect(Math.abs(Date.now() - Date.parse(isolatedAt))).toBeLessThan(60_000);
  const dimensions = await banner
    .getByRole("button")
    .or(dialog.getByRole("button"))
    .evaluateAll((elements) =>
      elements.map((element) => {
        const { width, height } = element.getBoundingClientRect();
        return { width, height };
      }),
    );
  expect(dimensions.length).toBeGreaterThanOrEqual(6);
  for (const { width, height } of dimensions) {
    expect(width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
  }
  const axe = new AxeBuilder({ page })
    .include("[data-blanco-drafts]")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]);
  expect((await axe.analyze()).violations).toEqual([]);
  await dialog.getByRole("button", { name: "Copy" }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe("Keep this title");
  await dialog.getByRole("button", { name: "Discard" }).click();
  await expect(dialog.getByText("No drafts")).toBeVisible();
  await expect(banner).toHaveCount(0);
  expect(await page.evaluate(() => window.__drafts?.scene().nodes[0]?.texts["title"])).toBe(
    "Walking time",
  );
});

test("C-05: a remote deletion keeps the same focused phone input with copyable text", async ({
  context,
  page,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const alice = await open(page);
  await openCardDetails(alice);
  const title = alice.getByRole("textbox", { name: "title", exact: true });
  const input = await title.elementHandle();
  await title.evaluate((element) => {
    if (!(element instanceof HTMLTextAreaElement)) throw new Error("Expected title textarea");
    element.focus();
    element.value = "Unsaved title";
    element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    window.__drafts?.remove();
  });
  await expect(alice.getByText("Deleted", { exact: true })).toBeVisible();
  await expect(title).toBeFocused();
  expect(await input.evaluate((element) => element === document.activeElement)).toBe(true);
  await expect(title).toHaveValue("Unsaved title");
  await expect(title).not.toBeEditable();
  await alice.getByRole("button", { name: "Copy", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe("Unsaved title");
  expect(await page.evaluate(() => window.__drafts?.scene().nodes)).toEqual([]);
  expect(await page.evaluate(() => window.__drafts?.sent())).toBe(0);
});

test("C-05: a restored epoch isolates pending work without retransmitting the draft", async ({
  page,
}) => {
  const alice = await open(page);
  await page.evaluate(() => {
    window.__drafts?.delay();
  });
  await openCardDetails(alice);
  const title = alice.getByRole("textbox", { name: "title", exact: true });
  await title.fill("Old epoch text");
  await title.press("Tab");
  await expect.poll(() => page.evaluate(() => window.__drafts?.sent())).toBeGreaterThan(0);
  await page.evaluate(() => {
    window.__drafts?.restore();
  });
  const banner = alice.getByRole("alert");
  await expect(banner).toContainText("A version was restored");
  await expect(banner).toContainText("STALE_EPOCH");
  await banner.getByRole("button", { name: "Review" }).click();
  await expect(
    alice.getByRole("dialog", { name: "Drafts" }).getByRole("textbox", { name: "title" }),
  ).toHaveValue("Old epoch text");
  await expect(
    page.getByRole("region", { name: "Bob view" }).getByRole("heading", { name: "Restored" }),
  ).toBeVisible();
  expect(await page.evaluate(() => window.__drafts?.resent())).toEqual([]);
  expect(await page.evaluate(() => window.__drafts?.accepted())).toBe(0);
});
