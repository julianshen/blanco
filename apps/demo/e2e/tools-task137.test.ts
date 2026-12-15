import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { projectNode } from "./camera-projection.config";
import { phoneViewport, saveState } from "./demo-example.config";

async function blankBoard(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
}

async function exportSvgText(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Export", exact: true });
  await dialog
    .getByRole("group", { name: "Export format" })
    .getByRole("button", { name: "SVG", exact: true })
    .click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const path = await download.path();
  if (!path) throw new Error("Missing SVG download path");
  const svg = readFileSync(path, "utf8");
  await page.keyboard.press("Escape");
  return svg;
}

test("P2: pressing R arms Shapes, click places centred rectangle, drag sizes it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);

  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("r");
  await expect(page.getByRole("button", { name: /^Shapes/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await page.evaluate(() => window.__blancoTest?.snapshot().nodes.length)).toBe(0);

  // Click empty spot -> one rectangle centred on click, tool back to Select.
  await page.mouse.click(500, 400);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  const first = await page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]);
  expect(first?.type).toBe("core.rect");
  const firstScreen = await projectNode(page, first!.id);
  expect(firstScreen.centerX).toBeCloseTo(500, 0);
  expect(firstScreen.centerY).toBeCloseTo(400, 0);
  await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Close editor first, press R again, and drag to size.
  await page.keyboard.press("Escape");
  await page.keyboard.press("r");
  await page.mouse.move(750, 300);
  await page.mouse.down();
  await page.mouse.move(970, 440, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(2);
  const second = await page.evaluate(() => window.__blancoTest?.snapshot().nodes[1]);
  const secondScreen = await projectNode(page, second!.id);
  expect(secondScreen).toMatchObject({ x: 750, y: 300, width: 220, height: 140 });
});

test("P2: Sticky button + click opens editor and typing 'hello n' creates no extra sticky", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);

  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  expect(await page.evaluate(() => window.__blancoTest?.snapshot().nodes.length)).toBe(0);

  await page.mouse.click(500, 360);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  const editor = page.locator("[data-blanco-board] textarea");
  await expect(editor).toBeFocused();
  await page.keyboard.type("hello n");
  await page.keyboard.press("Escape");

  const nodes = await page.evaluate(() => window.__blancoTest?.snapshot().nodes ?? []);
  expect(nodes).toHaveLength(1);
  expect(nodes[0]?.texts["body"]).toBe("hello n");
});

test("P4: pressing T then typing 'n' switches to Sticky without creating an object", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);

  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("t");
  await expect(page.getByRole("button", { name: "Text", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("n");
  await expect(page.getByRole("button", { name: "Sticky note", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Text", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(await page.evaluate(() => window.__blancoTest?.snapshot().nodes.length)).toBe(0);
});

test("Enter with Shapes armed places one rectangle in view clear of existing objects", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);

  await page.evaluate(() => {
    window.__blancoTest?.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 640, y: 370, w: 160, h: 160, r: 0 },
      texts: { body: "Blocker" },
    });
  });

  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("r");
  await expect(page.getByRole("button", { name: /^Shapes/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await page.evaluate(() => window.__blancoTest?.snapshot().nodes.length)).toBe(1);
  await page.keyboard.press("Enter");

  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(2);
  const nodes = await page.evaluate(() => window.__blancoTest?.snapshot().nodes ?? []);
  const blocker = nodes[0]!;
  const rect = nodes[1]!;
  expect(rect.type).toBe("core.rect");
  const overlaps =
    rect.pose.x < blocker.pose.x + blocker.pose.w &&
    rect.pose.x + rect.pose.w > blocker.pose.x &&
    rect.pose.y < blocker.pose.y + blocker.pose.h &&
    rect.pose.y + rect.pose.h > blocker.pose.y;
  expect(overlaps).toBe(false);
});

test("Escape disarms an armed tool with nothing created", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);

  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("r");
  await expect(page.getByRole("button", { name: /^Shapes/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await page.evaluate(() => window.__blancoTest?.snapshot().nodes.length)).toBe(0);
});

test("Keep placing switch lets three clicks create three stickies until Escape", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);

  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  const keepSwitch = page.getByRole("switch", { name: "Keep placing" });
  await expect(keepSwitch).toHaveAttribute("aria-checked", "false");
  await keepSwitch.click();
  await expect(keepSwitch).toHaveAttribute("aria-checked", "true");

  await page.mouse.click(360, 320);
  await page.mouse.click(620, 320);
  await page.mouse.click(880, 320);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(3);

  // First Escape closes editor if open, second Escape disarms Sticky back to Select.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("Phone (390x844): tap Sticky tile, tap canvas -> one sticky with editor open", async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error("baseURL is required");
  const context = await browser.newContext({
    baseURL,
    viewport: phoneViewport.viewport,
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await blankBoard(page);

  await page.getByRole("button", { name: "Sticky", exact: true }).tap();
  await expect(page.getByText("Tap to place a sticky")).toBeVisible();
  await page.touchscreen.tap(195, 360);

  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  await expect(page.locator("[data-blanco-board] textarea")).toBeFocused();

  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "More", exact: true }).tap();
  await page.getByText("Shape", { exact: true }).tap();
  await page.getByRole("button", { name: "Rectangle", exact: true }).tap();
  await expect(page.getByText("Tap to place a rectangle")).toBeVisible();
  expect(await page.evaluate(() => window.__blancoTest?.snapshot().nodes.length)).toBe(1);
  await page.touchscreen.tap(195, 520);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(2);
  await context.close();
});

