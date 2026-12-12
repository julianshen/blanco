import { expect, test, type Page } from "@playwright/test";
import { canvas, loadBoard } from "./frames-panels-fixture.config";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

async function screenPoint(page: Page, worldX: number, worldY: number) {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error("Canvas bounding box missing");
  const camera = await page.evaluate(() => window.__blancoTest?.camera());
  if (!camera) throw new Error("Camera missing");
  return {
    x: box.x + worldX * camera.zoom + camera.offsetX,
    y: box.y + worldY * camera.zoom + camera.offsetY,
  };
}

async function expectRectangleSelected(page: Page): Promise<void> {
  const id = await page.evaluate(
    () => window.__blancoTest!.snapshot().nodes.find((node) => node.type === "core.rect")!.id,
  );
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.selection())).toEqual([id]);
}

test("K1: toolbar clicks and menu inserts return focus to canvas; Space+drag always pans", async ({
  page,
}) => {
  await loadBoard(page);
  await page.getByRole("button", { name: /Zoom out/ }).click();
  await expect(canvas(page)).toBeFocused();

  // Space+drag across sticky `left` must pan camera and never move `left`
  const before = await page.evaluate(() => ({
    camera: window.__blancoTest!.camera(),
    leftPose: window.__blancoTest!.snapshot().nodes.find((n) => n.id === "left")!.pose,
  }));
  const pt = await screenPoint(page, 470, 375);
  await page.keyboard.down("Space");
  await page.mouse.move(pt.x, pt.y);
  await page.mouse.down();
  await page.mouse.move(pt.x + 120, pt.y + 60);
  await page.mouse.up();
  await page.keyboard.up("Space");

  const afterPan = await page.evaluate(() => ({
    camera: window.__blancoTest!.camera(),
    leftPose: window.__blancoTest!.snapshot().nodes.find((n) => n.id === "left")!.pose,
  }));
  expect(afterPan.camera.offsetX).not.toBe(before.camera.offsetX);
  expect(afterPan.leftPose).toEqual(before.leftPose);

  // Shapes -> Rectangle returns focus to canvas; ArrowRight nudges; Delete deletes
  await page.getByRole("button", { name: /Shapes/ }).click();
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Edit text" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(3);
  await expect(canvas(page)).toBeFocused();

  const rectBefore = await page.evaluate(
    () => window.__blancoTest!.snapshot().nodes.find((n) => n.type === "core.rect")!.pose.x,
  );
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__blancoTest!.snapshot().nodes.find((n) => n.type === "core.rect")?.pose.x,
      ),
    )
    .toBe(rectBefore + 1);

  await expectRectangleSelected(page);
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("Delete");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(2);

  // Keyboard-opened toolbar menu also returns focus to canvas
  const shapesBtn = page.getByRole("button", { name: /Shapes/ });
  await shapesBtn.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Rectangle", exact: true }).press("Enter");
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Edit text" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(3);
  await expect(canvas(page)).toBeFocused();

  // Plain toolbar button clicks via run() also return focus to canvas and Delete acts on canvas
  await page.getByRole("button", { name: /^Text/ }).click();
  await expect(canvas(page)).toBeFocused();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expectRectangleSelected(page);
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("Delete");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(2);

  // Even when a button has focus, Space+drag on canvas pans without moving `left`
  await page.getByRole("button", { name: /Zoom in/ }).focus();
  const pt2 = await screenPoint(page, 470, 375);
  const camBefore2 = await page.evaluate(() => window.__blancoTest!.camera());
  await page.keyboard.down("Space");
  await page.mouse.move(pt2.x, pt2.y);
  await page.mouse.down();
  await page.mouse.move(pt2.x + 80, pt2.y + 40);
  await page.mouse.up();
  await page.keyboard.up("Space");
  const after2 = await page.evaluate(() => ({
    camera: window.__blancoTest!.camera(),
    leftPose: window.__blancoTest!.snapshot().nodes.find((n) => n.id === "left")!.pose,
  }));
  expect(after2.camera.offsetX).not.toBe(camBefore2.offsetX);
  expect(after2.leftPose).toEqual(before.leftPose);
});

test("K3: deleting a locked object shows readable name in transient notice that clears on next action, and selected locked object shows lock indicator", async ({
  page,
}) => {
  await loadBoard(page);
  const pt = await screenPoint(page, 470, 375);
  await page.mouse.click(pt.x, pt.y);
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Selection actions", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Lock" }).click();

  await expect(page.locator("[data-blanco-lock-indicator]")).toBeVisible();

  // Poll overlay canvas at top-right corner of locked `left` (390+160=550, 295) for lock badge
  await expect
    .poll(async () => {
      const topRight = await screenPoint(page, 550, 295);
      return page.evaluate(({ x, y }) => {
        const overlay = document.querySelector<HTMLCanvasElement>(
          "[data-blanco-stage] canvas:last-of-type",
        );
        const ctx = overlay?.getContext("2d");
        if (!ctx) return 0;
        const data = ctx.getImageData(Math.round(x) - 12, Math.round(y) - 12, 24, 24).data;
        let painted = 0;
        for (let i = 0; i < data.length; i += 4) if ((data[i + 3] ?? 0) > 100) painted++;
        return painted;
      }, topRight);
    })
    .toBeGreaterThan(20);

  await page.keyboard.press("Delete");
  const notice = page.locator("[data-blanco-notification] [role='alert']");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Sticky note: First note");
  expect(await notice.textContent()).not.toContain("left");

  await page.keyboard.press("Delete");
  await page.keyboard.press("Delete");
  await expect(page.locator("[data-blanco-notification]")).toHaveCount(2);

  // The next selection clears both transient errors.
  const rightPt = await screenPoint(page, 1310, 405);
  await page.mouse.click(rightPt.x, rightPt.y);
  await expect(page.locator("[data-blanco-notification]")).toHaveCount(0);
});

test("K8: Undo toast closes when undone via Cmd/Ctrl+Z and never undoes a different action", async ({
  page,
}) => {
  await loadBoard(page);
  const pt = await screenPoint(page, 470, 375);
  await page.mouse.click(pt.x, pt.y);
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Selection actions", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Connect to…" }).click();
  await page.getByRole("button", { name: "Sticky note: Second note" }).click();

  const notification = page.locator("[data-blanco-notification]");
  await expect(notification).toBeVisible();
  await expect(notification.getByRole("button", { name: "Undo" })).toBeVisible();

  await page.keyboard.press("ControlOrMeta+z");
  await expect(notification).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().edges.length))
    .toBe(0);
});

test("K10: Escape closes Export panel and returns focus to the opener", async ({ page }) => {
  await loadBoard(page);
  const exportBtn = page.getByRole("button", { name: "Export", exact: true });
  await exportBtn.click();
  const panel = page.getByRole("dialog", { name: "Export", exact: true });
  await expect(panel).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(exportBtn).toBeFocused();
});
