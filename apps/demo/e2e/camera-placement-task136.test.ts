import { expect, test, type Page } from "@playwright/test";
import { phoneViewport, saveState } from "./demo-example.config";

async function blankBoard(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
}

test("P1: 30 Ctrl+wheel steps clamp at 400% and 1%, disabling Zoom in/out at limits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);

  const stage = page.locator("[data-blanco-stage]");
  const box = await stage.boundingBox();
  if (!box) throw new Error("Missing stage bounds");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

  const readout = page.getByLabel("Zoom level");
  const zoomIn = page.getByRole("button", { name: "Zoom in" });
  const zoomOut = page.getByRole("button", { name: "Zoom out" });

  await page.keyboard.down("Control");
  for (let i = 0; i < 30; i++) {
    await page.mouse.wheel(0, -120);
  }
  await page.keyboard.up("Control");
  await expect(readout).toHaveText("400%");
  await expect(zoomIn).toHaveAttribute("aria-disabled", "true");
  await expect(zoomOut).not.toHaveAttribute("aria-disabled", "true");

  await page.keyboard.down("Control");
  for (let i = 0; i < 30; i++) {
    await page.mouse.wheel(0, 120);
  }
  await page.keyboard.up("Control");
  await expect(readout).toHaveText("1%");
  await expect(zoomOut).toHaveAttribute("aria-disabled", "true");
  await expect(zoomIn).not.toHaveAttribute("aria-disabled", "true");
});

test("P3: Ctrl+V with pointer over empty spot centres copy within 24px and clears header pill", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);

  await page.evaluate(() => {
    window.__blancoTest?.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 120, y: 180, w: 160, h: 160, r: 0 },
      texts: { body: "Source sticky" },
    });
  });

  await expect(page.getByRole("button", { name: "Selection actions" })).toBeVisible();
  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("Control+c");

  const targetX = 720;
  const targetY = 480;
  await page.mouse.move(targetX, targetY);
  await page.keyboard.press("Control+v");

  await expect
    .poll(async () => await page.evaluate(() => window.__blancoTest?.snapshot().nodes.length ?? 0))
    .toBe(2);

  const check = await page.evaluate(
    ({ tx, ty }) => {
      const hook = window.__blancoTest;
      const stageEl = document.querySelector<HTMLElement>("[data-blanco-stage]");
      const pill = document.querySelector<HTMLElement>(".blanco-header-actions");
      if (!hook || !stageEl || !pill) return null;
      const nodes = hook.snapshot().nodes;
      const copy = nodes[nodes.length - 1];
      if (!copy) return null;
      const cam = hook.camera();
      const stageRect = stageEl.getBoundingClientRect();
      const pillRect = pill.getBoundingClientRect();
      const left = stageRect.left + copy.pose.x * cam.zoom + cam.offsetX;
      const top = stageRect.top + copy.pose.y * cam.zoom + cam.offsetY;
      const right = left + copy.pose.w * cam.zoom;
      const bottom = top + copy.pose.h * cam.zoom;
      const cx = (left + right) / 2;
      const cy = (top + bottom) / 2;
      const intersectsPill =
        left < pillRect.right &&
        right > pillRect.left &&
        top < pillRect.bottom &&
        bottom > pillRect.top;
      return { dx: Math.abs(cx - tx), dy: Math.abs(cy - ty), intersectsPill };
    },
    { tx: targetX, ty: targetY },
  );
  if (!check) throw new Error("Missing paste geometry check");
  expect(check.dx).toBeLessThanOrEqual(24);
  expect(check.dy).toBeLessThanOrEqual(24);
  expect(check.intersectsPill).toBe(false);
});

test("P7: Move to frame growth keeps moved object visible and clear of the dock", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(page);

  await page.evaluate(() => {
    const hook = window.__blancoTest!;
    hook.execute("core.node.create", {
      type: "core.section",
      pose: { x: 400, y: 600, w: 320, h: 200, r: 0 },
      texts: { title: "Target frame" },
    });
    const frameId = hook.selection()[0]!;
    hook.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 420, y: 620, w: 280, h: 160, r: 0 },
      texts: { body: "Filler" },
    });
    const fillerId = hook.selection()[0]!;
    hook.execute("core.node.moveToFrame", { id: fillerId, parent: frameId });
    hook.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 100, y: 150, w: 160, h: 160, r: 0 },
      texts: { body: "Moved sticky" },
    });
  });

  await expect(page.getByRole("button", { name: "Selection actions" })).toBeVisible();
  await page.getByRole("button", { name: "Selection actions" }).click();
  await page.getByRole("menuitem", { name: "Target frame" }).click();

  await expect
    .poll(async () =>
      page.evaluate(() => {
        const hook = window.__blancoTest;
        const stage = document.querySelector<HTMLElement>("[data-blanco-stage]");
        const dock = document.querySelector<HTMLElement>(".blanco-dock");
        if (!hook || !stage || !dock) return null;
        const nodes = hook.snapshot().nodes;
        const moved = nodes.find((n) => n.texts["body"] === "Moved sticky");
        const frame = nodes.find((n) => n.type === "core.section");
        if (!moved || !frame) return null;
        const cam = hook.camera();
        const stageRect = stage.getBoundingClientRect();
        const dockRect = dock.getBoundingClientRect();
        const wx = frame.pose.x + moved.pose.x;
        const wy = frame.pose.y + moved.pose.y;
        const left = stageRect.left + wx * cam.zoom + cam.offsetX;
        const top = stageRect.top + wy * cam.zoom + cam.offsetY;
        const right = left + moved.pose.w * cam.zoom;
        const bottom = top + moved.pose.h * cam.zoom;
        return {
          inStage:
            left >= stageRect.left &&
            top >= stageRect.top &&
            right <= stageRect.right &&
            bottom <= stageRect.bottom,
          clearDock:
            bottom <= dockRect.top ||
            top >= dockRect.bottom ||
            right <= dockRect.left ||
            left >= dockRect.right,
        };
      }),
    )
    .toEqual({ inStage: true, clearDock: true });
});

test("P11: phone visit does not overwrite desktop camera with K7 fallback", async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error("baseURL is required");
  const context = await browser.newContext({ baseURL });
  const desktop = await context.newPage();
  await desktop.setViewportSize({ width: 1440, height: 900 });
  await blankBoard(desktop);

  await desktop.evaluate(() => {
    window.__blancoTest?.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 800, y: 200, w: 160, h: 160, r: 0 },
      texts: { body: "Anchor" },
    });
  });
  await desktop.getByRole("button", { name: "Zoom in" }).click();
  await desktop.getByRole("button", { name: "Zoom in" }).click();
  const desktopUrl = desktop.url();
  const savedCamera = await desktop.evaluate(() => window.__blancoTest?.camera());
  await desktop.close();

  const phone = await context.newPage();
  await phone.setViewportSize(phoneViewport.viewport);
  await phone.goto(desktopUrl);
  await expect(saveState(phone)).toHaveText("Saved locally");
  await phone.close();

  const desktopReload = await context.newPage();
  await desktopReload.setViewportSize({ width: 1440, height: 900 });
  await desktopReload.goto(desktopUrl);
  await expect(saveState(desktopReload)).toHaveText("Saved locally");
  const reloadedCamera = await desktopReload.evaluate(() => window.__blancoTest?.camera());
  expect(reloadedCamera?.zoom).toBeCloseTo(savedCamera!.zoom, 3);
  await context.close();
});
