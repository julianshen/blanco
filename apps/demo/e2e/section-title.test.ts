import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

const state = (page: Page) =>
  page.evaluate(() => ({
    scene: window.__blancoTest!.snapshot(),
    camera: window.__blancoTest!.camera(),
  }));

const toScreen = (
  camera: { zoom: number; offsetX: number; offsetY: number },
  p: { readonly x: number; readonly y: number },
): { x: number; y: number } => ({
  x: p.x * camera.zoom + camera.offsetX,
  y: p.y * camera.zoom + camera.offsetY,
});

async function openBlank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

/* N13: Enter in a section title commits the title instead of storing a trailing newline.
   Fails on 8bcbeb7: the newline is stored and the editor stays open. */
test("N13: Enter commits a section title without a trailing newline", async ({ page }) => {
  await openBlank(page);
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "More", exact: true })
    .click();
  await page
    .getByRole("menu", { name: "More tools" })
    .getByRole("menuitem", { name: "Section", exact: true })
    .click();
  await expect.poll(async () => (await state(page)).scene.nodes.length).toBe(1);
  const section = (await state(page)).scene.nodes[0]!;
  const camera = (await state(page)).camera;
  // The title strip is the top 32 px of the section.
  const at = toScreen(camera, { x: section.pose.x + 60, y: section.pose.y + 16 });
  await page.mouse.dblclick(at.x, at.y);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();
  await page.keyboard.type("Launch plan");
  // A newline can still reach the field (insertText, paste); Enter must strip it on commit.
  await page.keyboard.insertText("\n");
  await page.keyboard.press("Enter");
  await expect(editor).toBeHidden();
  await expect
    .poll(async () => (await state(page)).scene.nodes[0]!.texts["title"])
    .toBe("Launch plan");
});