test("TASK-137 fix3 (b): live Pen stroke and Shapes hover ghost render visible pixels on canvas", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);

  const hasInkNear = (x: number, y: number, radius = 16) =>
    page.evaluate(
      ({ px, py, r }) => {
        for (const canvas of document.querySelectorAll("canvas")) {
          const rect = canvas.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          const scaleX = canvas.width / rect.width;
          const scaleY = canvas.height / rect.height;
          const cx = Math.round((px - rect.left) * scaleX);
          const cy = Math.round((py - rect.top) * scaleY);
          const rx = Math.ceil(r * scaleX);
          const ry = Math.ceil(r * scaleY);
          const x0 = Math.max(0, cx - rx);
          const y0 = Math.max(0, cy - ry);
          const w = Math.min(canvas.width - x0, rx * 2 + 1);
          const h = Math.min(canvas.height - y0, ry * 2 + 1);
          if (w <= 0 || h <= 0) continue;
          const ctx = canvas.getContext("2d");
          if (!ctx) continue;
          const data = ctx.getImageData(x0, y0, w, h).data;
          for (let i = 3; i < data.length; i += 4) {
            if ((data[i] ?? 0) > 0) return true;
          }
        }
        return false;
      },
      { px: x, py: y, r: radius },
    );

  // 1) Shapes hover ghost renders before click
  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("r");
  await page.mouse.move(500, 420);
  await expect.poll(() => hasInkNear(500, 420, 90)).toBe(true);
  await page.keyboard.press("Escape");

  // 2) Live Pen stroke renders while dragging before mouseup
  await page.getByRole("button", { name: "Pen", exact: true }).click();
  await page.mouse.move(320, 320);
  await page.mouse.down();
  await page.mouse.move(480, 320, { steps: 6 });
  await expect.poll(() => hasInkNear(400, 320, 12)).toBe(true);
  await page.mouse.up();
});

test("Pen: tap leaves a dot, 200-move drag thins points, Thick + colour appear in stroke and SVG", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);

  await page.getByRole("button", { name: "Pen", exact: true }).click();

  // 1. Tap leaves one dot
  await page.mouse.click(400, 350);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  const dot = await page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]);
  expect(dot?.type).toBe("core.freehand");
  expect(dot?.props["points"]).toEqual([0, 0]);

  // 2. Choose Thick and Blue, then draw a 200-move drag
  const penOptions = page.getByRole("region", { name: "Pen options" });
  await penOptions.getByRole("button", { name: "Pen style" }).click();
  await penOptions.getByRole("button", { name: "Thick", exact: true }).click();
  await penOptions.getByRole("button", { name: "Blue", exact: true }).click();

  await page.mouse.move(480, 350);
  await page.mouse.down();
  for (let i = 1; i <= 200; i++) {
    await page.mouse.move(480 + i * 2, 350 + Math.sin(i / 20) * 12);
  }
  await page.mouse.up();
  await page.keyboard.press("Escape");

  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(2);
  const stroke = await page.evaluate(() => window.__blancoTest?.snapshot().nodes[1]);
  expect(stroke?.props["width"]).toBe(4);
  expect(stroke?.props["stroke"]).toBe("pen.blue");
  const pts = stroke?.props["points"] as number[];
  expect(pts.length / 2).toBeLessThan(200);

  const svg = await exportSvgText(page);
  expect(svg).toContain('stroke="#235cc0"');
  expect(svg).toContain('stroke-width="4"');
});
