import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";
import { waitForCameraSettled } from "./camera-projection.config";
import { openExample, phoneViewport } from "./demo-example.config";

async function openExport(page: Page, phone: boolean): Promise<void> {
  if (phone) {
    await page
      .locator("header.blanco-header")
      .getByRole("button", { name: "Board actions", exact: true })
      .click();
    await page.getByRole("menuitem", { name: "Export PNG or SVG" }).click();
  } else {
    await page.getByRole("button", { name: "Export", exact: true }).click();
  }
  await expect(page.getByRole("dialog", { name: "Export", exact: true })).toBeVisible();
  await page
    .getByRole("dialog", { name: "Export", exact: true })
    .getByRole("group", { name: "Export format" })
    .getByRole("button", { name: "PNG", exact: true })
    .click();
}

test("P23: PNG export shows size, warns on iPhone/iPad limit, refuses above hard limit, and blocks download", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openExample(page, "Kanban task board");

  // Desktop normal (< 16.7M px)
  await openExport(page, false);
  const dialog = page.getByRole("dialog", { name: "Export", exact: true });
  await expect(dialog.getByText(/px, about \d[\d,]* MB in memory/)).toBeVisible();
  await expect(dialog.getByText(/Large PNGs may fail on iPhone and iPad/)).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath("export-desktop-normal.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // Desktop warn (> 16,777,216 px at 2x, <= 16,384 px per side)
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 4200, y: 2600, w: 160, h: 160, r: 0 },
      texts: { body: "Warn bounds" },
    });
  });
  await openExport(page, false);
  await dialog.getByRole("button", { name: "2×", exact: true }).click();
  await expect(dialog.getByText(/Large PNGs may fail on iPhone and iPad/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
  await page.screenshot({
    path: info.outputPath("export-desktop-warning.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // Desktop refuse (> 16,384 px per side)
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 20000, y: 20000, w: 160, h: 160, r: 0 },
      texts: { body: "Refuse bounds" },
    });
  });
  await openExport(page, false);
  await expect(dialog.getByRole("alert")).toContainText(
    "Choose a lower scale or export a section.",
  );
  const download = dialog.getByRole("button", { name: "Download", exact: true });
  await expect(download).toBeDisabled();
  let downloaded = false;
  page.on("download", () => {
    downloaded = true;
  });
  await download.click({ force: true });
  expect(downloaded).toBe(false);
  await page.screenshot({
    path: info.outputPath("export-desktop-refused.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test.describe("P23 phone", () => {
  test.use(phoneViewport);

  test("P23 phone: Export dialog captures normal, warning, and refused states at 390x844", async ({
    page,
  }, info) => {
    await openExample(page, "Kanban task board", true);

    await openExport(page, true);
    const dialog = page.getByRole("dialog", { name: "Export", exact: true });
    await expect(dialog.getByText(/px, about \d[\d,]* MB in memory/)).toBeVisible();
    await page.screenshot({
      path: info.outputPath("export-phone-normal.png"),
      animations: "disabled",
    });
    await page.keyboard.press("Escape");

    await page.evaluate(() => {
      window.__blancoTest?.execute("core.node.create", {
        type: "core.sticky",
        pose: { x: 4200, y: 2600, w: 160, h: 160, r: 0 },
        texts: { body: "Warn bounds" },
      });
    });
    await openExport(page, true);
    await dialog.getByRole("button", { name: "2×", exact: true }).click();
    await expect(dialog.getByText(/Large PNGs may fail on iPhone and iPad/)).toBeVisible();
    await page.screenshot({
      path: info.outputPath("export-phone-warning.png"),
      animations: "disabled",
    });
    await page.keyboard.press("Escape");

    await page.evaluate(() => {
      window.__blancoTest?.execute("core.node.create", {
        type: "core.sticky",
        pose: { x: 20000, y: 20000, w: 160, h: 160, r: 0 },
        texts: { body: "Refuse bounds" },
      });
    });
    await openExport(page, true);
    await expect(dialog.getByRole("alert")).toContainText(
      "Choose a lower scale or export a section.",
    );
    await expect(dialog.getByRole("button", { name: "Download", exact: true })).toBeDisabled();
    await page.screenshot({
      path: info.outputPath("export-phone-refused.png"),
      animations: "disabled",
    });
  });
});

test("Outline jump triggers a single camera reframe", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openExample(page, "Kanban task board");
  await page.evaluate(() => {
    const hook = window.__blancoTest!;
    hook.execute("core.node.create", {
      type: "core.section",
      pose: { x: 900, y: 660, w: 280, h: 180, r: 0 },
      texts: { title: "Review" },
    });
    hook.execute("core.view.set", {
      camera: { zoom: 0.9, offsetX: 53, offsetY: -31 },
      selection: [],
    });
  });
  await waitForCameraSettled(page);

  await page.getByRole("button", { name: "Board outline" }).click();
  const row = page
    .getByRole("dialog", { name: "Board outline" })
    .getByRole("button", { name: "Section: Review", exact: true });
  await row.focus();

  await page.evaluate(() => {
    const start = window.__blancoTest!.camera();
    const seen: string[] = [];
    let active = true;
    const record = () => {
      const c = window.__blancoTest!.camera();
      const key = JSON.stringify([c.zoom, c.offsetX, c.offsetY]);
      const startKey = JSON.stringify([start.zoom, start.offsetX, start.offsetY]);
      if (key !== startKey && seen[seen.length - 1] !== key) seen.push(key);
      if (active) requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
    (window as unknown as { __stopCameraWatch?: () => number }).__stopCameraWatch = () => {
      active = false;
      return seen.length;
    };
  });

  await page.keyboard.press("Enter");
  await waitForCameraSettled(page);
  await page.waitForFunction(() => document.querySelector(".blanco-sections-focused") !== null);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            resolve();
          }),
        ),
      ),
  );
  const reframes = await page.evaluate(() =>
    (window as unknown as { __stopCameraWatch: () => number }).__stopCameraWatch(),
  );
  expect(reframes).toBe(1);
});
