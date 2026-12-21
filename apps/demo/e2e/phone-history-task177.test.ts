import { expect, test, type Locator } from "@playwright/test";
import { breakpoint, size } from "@blanco/theme";
import { phoneViewport, saveState } from "./demo-example.config";
import { projectNode } from "./camera-projection.config";

test.use(phoneViewport);
async function bounds(control: Locator) {
  const box = await control.boundingBox();
  if (!box) throw new Error("Missing visible control: " + control.toString());
  return box;
}

for (const width of breakpoint.phone.verifyAt) {
  test(`R6-B: dock history restores the same sticky and clears the selection bar at ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).tap();
    await expect(saveState(page)).toHaveText("Saved locally");
    const dock = page.getByRole("toolbar", { name: "Phone tools" });
    const undo = dock.getByRole("button", { name: "Undo", exact: true }),
      redo = dock.getByRole("button", { name: "Redo", exact: true });
    await expect(undo).toBeDisabled();
    await expect(redo).toBeDisabled();
    await expect(undo).toHaveAccessibleDescription(/nothing to undo/i);
    await expect(redo).toHaveAccessibleDescription(/nothing to redo/i);
    const d = await bounds(dock);
    let right = d.x;
    for (const entry of await dock.getByRole("button").all()) {
      const b = await bounds(entry);
      expect(b.width).toBeGreaterThanOrEqual(size["target.min"]);
      expect(b.height).toBeGreaterThanOrEqual(size["target.min"]);
      expect(b.x).toBeGreaterThanOrEqual(right);
      right = b.x + b.width;
      expect(right).toBeLessThanOrEqual(d.x + d.width);
    }
    const ids = () => page.evaluate(() => window.__blancoTest!.snapshot().nodes.map((n) => n.id));
    await dock.getByRole("button", { name: "Sticky", exact: true }).tap();
    await page.locator("[data-blanco-stage]").tap({ position: { x: 180, y: 260 } });
    await expect.poll(ids).toHaveLength(1);
    const [id] = await ids();
    await undo.tap();
    await expect.poll(ids).toEqual([]);
    await redo.tap();
    await expect.poll(ids).toEqual([id]);
    const pt = await projectNode(page, id!);
    await page.touchscreen.tap(pt.centerX, pt.centerY);
    const bar = page.getByRole("toolbar", { name: "Object actions" });
    await expect(bar).toBeVisible();
    const b = await bounds(bar),
      title = await bounds(page.locator(".blanco-header-title"));
    expect(b.y + b.height).toBeLessThanOrEqual(d.y);
    expect(title.y + title.height).toBeLessThanOrEqual(b.y);
    await dock.getByRole("button", { name: "More", exact: true }).tap();
    const dialog = page.getByRole("dialog", { name: "More tools" });
    for (const name of ["Undo", "Redo"])
      await expect(
        dialog
          .getByRole("group", { name: "History" })
          .getByRole("button", { name: new RegExp("^" + name) }),
      ).toBeVisible();
    const sheet = await bounds(dialog);
    const visibleDock = page.locator(".blanco-phone-dock");
    for (const name of ["Undo", "Redo"]) {
      const entry = visibleDock.locator("button").filter({ hasText: new RegExp("^" + name + "$") });
      await expect(entry).toBeVisible();
      expect((await bounds(entry)).y).toBeGreaterThanOrEqual(sheet.y + sheet.height);
    }
  });
}
