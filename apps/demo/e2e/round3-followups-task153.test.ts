import { expect, test } from "@playwright/test";

test.describe("phone pen", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("X-04: Pen style opens width and colour controls beside the preset row", async ({
    page,
  }, info) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).click();
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Pen", exact: true }).tap();
    const row = page.getByRole("toolbar", { name: "Pen tools" });
    await expect(row.getByRole("button", { name: "Pen: preset 3" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("phone-pen-style.png") });
    const style = row.getByRole("button", { name: "Pen style", exact: true });
    await expect(style).toHaveText("Pen style");
    await style.tap();
    await expect(row.getByRole("button", { name: "Thick", exact: true })).toBeVisible();
    await expect(row.getByRole("button", { name: "Red", exact: true })).toBeVisible();
  });
});
