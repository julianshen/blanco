import { expect, type Locator, type Page } from "@playwright/test";

export const phoneViewport = {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
} as const;

export const saveState = (page: Page): Locator => page.getByRole("status", { name: "Save state" });

export async function openExample(page: Page, name: string, phone = false): Promise<void> {
  await page.goto("/");
  const example = page.getByRole("region", { name: "Examples" }).getByRole("button", { name });
  if (phone) await example.tap();
  else await example.click();
  await expect(saveState(page)).toHaveText("Saved locally");
}
