import { expect, test, type Locator, type Page } from "@playwright/test";
import { phoneViewport, saveState } from "./demo-example.config";

const phone = { ...phoneViewport, viewport: { width: 393, height: 852 } };
const titleButton = (page: Page, name: string) =>
  page.locator(".blanco-header-title").getByRole("button", { name, exact: true });
const titleField = (page: Page) => page.getByRole("textbox", { name: "Board title" });

async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
}

async function selection(field: Locator) {
  return field.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]);
}

for (const layout of ["phone", "desktop"]) {
  test.describe(`R8-N ${layout}`, () => {
    test.use(layout === "phone" ? phone : { viewport: { width: 1280, height: 800 } });
    for (const place of ["header", "Rename"]) {
      test(`${place} selects once per opening and supports partial edits`, async ({ page }) => {
        await blank(page);
        const header = place === "header";
        if (!header) await page.goBack();
        const open = async (name: string) => {
          const button = header
            ? titleButton(page, name)
            : page.getByRole("button", { name: "Rename", exact: true }).first();
          if (layout === "phone") await button.tap();
          else await button.click();
          const field = header
            ? titleField(page)
            : page.getByRole("textbox", { name: "Board name" });
          await expect(field).toBeFocused();
          return field;
        };
        const field = await open("Untitled board");
        const initial = await selection(field);
        await page.keyboard.type("Trip");
        expect(await field.inputValue()).toBe("Trip");
        expect(initial).toEqual([0, 14]);
        if (header) await page.keyboard.press("Enter");
        else await page.getByRole("button", { name: "Save name" }).click();
        await expect(field).toHaveCount(0);

        const reopened = await open("Trip");
        expect(await selection(reopened)).toEqual([0, 4]);
        // Collapse the initial selection before placing the caret by touch.
        await page.keyboard.press("ArrowRight");
        if (layout === "phone") await reopened.tap();
        else await reopened.click();
        const [start, end] = await selection(reopened);
        expect(start).toEqual(end);
        await reopened.evaluate((el: HTMLInputElement) => {
          el.setSelectionRange(0, 0);
        });
        await page.evaluate(() => {
          const view = window.visualViewport;
          if (!view) throw new Error("Missing visual viewport");
          Object.defineProperty(view, "height", {
            configurable: true,
            value: window.innerHeight - 336,
          });
          view.dispatchEvent(new Event("resize"));
        });
        await page.keyboard.type("Road ");
        await expect(reopened).toHaveValue("Road Trip");
        expect(await selection(reopened)).toEqual([5, 5]);
      });
    }
  });
}
