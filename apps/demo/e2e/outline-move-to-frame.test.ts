import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

const state = (page: Page) =>
  page.evaluate(() => ({
    scene: window.__blancoTest!.snapshot(),
    camera: window.__blancoTest!.camera(),
  }));

async function openBlank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

/* N7: Move to frame from the outline places the object in free space inside the frame, not on
   top of existing members. Fails on 8bcbeb7: when the converted position already fits the
   frame's rectangle the placement keeps it, covering the members. */
test("N7: outline Move to frame lands in free space inside the frame", async ({ page }) => {
  await openBlank(page);
  await page.evaluate(() => {
    const t = window.__blancoTest!;
    t.execute("core.node.create", {
      type: "core.section",
      pose: { x: 144, y: 287, w: 560, h: 320, r: 0 },
      texts: { title: "Ideas" },
    });
    const section = window
      .__blancoTest!.snapshot()
      .nodes.find(({ type }) => type === "core.section")!;
    t.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 264, y: 407, w: 160, h: 160, r: 0 },
    });
    t.execute("core.node.moveToFrame", {
      id: window.__blancoTest!.snapshot().nodes.find(({ type }) => type === "core.sticky")!.id,
      parent: section.id,
    });
    t.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 700, y: 533, w: 200, h: 120, r: 0 },
    });
  });
  const before = await state(page);
  const section = before.scene.nodes.find(({ type }) => type === "core.section")!;
  const rect = before.scene.nodes.find(({ type }) => type === "core.rect")!;

  await expect.poll(() => page.evaluate(() => Boolean(window.__blancoTest))).toBe(true);
  await page.getByRole("button", { name: "Board outline" }).click();
  const outline = page.getByRole("dialog", { name: "Board outline" });
  await expect(outline).toBeVisible();
  await outline.getByRole("button", { name: `Move Rectangle to frame` }).click();
  await page.getByRole("menuitem", { name: /Ideas/u }).click();
  await expect(outline).toBeVisible();

  await expect
    .poll(async () => (await state(page)).scene.nodes.find(({ id }) => id === rect.id)!.parentId)
    .toBe(section.id);
  const moved = (await state(page)).scene.nodes.find(({ id }) => id === rect.id)!;
  // Inside the frame (the pose is frame-local), below its title strip, clear of the member.
  expect(moved.pose.x).toBeGreaterThanOrEqual(0);
  expect(moved.pose.y).toBeGreaterThanOrEqual(32);
  expect(moved.pose.x + moved.pose.w).toBeLessThanOrEqual(section.pose.w);
  expect(moved.pose.y + moved.pose.h).toBeLessThanOrEqual(section.pose.h);
  for (const member of (await state(page)).scene.nodes.filter(
    ({ type, id }) => type === "core.sticky" && id !== moved.id,
  )) {
    const overlaps =
      moved.pose.x < member.pose.x + member.pose.w &&
      member.pose.x < moved.pose.x + moved.pose.w &&
      moved.pose.y < member.pose.y + member.pose.h &&
      member.pose.y < moved.pose.y + moved.pose.h;
    expect(overlaps).toBe(false);
  }
});
