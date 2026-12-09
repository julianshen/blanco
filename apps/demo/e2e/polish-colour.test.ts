import { expect, test, type Locator, type Page } from "@playwright/test";
import { color } from "@blanco/theme";
import type {} from "../src/index";
import { phoneViewport, saveState } from "./demo-example.config";

const desktop = { viewport: { width: 1440, height: 900 } };
const names = [
  "Yellow",
  "Purple",
  "Green",
  "Orange",
  "Pink",
  "Coral",
  "Blue",
  "Teal",
  "Lime",
  "Violet",
  "Grey",
  "Custom",
];
const swatch = (page: Page, name: string) =>
  page
    .getByRole("button", { name, exact: true })
    .or(page.getByRole("menuitem", { name, exact: true }));
const fill = (page: Page) =>
  page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Fill", exact: true });
const hex = (page: Page) => page.getByRole("textbox", { name: "Hex colour" });
const savedColour = (page: Page) =>
  page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]?.props["color"]);

async function blankSticky(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 90, y: 190, w: 160, h: 160, r: 0 },
      props: { color: "yellow" },
      texts: { body: "Choose a colour" },
    });
  });
  await expect(saveState(page)).toHaveText("Saved locally");
  return page.url();
}

async function stickyCenter(
  page: Page,
): Promise<{ readonly x: number; readonly y: number } | null> {
  return page.evaluate(() => {
    const node = window.__blancoTest?.snapshot().nodes[0];
    const stage = document.querySelector("[data-blanco-stage]");
    const cam = window.__blancoTest?.camera();
    const shapes = document.querySelectorAll("[data-blanco-stage] .konvajs-content canvas")[0];
    if (!node || !stage || !cam || !(shapes instanceof HTMLCanvasElement)) return null;
    const box = stage.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0 || shapes.width <= 0 || shapes.height <= 0) return null;
    const x = (node.pose.x + node.pose.w / 2) * cam.zoom + cam.offsetX;
    const y = (node.pose.y + node.pose.h / 2) * cam.zoom + cam.offsetY;
    const dpr = shapes.width / box.width;
    const px = shapes
      .getContext("2d")
      ?.getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data;
    // Wait until Konva has painted the sticky at the projected coordinates (index is populated).
    if (!px || (px[3] ?? 0) <= 200) return null;
    return { x, y };
  });
}

async function settledStickyCenter(
  page: Page,
): Promise<{ readonly x: number; readonly y: number }> {
  let pt = { x: 0, y: 0 };
  await expect
    .poll(async () => {
      const first = await stickyCenter(page);
      if (!first) return false;
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => {
              resolve();
            });
          }),
      );
      const second = await stickyCenter(page);
      if (first.x !== second?.x || first.y !== second.y) return false;
      pt = second;
      return true;
    })
    .toBe(true);
  return pt;
}

async function openPalette(page: Page, phone: boolean) {
  if (phone) {
    const pt = await settledStickyCenter(page);
    await page.getByRole("region", { name: "Whiteboard", exact: true }).tap({ position: pt });
    await page
      .getByRole("toolbar", { name: "Object actions" })
      .getByRole("button", { name: /^(Edit|Fill|Colour)$/ })
      .first()
      .tap();
  } else await fill(page).click();
}

async function bounds(control: Locator) {
  const box = await control.boundingBox();
  if (!box) throw new Error("Colour control is hidden");
  return box;
}

function rgb(value: string) {
  return (
    "rgb(" +
    (value.match(/[a-f\d]{2}/giu) ?? []).map((byte) => Number.parseInt(byte, 16)).join(", ") +
    ")"
  );
}

