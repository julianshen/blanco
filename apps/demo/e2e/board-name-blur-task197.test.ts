import { expect, test, type Page } from "@playwright/test";
import { phoneViewport, saveState } from "./demo-example.config";

const original = "Untitled board";
const title = (page: Page) => page.locator(".blanco-header-title input");

async function edit(page: Page, change: "changed" | "unchanged" | "empty", failFirst = false) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  const writes = await page.evaluateHandle((fail) => {
    const descriptor = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, "put");
    if (!descriptor) throw new Error("Missing board write method");
    const put = descriptor.value as typeof IDBObjectStore.prototype.put;
    const names: string[] = [];
    IDBObjectStore.prototype.put = function (...args) {
      const board = args[0] as { title?: string };
      const request = put.apply(this, args);
      if (this.name === "boards" && board.title !== undefined) {
        names.push(board.title);
        if (fail && names.length === 1) this.transaction.abort();
      }
      return request;
    };
    return names;
  }, failFirst);
  await page.getByRole("button", { name: original, exact: true }).tap();
  await expect(title(page)).toBeFocused();
  if (change === "changed") await page.keyboard.type("Trip");
  if (change === "empty") await page.keyboard.press("Backspace");
  return writes;
}

async function dismissKeyboard(page: Page) {
  expect(
    await title(page).evaluate((input) => {
      input.blur();
      return document.hasFocus();
    }),
  ).toBe(true);
  await expect(title(page)).not.toBeFocused();
  await expect(title(page)).toBeEditable();
}

for (const layout of ["phone", "desktop"]) {
  test.describe(`R8-N bare blur on ${layout}`, () => {
    test.use(
      layout === "phone"
        ? { ...phoneViewport, viewport: { width: 393, height: 852 } }
        : { viewport: { width: 1280, height: 800 }, hasTouch: true },
    );
    for (const change of ["changed", "unchanged", "empty"] as const) {
      for (const destination of ["canvas", "Board actions"]) {
        test(`${change} then tap ${destination}`, async ({ page }) => {
          const writes = await edit(page, change);
          await dismissKeyboard(page);
          expect(await writes.jsonValue()).toEqual([]);
          const canvas = destination === "canvas";
          if (canvas) await page.touchscreen.tap(190, 315);
          else await page.getByRole("button", { name: destination, exact: true }).tap();
          const focus = canvas ? page.locator('[aria-label="Whiteboard"]') : page.getByRole("menu");
          await expect(focus).toBeFocused();
          const name = change === "changed" ? "Trip" : original;
          await expect(title(page)).toHaveCount(0);
          await expect(focus).toBeFocused();
          expect(await writes.jsonValue()).toEqual(change === "changed" ? ["Trip"] : []);
          await page.reload();
          await expect(page.locator(".blanco-header-title button")).toHaveText(name);
        });
      }
    }

    test("bare blur and window return keep the draft until focus moves elsewhere", async ({
      page,
    }) => {
      const writes = await edit(page, "changed");
      await dismissKeyboard(page);
      await page.evaluate(() => {
        window.dispatchEvent(new Event("blur"));
        window.dispatchEvent(new Event("focus"));
      });
      await expect(title(page)).toHaveValue("Trip");
      await expect(title(page)).toHaveAttribute("data-blanco-pending-text", "true");
      expect(await writes.jsonValue()).toEqual([]);
      const outline = page.getByRole("button", { name: "Board outline", exact: true });
      await outline.focus();
      await expect(title(page)).toHaveCount(0);
      await expect(outline).toBeFocused();
      expect(await writes.jsonValue()).toEqual(["Trip"]);
    });
  });
}

test.describe("R8-N outside press without moving focus", () => {
  test.use({ ...phoneViewport, viewport: { width: 393, height: 852 } });
  test("a trusted press after bare blur tries once and keeps a failed draft for retry", async ({
    page,
  }) => {
    const writes = await edit(page, "changed", true);
    await dismissKeyboard(page);
    await page.evaluate(() => {
      const button = document.createElement("button");
      button.textContent = "Keep focus";
      button.style.cssText = "position:fixed;left:10px;top:200px;z-index:9999";
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
      });
      document.body.append(button);
    });
    const outside = page.getByRole("button", { name: "Keep focus" });
    await outside.dispatchEvent("pointerdown");
    await expect(title(page)).toBeEditable();
    expect(await writes.jsonValue()).toEqual([]);
    await outside.tap();
    await expect(title(page)).toHaveAttribute("aria-invalid", "true");
    await expect(title(page)).toHaveAttribute("data-blanco-pending-text", "true");
    await expect(title(page)).toHaveValue("Trip");
    await expect(title(page)).not.toBeFocused();
    expect(await writes.jsonValue()).toEqual(["Trip"]);
    await title(page).press("Enter");
    await expect(title(page)).toHaveCount(0);
    expect(await writes.jsonValue()).toEqual(["Trip", "Trip"]);
  });
});
