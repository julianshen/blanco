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
  await expect.poll(() => page.evaluate(() => Boolean(window.__blancoTest))).toBe(true);
}

/* Design values under test (tokens): frame.inset 16, frame.gap 24, title band 32. */
test("M4: Move to frame places the object in the content area with a gap from members", async ({
  page,
}) => {
  await openBlank(page);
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
    t.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 120, y: 120, w: 160, h: 160, r: 0 },
    });
    t.execute("core.group.exit", {});
    t.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 900, y: 533, w: 200, h: 120, r: 0 },
    });
  });
  const section = (await state(page)).scene.nodes.find(({ type }) => type === "core.section")!;

  await page.getByRole("button", { name: "Board outline" }).click();
  const outline = page.getByRole("dialog", { name: "Board outline" });
  await expect(outline).toBeVisible();
  await outline.getByRole("button", { name: "Move Rectangle to frame" }).click();
  await page.getByRole("menuitem", { name: /Ideas/u }).press("Enter");
  await expect(outline).toBeVisible();

  await expect
    .poll(
      async () =>
        (await state(page)).scene.nodes.find(({ type }) => type === "core.rect")!.parentId,
    )
    .toBe(section.id);
  const moved = (await state(page)).scene.nodes.find(({ type }) => type === "core.rect")!;
  // The pose is section-local: inside the content area (below the title band, inset from the
  // frame edges) with at least a 24-unit gap from the member.
  const member = (await state(page)).scene.nodes.find(({ type }) => type === "core.sticky")!;
  expect(moved.pose.x).toBeGreaterThanOrEqual(16);
  expect(moved.pose.y).toBeGreaterThanOrEqual(48);
  expect(moved.pose.x + moved.pose.w).toBeLessThanOrEqual(640 - 16);
  expect(moved.pose.y + moved.pose.h).toBeLessThanOrEqual(420 - 16);
  const gapOverlap =
    moved.pose.x < member.pose.x + member.pose.w + 24 &&
    member.pose.x - 24 < moved.pose.x + moved.pose.w &&
    moved.pose.y < member.pose.y + member.pose.h + 24 &&
    member.pose.y - 24 < moved.pose.y + moved.pose.h;
  expect(gapOverlap).toBe(false);
  expect(moved.pose.y).toBe(member.pose.y);
});