for (const phone of [false, true]) {
  const surface = phone ? "phone" : "desktop";
  test.describe(surface, () => {
    test.use(phone ? phoneViewport : desktop);
    test("N17 R-29: named header, contrast check and six swatches per row", async ({
      page,
    }, info) => {
      await blankSticky(page);
      await openPalette(page, phone);
      const yellow = swatch(page, "Yellow");
      await expect(yellow).toBeVisible();
      await page.screenshot({ path: info.outputPath(`colour-grid-${surface}.png`) });
      const header = page.locator(".blanco-color-picker").getByText("Yellow", { exact: true });
      await expect(header).toHaveCSS("text-transform", "none");
      const controls = await Promise.all(names.map((name) => bounds(swatch(page, name))));
      const first = controls[0]!;
      const cell = phone ? 44 : 32;
      expect((await bounds(header)).y + (await bounds(header)).height).toBeLessThanOrEqual(first.y);
      if (!phone) {
        const surface = page
          .getByRole("menu", { name: "Fill", exact: true })
          .or(page.getByRole("dialog", { name: "Fill", exact: true }));
        expect((await bounds(surface)).width).toBe(240);
      }
      for (const [index, box] of controls.entries()) {
        expect([box.width, box.height]).toEqual([cell, cell]);
        expect(box.x).toBe(controls[index % 6]!.x);
        expect(box.y).toBe(controls[index < 6 ? 0 : 6]!.y);
        if (index % 6) expect(box.x).toBeGreaterThan(controls[index - 1]!.x);
      }
      expect(controls[6]!.y).toBeGreaterThan(first.y);
      const circle = yellow.locator(".blanco-color-circle");
      const diameter = phone ? 28 : 24;
      expect((await bounds(circle)).width).toBe(diameter);
      expect((await bounds(circle)).height).toBe(diameter);
      await expect(circle).toHaveCSS("background-color", rgb(color["sticky.yellow"]));
      await expect(circle).toHaveCSS("outline-color", rgb(color["action.primary"]));
      await expect(circle).toHaveCSS("outline-style", "solid");
      const check = circle.locator("svg");
      await expect(check).toBeVisible();
      await expect(check).toHaveCSS("color", rgb(color["text.primary"]));
      await expect(swatch(page, "Custom").locator("svg")).toBeVisible();
      await yellow.press("ArrowDown");
      await expect(swatch(page, "Blue")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect.poll(() => savedColour(page)).toBe("blue");
    });

    test("N18 R-29: custom starts at selection, hue and saturation round-trip, cancel preserves fill", async ({
      page,
    }, info) => {
      await blankSticky(page);
      await openPalette(page, phone);
      await swatch(page, "Custom").click();
      const input = hex(page);
      await expect(input).toBeVisible();
      await page.screenshot({ path: info.outputPath(`colour-custom-${surface}.png`) });
      await expect(input).toHaveValue(color["sticky.yellow"].toLowerCase());
      await expect(input).toHaveCSS("border-top-color", rgb(color["border.control"]));
      const area = page.getByRole("slider", { name: "Hue and saturation" });
      expect((await bounds(area)).height).toBe(160);
      await area.click({ position: { x: 20, y: 35 } });
      const picked = await input.inputValue();
      expect(picked).not.toBe(color["sticky.yellow"].toLowerCase());
      await area.press("ArrowRight");
      const hue = await input.inputValue();
      expect(hue).not.toBe(picked);
      await area.press("ArrowUp");
      expect(await input.inputValue()).not.toBe(hue);
      await input.fill("#152237");
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(input).toHaveCount(0);
      expect(await savedColour(page)).toBe("yellow");
      if (!(await swatch(page, "Custom").isVisible())) await openPalette(page, phone);
      await swatch(page, "Custom").click();
      await input.fill("#152237");
      await page.getByRole("button", { name: /^Apply( colour)?$/ }).click();
      await expect.poll(() => savedColour(page)).toBe("#152237");
      if (!(await swatch(page, "Custom").isVisible())) await openPalette(page, phone);
      await expect(page.getByText("Custom · #152237", { exact: true })).toBeVisible();
      await expect(swatch(page, "#152237")).toBeVisible();
    });
  });
}

test("R-29: custom recent belongs to its board after reopening", async ({ page }) => {
  await page.setViewportSize(desktop.viewport);
  const first = await blankSticky(page);
  await openPalette(page, false);
  await swatch(page, "Custom").click();
  await hex(page).fill("#152237");
  await hex(page).press("Enter");
  await expect.poll(() => savedColour(page)).toBe("#152237");
  await expect(saveState(page)).toHaveText("Saved locally");
  const second = await blankSticky(page);
  expect(first).not.toBe(second);
  await openPalette(page, false);
  await expect(swatch(page, "Yellow")).toBeVisible();
  await expect(swatch(page, "#152237")).toHaveCount(0);
  await page.goto(first);
  await expect(saveState(page)).toHaveText("Saved locally");
  const pt = await settledStickyCenter(page);
  await page.getByRole("region", { name: "Whiteboard", exact: true }).click({ position: pt });
  await openPalette(page, false);
  await expect(swatch(page, "#152237")).toBeVisible();
});

test("R-29: shape offers the same eleven colours and plus grid alongside existing shape colours", async ({
  page,
}) => {
  await page.setViewportSize(desktop.viewport);
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  await page.getByRole("button", { name: /Shapes/ }).click();
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await fill(page).click();
  const main = page.locator(".blanco-color-grid").filter({ has: swatch(page, "Custom") });
  expect(await main.getByRole("menuitem").count()).toBe(12);
  await expect(main.getByRole("menuitem", { name: "Yellow" })).toBeVisible();
  const extra = page.getByRole("group", { name: "Other colours", exact: true });
  await expect(extra.getByRole("menuitem", { name: "White", exact: true })).toBeVisible();
  await extra.getByRole("menuitem", { name: "Accent blue", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]?.props["fill"]))
    .toBe("accent.blue");
});
