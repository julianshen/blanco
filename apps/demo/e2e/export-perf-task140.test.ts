import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";
import { projectNode, waitForCameraSettled } from "./camera-projection.config";
import { openExample, phoneViewport } from "./demo-example.config";

async function openExport(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Export", exact: true }).click();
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
  await openExport(page);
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
  await openExport(page);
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
  await openExport(page);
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

    await openExport(page);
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
    await openExport(page);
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
    await openExport(page);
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
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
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

async function overlayInkAt(
  page: Page,
  px: number,
  py: number,
  padCss: number,
  minAlpha: number,
): Promise<number> {
  return page.evaluate(
    ({ x, y, padPx, alpha }) => {
      const overlay = document.querySelector<HTMLCanvasElement>(
        "[data-blanco-stage] .konvajs-content canvas:last-of-type",
      );
      const ctx = overlay?.getContext("2d");
      if (!overlay || !ctx) return 0;
      const rect = overlay.getBoundingClientRect();
      const dpr = overlay.width / Math.max(1, rect.width);
      const sx = Math.round((x - rect.left) * dpr);
      const sy = Math.round((y - rect.top) * dpr);
      const pad = Math.max(4, Math.round(padPx * dpr));
      const data = ctx.getImageData(sx - pad, sy - pad, pad * 2, pad * 2).data;
      let ink = 0;
      for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 0) > alpha) ink++;
      return ink;
    },
    { x: px, y: py, padPx: padCss, alpha: minAlpha },
  );
}

test("TASK-140 R2 (1): dragging a sticky with a bound connector updates the connector mid-drag", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  const ids = await page.evaluate(() => {
    const hook = window.__blancoTest!;
    hook.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 200, y: 200, w: 160, h: 160, r: 0 },
      texts: { body: "Left" },
    });
    const leftId = hook.selection()[0]!;
    hook.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 520, y: 200, w: 160, h: 160, r: 0 },
      texts: { body: "Right" },
    });
    const rightId = hook.selection()[0]!;
    return { leftId, rightId };
  });

  const leftBox = await projectNode(page, ids.leftId);
  const rightBox = await projectNode(page, ids.rightId);
  await page.getByRole("button", { name: "Connector", exact: true }).click();
  await page.mouse.move(leftBox.x + leftBox.width, leftBox.centerY);
  await page.mouse.down();
  await page.mouse.move(rightBox.x, rightBox.centerY, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().edges.length ?? 0))
    .toBe(1);

  // Drag the left sticky down 160px and poll mid-drag before releasing
  await page.mouse.move(leftBox.centerX, leftBox.centerY);
  await page.mouse.down();
  await page.mouse.move(leftBox.centerX, leftBox.centerY + 160, { steps: 6 });

  const midX = (leftBox.x + leftBox.width + rightBox.x) / 2;
  const midY = (leftBox.centerY + 160 + rightBox.centerY) / 2;
  await expect.poll(() => overlayInkAt(page, midX, midY, 12, 100)).toBeGreaterThan(0);

  await page.mouse.up();
});

test("TASK-140 R2 (2): armed Sticky ghost inside a moved frame matches committed position", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  const frameId = await page.evaluate(() => {
    const hook = window.__blancoTest!;
    hook.execute("core.node.create", {
      type: "core.section",
      pose: { x: 100, y: 100, w: 420, h: 320, r: 0 },
      texts: { title: "Moved frame" },
    });
    const id = hook.selection()[0]!;
    hook.execute("core.node.move", { ids: [id], delta: { x: 140, y: 80 } });
    hook.execute("core.group.enter", { id });
    return id;
  });

  const frameBox = await projectNode(page, frameId);
  const targetX = frameBox.centerX;
  const targetY = frameBox.centerY;

  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.mouse.move(targetX, targetY);

  // Ghost must paint on overlay centred at targetX, targetY inside the moved frame
  await expect.poll(() => overlayInkAt(page, targetX, targetY, 20, 40)).toBeGreaterThan(0);

  await page.mouse.click(targetX, targetY);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length ?? 0))
    .toBe(2);
  const stickyId = await page.evaluate(
    () => window.__blancoTest?.snapshot().nodes.find((n) => n.type === "core.sticky")?.id,
  );
  if (!stickyId) throw new Error("Missing committed sticky");
  const committed = await projectNode(page, stickyId);
  expect(committed.centerX).toBeCloseTo(targetX, 0);
  expect(committed.centerY).toBeCloseTo(targetY, 0);
});
