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

/* M6: inserts stay inside the visible area clear of the floating chrome, or the camera moves
   so they are fully visible. Fails on 256b871: the free-spot search walks the new section
   under the bottom dock and nothing follows. */
test("M6: a section insert stays clear of the dock or the camera follows", async ({ page }) => {
  await openBlank(page);
  // A wall of content around the view centre pushes the free-spot search far down, past the
  // dock, on the unfixed build.
  await page.evaluate(() => {
    const t = window.__blancoTest!;
    t.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 120, y: 100, w: 1200, h: 700, r: 0 },
    });
  });
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "More", exact: true })
    .click();
  await page
    .getByRole("menu", { name: "More tools" })
    .getByRole("menuitem", { name: "Section", exact: true })
    .press("Enter");
  await page.keyboard.press("Enter");
  await expect
    .poll(async () => (await state(page)).scene.nodes.some(({ type }) => type === "core.section"))
    .toBe(true);
  const section = (await state(page)).scene.nodes.find(({ type }) => type === "core.section")!;
  const camera = (await state(page)).camera;
  const screen = {
    x: section.pose.x * camera.zoom + camera.offsetX,
    y: section.pose.y * camera.zoom + camera.offsetY,
    w: section.pose.w * camera.zoom,
    h: section.pose.h * camera.zoom,
  };
  const dock = await page.locator(".blanco-dock").boundingBox();
  if (!dock) throw new Error("Dock not found");
  const header = await page.locator("header.blanco-header").boundingBox();
  const intersectsDock =
    screen.x < dock.x + dock.width &&
    dock.x < screen.x + screen.w &&
    screen.y < dock.y + dock.height &&
    dock.y < screen.y + screen.h;
  // Either the section is clear of the chrome, or the camera moved so it is fully visible
  // inside the area between header and dock.
  const clear =
    !intersectsDock &&
    header !== null &&
    screen.y >= header.y + header.height &&
    screen.y + screen.h <= 900 &&
    screen.x >= 0 &&
    screen.x + screen.w <= 1440;
  expect(clear).toBe(true);
});
