import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";
import { color } from "@blanco/theme";
const disabledColour =
  "rgb(" +
  [1, 3, 5]
    .map((offset) => parseInt(color["text.secondary"].slice(offset, offset + 2), 16))
    .join(", ") +
  ")";

test.use({ viewport: { width: 1440, height: 900 } });

async function openBlank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await expect.poll(() => page.evaluate(() => Boolean(window.__blancoTest))).toBe(true);
}

async function seedFullSection(page: Page): Promise<void> {
  await page.evaluate(() => {
    const t = window.__blancoTest!;
    t.execute("core.node.create", {
      type: "core.section",
      pose: { x: 144, y: 287, w: 640, h: 420, r: 0 },
      texts: { title: "Ideas" },
    });
    const section = window
      .__blancoTest!.snapshot()
      .nodes.find(({ type }) => type === "core.section")!;
    t.execute("core.group.enter", { id: section.id });
    for (const [x, y, w, h] of [
      [16, 48, 296, 170],
      [336, 48, 288, 170],
      [16, 242, 296, 170],
      [336, 242, 288, 170],
    ] as const)
      t.execute("core.node.create", { type: "core.sticky", pose: { x, y, w, h, r: 0 } });
    t.execute("core.group.exit", {});
    t.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 900, y: 760, w: 200, h: 120, r: 0 },
    });
  });
}

test("M3: a full frame's Move to frame entry is visibly disabled with the reason shown", async ({
  page,
}) => {
  await openBlank(page);
  await seedFullSection(page);
  await page.getByRole("button", { name: "Board outline" }).click();
  const outline = page.getByRole("dialog", { name: "Board outline" });
  await expect(outline).toBeVisible();
  await outline.getByRole("button", { name: "Move Rectangle to frame" }).click();
  const item = page.getByRole("menuitem", { name: /Ideas/u });
  await expect(item).toBeVisible();
  // The theme disabled style, not only the disabled attribute.
  await expect(item).toHaveAttribute("aria-disabled", "true");
  // The reason is visible text inside the item, not only a hover tooltip.
  await expect(item.getByText("No free space inside this frame")).toBeVisible();
  await expect(item).toHaveCSS("color", disabledColour);
});

test("M3: phone frame picker displays the full-frame reason", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBlank(page);
  await seedFullSection(page);
  await page.evaluate(() => {
    const t = window.__blancoTest!;
    t.execute("core.view.set", {
      camera: { zoom: 1, offsetX: -800, offsetY: -450 },
      selection: [],
    });
  });
  await page.mouse.click(180, 370);
  const sheet = page.getByRole("dialog", { name: /Rectangle/u });
  if (await sheet.isVisible()) await sheet.getByRole("button", { name: "Done" }).click();
  await page
    .locator(".blanco-phone-selection")
    .getByRole("button", { name: "Move to frame" })
    .click();
  const option = page
    .getByRole("dialog", { name: "Move to frame" })
    .getByRole("button", { name: /Ideas/u });
  await expect(option).toBeDisabled();
  await expect(option).toHaveCSS("color", disabledColour);
  await expect(option.getByText("No free space inside this frame")).toBeVisible();
});
