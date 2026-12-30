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

test.describe("R8-N leaving the phone header", () => {
  test.use(phone);

  for (const action of [
    "canvas",
    "Board actions",
    "Board outline",
    "empty",
    "unchanged",
    "Escape",
    "Enter",
  ]) {
    test(`${action} keeps focus at the destination and persists only an accepted edit`, async ({
      page,
    }) => {
      await blank(page);
      const writes = await page.evaluateHandle(() => {
        const descriptor = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, "put");
        if (!descriptor) throw new Error("Missing board write method");
        const put = descriptor.value as typeof IDBObjectStore.prototype.put;
        const names: string[] = [];
        IDBObjectStore.prototype.put = function (...args) {
          const board = args[0] as { title?: string };
          if (this.name === "boards" && board.title !== undefined) names.push(board.title);
          return put.apply(this, args);
        };
        return names;
      });
      await titleButton(page, "Untitled board").tap();
      const field = titleField(page);
      await expect(field).toBeFocused();
      if (action === "empty") await page.keyboard.press("Backspace");
      else if (action !== "unchanged") await page.keyboard.type("Trip");

      const key = action === "Enter" || action === "Escape";
      if (key) await page.keyboard.press(action);
      else if (action.startsWith("Board"))
        await page.getByRole("button", { name: action, exact: true }).tap();
      else await page.touchscreen.tap(190, 315);

      const saved = !["empty", "unchanged", "Escape"].includes(action);
      const name = saved ? "Trip" : "Untitled board";
      // Board outline hides the header from the accessibility tree.
      await expect(page.locator(".blanco-header-title input")).toHaveCount(0);
      await expect(page.locator(".blanco-header-title button")).toHaveText(name);
      if (key) await expect(titleButton(page, name)).toBeFocused();
      else if (action === "Board actions") await expect(page.getByRole("menu")).toBeFocused();
      else if (action === "Board outline")
        await expect(page.getByRole("dialog").locator("h2")).toBeFocused();
      else await expect(page.locator('[aria-label="Whiteboard"]')).toBeFocused();

      expect(await writes.jsonValue()).toEqual(saved ? ["Trip"] : []);
      await page.reload();
      await expect(titleButton(page, name)).toBeVisible();
    });
  }
});
