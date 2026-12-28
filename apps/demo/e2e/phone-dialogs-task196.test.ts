import { expect, test, type Locator, type Page } from "@playwright/test";
import { phoneViewport, saveState } from "./demo-example.config";
import { launchSharedServer } from "./shared-server-process.test";
import type {} from "../src/index";

test.use({ ...phoneViewport, viewport: { width: 393, height: 852 } });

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

async function checkKeyboard(page: Page, field: Locator, value: string, height = 852) {
  const dialog = page.getByRole("dialog");
  const board = page.locator("[data-blanco-board]").filter({ has: dialog });
  const host = (await board.count()) ? await bounds(board) : { top: 0, bottom: height };
  await field.fill(value);
  const closed = await bounds(dialog);
  for (const top of [0, 90]) {
    const bottom = height - 336;
    await keyboard(page, bottom, top);
    await inside(dialog, { top: Math.max(top, host.top), bottom: Math.min(bottom, host.bottom) });
    await inside(field, await bounds(dialog));
    expect((await field.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(value);
    if (await dialog.getByRole("listbox").count()) {
      const list = dialog.getByRole("listbox");
      const active = list.getByRole("option", { selected: true });
      await inside(active, await bounds(list));
      await field.press(top ? "ArrowDown" : "ArrowUp");
      await inside(active, await bounds(list));
      await inside(active, await bounds(dialog));
      if (!top) {
        await field.fill("o");
        await inside(list.getByRole("option", { selected: true }), await bounds(list));
        await field.fill(value);
        await field.press("ArrowUp");
      }
    }
  }
  for (const button of await dialog.getByRole("button").all()) {
    await button.evaluate((el) => {
      el.scrollIntoView({ block: "center" });
    });
    await inside(button, await bounds(dialog));
    const box = await button.boundingBox();
    expect(Math.min(box?.height ?? 0, box?.width ?? 0)).toBeGreaterThanOrEqual(44);
  }
  await keyboard(page);
  await expect.poll(() => bounds(dialog)).toEqual(closed);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(value);
}

async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await expect(saveState(page)).toHaveText("Saved locally");
}

type Layout = "full board" | "lower pane" | "short host";

async function boardPane(page: Page, layout: Layout) {
  await blank(page);
  await page.evaluate(() => {
    for (let i = 0; i < 14; i++)
      window.__blancoTest!.execute("core.node.create", {
        type: "core.sticky",
        pose: { x: 115 + i * 200, y: 115, w: 160, h: 160, r: 0 },
      });
  });
  const split = layout === "lower pane";
  if (split) {
    await page.getByRole("button", { name: "Board actions", exact: true }).tap();
    await page.getByRole("menuitem", { name: "Split view", exact: true }).tap();
  }
  if (layout === "short host") {
    await page.locator(".demo-views").evaluate((host) => {
      host.style.width = "351px";
      host.style.height = "621px";
    });
  }
  return page.getByRole("region", { name: split ? "Right view" : "Left view", exact: true });
}

async function select(pane: Locator) {
  await pane.locator("[data-blanco-stage]").tap({ position: { x: 195, y: 195 } });
}

for (const layout of ["full board", "lower pane", "short host"] as const) {
  for (const picker of [false, true]) {
    test(`R8-M: Link to ${picker ? "object" : "URL"} on the ${layout}`, async ({ page }) => {
      const pane = await boardPane(page, layout);
      await select(pane);
      await pane.getByRole("button", { name: "More selection actions" }).tap();
      await page.getByRole("dialog").getByRole("button", { name: "Link…", exact: true }).tap();
      const dialog = page.getByRole("dialog", { name: "Link…" });
      if (picker) await dialog.getByRole("button", { name: "Link to object…" }).tap();
      const field = dialog.getByRole("textbox");
      await expect(field).toBeFocused();
      await checkKeyboard(page, field, picker ? "sticky" : "https://example.org/");
      if (picker) {
        await keyboard(page, 516, 60);
        const targets = dialog.locator(".blanco-link-targets");
        expect(await targets.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
        const last = targets.getByRole("button").last();
        await last.focus();
        await inside(last, await bounds(targets));
        await inside(last, await bounds(dialog));
        await keyboard(page, 490, 90);
        await inside(last, await bounds(targets));
        await inside(last, await bounds(dialog));
      }
    });
  }
  for (const height of layout === "full board" ? [852, 667] : [852]) {
    test(`R8-M: command palette on the ${layout} at ${String(height)}`, async ({ page }) => {
      await page.setViewportSize({ width: 393, height });
      const pane = await boardPane(page, layout);
      await pane.getByRole("button", { name: "Board actions", exact: true }).tap();
      await page.getByRole("menuitem", { name: "Command palette…" }).tap();
      const field = page.getByRole("combobox", { name: "Command palette" });
      await expect(field).toBeFocused();
      await checkKeyboard(page, field, "e", height);
    });
  }
}

test("R8-M: start page Rename", async ({ page }) => {
  await blank(page);
  await page.goBack();
  await page.getByRole("button", { name: "Rename", exact: true }).first().tap();
  const field = page.getByRole("textbox", { name: "Board name" });
  await expect(field).toBeFocused();
  await checkKeyboard(page, field, "A new name");
});

for (const height of [852, 667]) {
  test(`R8-M: shared Versions at ${String(height)}`, async ({ page, baseURL }) => {
    if (!baseURL) throw new Error("Missing preview URL");
    const service = await launchSharedServer({ previewOrigin: baseURL });
    try {
      await page.setViewportSize({ width: 393, height });
      await page.goto("/?server=" + encodeURIComponent(service.server));
      await page.getByLabel("Board title").fill("Keyboard");
      await page.getByRole("button", { name: "Create shared board" }).tap();
      await expect(saveState(page)).toHaveText("Synced");
      await page.getByRole("button", { name: "Board actions", exact: true }).tap();
      await page.getByRole("menuitem", { name: "Versions", exact: true }).tap();
      const dialog = page.getByRole("dialog", { name: "Versions" });
      await expect(dialog.getByRole("heading", { name: "Versions", exact: true })).toBeFocused();
      await expect(dialog.getByText("Loading versions…")).toHaveCount(0);
      await checkKeyboard(
        page,
        dialog.getByRole("textbox", { name: "Version name" }),
        "First draft",
        height,
      );
    } finally {
      await service.close();
    }
  });
}

async function scrollPastField(page: Page, field: Locator, bottom: number) {
  const dialog = page.getByRole("dialog");
  await keyboard(page, bottom);
  await inside(field, await bounds(dialog));
  const last = dialog.getByRole("button").last();
  await dialog.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await inside(last, await bounds(dialog));
  expect((await bounds(field)).bottom).toBeLessThan((await bounds(dialog)).top);
  await keyboard(page, bottom + 10);
  await inside(last, await bounds(dialog));
  await expect(field).toBeFocused();
}

test("R8-M: Size preserves a deliberate scroll to Close on a height change", async ({ page }) => {
  const pane = await boardPane(page, "lower pane");
  await select(pane);
  await pane.getByRole("button", { name: "Size", exact: true }).tap();
  const field = page.getByRole("spinbutton", { name: "W", exact: true });
  await field.fill("240");
  await scrollPastField(page, field, 516);
  await expect(field).toHaveValue("240");
});

test("R8-M: Rename preserves a deliberate scroll to Save name", async ({ page }) => {
  await blank(page);
  await page.goBack();
  await page.getByRole("button", { name: "Rename", exact: true }).first().tap();
  const field = page.getByRole("textbox", { name: "Board name" });
  await field.fill("Changed");
  await scrollPastField(page, field, 70);
  await expect(field).toHaveValue("Changed");
});

test("R8-M: Link preserves a deliberate scroll to Cancel", async ({ page }) => {
  const pane = await boardPane(page, "lower pane");
  await select(pane);
  await pane.getByRole("button", { name: "More selection actions" }).tap();
  await page.getByRole("dialog").getByRole("button", { name: "Link…", exact: true }).tap();
  const field = page.getByRole("dialog").getByRole("textbox");
  await field.fill("https://example.org/");
  await scrollPastField(page, field, 516);
});

async function openPalette(page: Page, pane: Locator) {
  await pane.getByRole("button", { name: "Board actions", exact: true }).tap();
  await page.getByRole("menuitem", { name: "Command palette…" }).tap();
  const field = page.getByRole("combobox", { name: "Command palette" });
  await expect(field).toBeFocused();
  return field;
}

for (const [edge, offset] of [
  [526, 0],
  [506, 0],
  [516, 8],
] as const) {
  test(`R8-M: palette keeps list scroll at edge ${String(edge)}, offset ${String(offset)}`, async ({
    page,
  }) => {
    const pane = await boardPane(page, "full board");
    const field = await openPalette(page, pane);
    const list = page.getByRole("listbox");
    const active = list.getByRole("option", { selected: true });
    await keyboard(page, 516);
    await list.evaluate((el) => {
      el.scrollTop = 600;
    });
    expect((await bounds(active)).bottom).toBeLessThan((await bounds(list)).top);
    await keyboard(page, edge, offset);
    expect(await list.evaluate((el) => el.scrollTop)).toBe(600);
    await expect(field).toBeFocused();
    await field.press("ArrowDown");
    await inside(active, await bounds(list));
  });
}

test("R8-M: palette keeps a visible active option in view as the keyboard opens", async ({
  page,
}) => {
  const pane = await boardPane(page, "full board");
  const field = await openPalette(page, pane);
  const list = page.getByRole("listbox");
  const active = list.getByRole("option", { selected: true });
  await field.press("ArrowUp");
  await inside(active, await bounds(list));
  await keyboard(page, 516);
  await inside(active, await bounds(list));
});

test("R8-M: Link keeps list scroll when the focused result is outside the list", async ({
  page,
}) => {
  const pane = await boardPane(page, "full board");
  await select(pane);
  await pane.getByRole("button", { name: "More selection actions" }).tap();
  await page.getByRole("dialog").getByRole("button", { name: "Link…", exact: true }).tap();
  const dialog = page.getByRole("dialog", { name: "Link…" });
  await dialog.getByRole("button", { name: "Link to object…" }).tap();
  await keyboard(page, 516);
  const list = dialog.locator(".blanco-link-targets");
  const first = list.getByRole("button").first();
  await first.focus();
  await list.evaluate((el) => {
    el.scrollTop = 80;
  });
  await inside(first, await bounds(dialog));
  expect((await bounds(first)).bottom).toBeLessThan((await bounds(list)).top);
  await keyboard(page, 506);
  await expect(first).toBeFocused();
  expect(await list.evaluate((el) => el.scrollTop)).toBe(80);
});

for (const edge of [516, 470]) {
  test(`R8-M: Link from palette reveals URL in the lower pane at ${String(edge)}`, async ({
    page,
  }) => {
    const pane = await boardPane(page, "lower pane");
    await select(pane);
    const field = await openPalette(page, pane);
    await field.fill("link");
    await keyboard(page, edge);
    await page.getByRole("option", { name: /^Link…/ }).tap();
    const dialog = page.getByRole("dialog", { name: "Link…" });
    const url = dialog.getByRole("textbox", { name: "URL" });
    await expect(url).toBeFocused();
    for (const bottom of [edge, edge + 1]) {
      if (bottom !== edge) await keyboard(page, bottom);
      const frame = await bounds(dialog);
      const input = await bounds(url);
      await inside(dialog, { top: 426.5, bottom });
      // At 470 the 43.5 px pane cannot hold the full 48 px input.
      const visible = Math.max(
        0,
        Math.min(input.bottom, frame.bottom) - Math.max(input.top, frame.top),
      );
      expect(visible).toBeGreaterThanOrEqual(Math.min(48, bottom - 426.5) - 0.5);
      await expect(url).toBeFocused();
    }
  });
}
