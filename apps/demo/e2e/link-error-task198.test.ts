import { expect, test, type Locator, type Page } from "@playwright/test";
import { phoneViewport, saveState } from "./demo-example.config";
import type {} from "../src/index";

async function keyboard(page: Page, bottom?: number, top = 0) {
  await page.evaluate(
    async ({ bottom, top }) => {
      const view = window.visualViewport;
      if (!view) throw new Error("Missing visual viewport");
      if (bottom === undefined) {
        Reflect.deleteProperty(view, "height");
        Reflect.deleteProperty(view, "offsetTop");
      } else {
        Object.defineProperties(view, {
          height: { configurable: true, value: bottom - top },
          offsetTop: { configurable: true, value: top },
        });
      }
      view.dispatchEvent(new Event("resize"));
      view.dispatchEvent(new Event("scroll"));
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            resolve();
          }),
        ),
      );
    },
    { bottom, top },
  );
}

async function bounds(control: Locator) {
  const rect = await control.boundingBox();
  if (!rect) throw new Error("Missing layout box");
  return { top: rect.y, bottom: rect.y + rect.height };
}

async function inside(control: Locator, area: { top: number; bottom: number }) {
  const box = await bounds(control);
  // The split boundary falls between device pixels.
  expect(box.top).toBeGreaterThanOrEqual(area.top - 0.5);
  expect(box.bottom).toBeLessThanOrEqual(area.bottom + 0.5);
}

const invalid = "not a url";
const reason = "Enter an http, https or mailto URL of up to 2,048 characters.";

async function openLink(page: Page, layout: "lower" | "full" | "desktop") {
  const desktop = layout === "desktop";
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 115, y: 115, w: 160, h: 160, r: 0 },
    });
  });
  if (layout === "lower") {
    await page.getByRole("button", { name: "Board actions", exact: true }).tap();
    await page.getByRole("menuitem", { name: "Split view", exact: true }).tap();
  }
  const pane = page.getByRole("region", { name: layout === "lower" ? "Right view" : "Left view" });
  const stage = pane.locator("[data-blanco-stage]");
  const position = { x: 195, y: 195 };
  if (desktop) {
    await stage.click({ position });
    await stage.press("Control+Alt+k");
  } else {
    await stage.tap({ position });
    await pane.getByRole("button", { name: "More selection actions" }).tap();
    await page.getByRole("dialog").getByRole("button", { name: "Link…", exact: true }).tap();
  }
  const dialog = page.getByRole("dialog", { name: "Link…" });
  const field = dialog.getByRole("textbox", { name: "URL" });
  await expect(field).toBeFocused();
  await field.fill(invalid);
  return { dialog, field, alert: dialog.getByRole("alert") };
}

type LinkView = Awaited<ReturnType<typeof openLink>>;

async function visibleReason({ dialog, field, alert }: LinkView) {
  await expect(alert).toHaveCount(1);
  await expect(alert).toHaveText(reason);
  const frame = await bounds(dialog);
  const message = await bounds(alert);
  const input = await bounds(field);
  await inside(alert, frame);
  expect(input.bottom).toBeGreaterThan(frame.top);
  expect(message.top - input.bottom).toBeGreaterThanOrEqual(0);
  expect(message.top - input.bottom).toBeLessThanOrEqual(8);
  if (message.bottom - input.top <= (await dialog.evaluate((el) => el.clientHeight)))
    await inside(field, frame);
  await expect(field).toHaveValue(invalid);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription(reason);
}

const scroll = (dialog: Locator) => dialog.evaluate((el) => el.scrollTop);

test.describe("R8-O phone", () => {
  test.use({ ...phoneViewport, viewport: { width: 393, height: 852 } });
  for (const method of ["Enter", "Save"]) {
    test(`lower pane via ${method} keeps the reason above the keyboard until typing`, async ({
      page,
    }) => {
      const view = await openLink(page, "lower");
      const { dialog, field, alert } = view;
      await keyboard(page, 516);
      expect(await dialog.evaluate((el) => el.clientHeight)).toBe(88);
      const focus = await dialog.evaluateHandle((el) => {
        const submitted = { target: document.activeElement };
        el.addEventListener(
          "submit",
          () => {
            submitted.target = document.activeElement;
          },
          { capture: true, once: true },
        );
        return submitted;
      });
      if (method === "Enter") await field.press("Enter");
      else await dialog.getByRole("button", { name: "Save", exact: true }).tap();
      await visibleReason(view);
      if (method === "Enter") await expect(field).toBeFocused();
      expect(await focus.evaluate(({ target }) => target === document.activeElement)).toBe(true);
      await keyboard(page);
      await visibleReason(view);
      await inside(field, await bounds(dialog));
      for (const [edge, top] of [
        [516, 90],
        [606, 90],
        [516, 0],
      ] as const) {
        await keyboard(page, edge, top);
        await inside(dialog, { top: 426.5, bottom: edge });
        await visibleReason(view);
        const before = await scroll(dialog);
        for (const step of [1, 2]) {
          await keyboard(page, edge, top);
          expect(await scroll(dialog), `viewport event ${String(step)}`).toBe(before);
        }
        expect(await focus.evaluate(({ target }) => target === document.activeElement)).toBe(true);
      }
      const frame = await bounds(dialog);
      await field.focus();
      await field.evaluate((el: HTMLInputElement) => {
        el.setSelectionRange(el.value.length, el.value.length);
      });
      await field.press("x");
      await expect(alert).toHaveCount(0);
      await expect(field).toHaveValue(invalid + "x");
      await expect(field).toHaveAttribute("aria-invalid", "false");
      await expect(field).toHaveAccessibleDescription("");
      await inside(field, frame);
      expect(await bounds(dialog)).toEqual(frame);
    });
  }

  test("scrolling to Cancel keeps the user's position until another submission", async ({
    page,
  }) => {
    const view = await openLink(page, "lower");
    await keyboard(page, 516);
    await view.field.press("Enter");
    await visibleReason(view);
    const cancel = view.dialog.getByRole("button", { name: "Cancel" });
    await cancel.evaluate((el) => {
      el.scrollIntoView({ block: "end" });
    });
    const before = await scroll(view.dialog);
    await inside(cancel, await bounds(view.dialog));
    expect((await bounds(view.alert)).bottom).toBeLessThan((await bounds(view.dialog)).top);
    await keyboard(page, 506, 90);
    expect(await scroll(view.dialog)).toBe(before);
    await expect(view.field).toBeFocused();
    await page.keyboard.press("Enter");
    await visibleReason(view);
  });

  test("full board places the reason directly below URL", async ({ page }) => {
    const view = await openLink(page, "full");
    await keyboard(page, 516);
    await view.field.press("Enter");
    await visibleReason(view);
    await expect(view.field).toBeFocused();
  });
});

test("R8-O desktop places the reason directly below URL", async ({ page }) => {
  const view = await openLink(page, "desktop");
  await view.field.press("Enter");
  await visibleReason(view);
  await expect(view.field).toBeFocused();
});
