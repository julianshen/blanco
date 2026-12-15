import { expect, test, type Page } from "@playwright/test";
import { size } from "@blanco/theme";
import { phoneViewport } from "./demo-example.config";
import { projectNode, waitForCameraSettled } from "./camera-projection.config";

test.use(phoneViewport);

async function geometry(page: Page, id: string) {
  const box = await projectNode(page, id);
  const controls = await page.evaluate(() => {
    const rects = (selectors: string) =>
      [...document.querySelectorAll(selectors)]
        .filter((el) => el.getClientRects().length)
        .map((el) => el.getBoundingClientRect());
    return {
      top: Math.max(...rects("header.blanco-header").map((r) => r.bottom)),
      bottom: Math.min(
        innerHeight,
        ...rects(
          ".blanco-phone-sheet,.blanco-phone-selection,.blanco-phone-bar,.blanco-phone-fit",
        ).map((r) => r.top),
      ),
      right: innerWidth,
    };
  });
  return { box, controls };
}

for (const action of [
  "Add a sticky",
  "Add object",
  "Sticky",
  "Sticky with Enter",
  "Add a sticky at 393 × 659",
] as const) {
  test(`F3 Q-02: ${action} keeps the new object clear of phone controls`, async ({
    page,
  }, info) => {
    const shorter = action === "Add a sticky at 393 × 659";
    if (shorter) await page.setViewportSize({ width: 393, height: 659 });
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).tap();
    await page
      .getByRole("button", {
        name: shorter ? "Add a sticky" : action === "Sticky with Enter" ? "Sticky" : action,
        exact: true,
      })
      .tap();
    if (action === "Sticky") await page.touchscreen.tap(27, 154);
    if (action === "Sticky with Enter")
      await page.getByRole("region", { name: "Whiteboard" }).press("Enter");
    const node = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!);
    expect(node.type).toBe(action === "Add object" ? "core.rect" : "core.sticky");
    const sheet = page.locator(".blanco-phone-sheet");
    const radius = size["target.min"] / 2;
    if (action === "Add object") {
      await expect(sheet).toHaveCount(0);
      const initial = await geometry(page, node.id);
      expect(initial.box.y - radius).toBeGreaterThanOrEqual(initial.controls.top);
      expect(initial.box.y + initial.box.height + radius).toBeLessThanOrEqual(
        initial.controls.bottom,
      );
      await page
        .getByRole("toolbar", { name: "Object actions" })
        .getByRole("button", { name: "Edit", exact: true })
        .tap();
    }
    await expect(sheet).toBeVisible();
    await waitForCameraSettled(page);

    await page.screenshot({ path: info.outputPath("open.png"), animations: "disabled" });
    const open = await geometry(page, node.id);
    expect.soft(open.box.y - radius).toBeGreaterThanOrEqual(open.controls.top);
    expect.soft(open.box.centerY).toBeLessThanOrEqual(open.controls.bottom);
    for (const corner of ["nw", "ne"]) {
      const handle = page.locator(`[data-blanco-phone-handle="${corner}"]`);
      await expect.soft(handle).toBeVisible();
      if (await handle.count()) {
        const bounds = (await handle.boundingBox())!;
        expect.soft(bounds.y).toBeGreaterThanOrEqual(open.controls.top);
        expect.soft(bounds.y + bounds.height).toBeLessThanOrEqual(open.controls.bottom);
        expect.soft(bounds.x).toBeGreaterThanOrEqual(0);
        expect.soft(bounds.x + bounds.width).toBeLessThanOrEqual(open.controls.right);
      }
    }
    const camera = await page.evaluate(() => window.__blancoTest!.camera());
    await sheet.getByRole("button", { name: "Close inspector" }).tap();
    await expect(sheet).toHaveCount(0);
    await waitForCameraSettled(page);
    await page.screenshot({ path: info.outputPath("closed.png"), animations: "disabled" });
    expect(camera.zoom).toBe(1);
    expect(await page.evaluate(() => window.__blancoTest!.camera())).toEqual(camera);
    const { box, controls } = await geometry(page, node.id);
    expect(box.y).toBeGreaterThanOrEqual(controls.top);
    expect(box.y + box.height).toBeLessThanOrEqual(controls.bottom);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(controls.right);
    const handles = page.locator("[data-blanco-phone-handle]");
    await expect(handles).toHaveCount(4);
    for (const handle of await handles.all()) {
      const b = (await handle.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(controls.right);
      expect(b.y).toBeGreaterThanOrEqual(controls.top);
      expect(b.y + b.height).toBeLessThanOrEqual(controls.bottom);
    }
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Undo", exact: true }).tap();
    await expect
      .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes.length))
      .toBe(0);
  });
}
