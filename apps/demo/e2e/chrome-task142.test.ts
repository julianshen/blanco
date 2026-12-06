import { expect, test, type Page } from "@playwright/test";
import { writeNativeFile } from "@blanco/export";
import type { Scene, SceneNode } from "@blanco/model";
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

async function openBlankStickyScene(page: Page): Promise<void> {
  const node: SceneNode = {
    id: "n1",
    type: "core.sticky",
    v: 1,
    parentId: null,
    order: "a",
    pose: { x: 260, y: 240, w: 160, h: 160, r: 0 },
    props: { color: "yellow" },
    texts: { body: "" },
    assetIds: [],
  };
  const scene: Scene = {
    format: "blanco",
    version: 1,
    id: "task142-fixture",
    title: "TASK-142 fixture",
    assets: [],
    nodes: [node],
    edges: [],
  };
  const file = writeNativeFile(scene, new Map());
  if (!file.ok) throw new Error(file.problem.message);
  await page.goto("/");
  await page.getByLabel("Import file").setInputFiles({
    name: "task142.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(file.value),
  });
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await expect(canvas(page)).toBeVisible();
}

test("M7: choosing an item from Selection bar More or Fill returns focus to canvas so Escape deselects", async ({
  page,
}) => {
  await loadBoard(page);
  const pt = await screenPoint(page, 470, 375);
  await page.mouse.click(pt.x, pt.y);
  await expect.poll(() => page.evaluate(() => window.__blancoTest?.selection())).toEqual(["left"]);

  const bar = page.getByRole("toolbar", { name: "Selection style" });
  await bar.getByRole("button", { name: "Selection actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(3);

  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__blancoTest?.selection())).toEqual([]);
});

test("M9: Inspector text field updates canvas while typing and one edit session is one undo step", async ({
  page,
}) => {
  await openBlankStickyScene(page);
  const pt = await screenPoint(page, 340, 320);
  await page.mouse.click(pt.x, pt.y);
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details", exact: true })
    .click();

  const body = page.getByRole("complementary", { name: "Inspector" }).getByLabel("body");
  await expect(body).toBeVisible();

  const countTextPixels = () =>
    page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>("[data-blanco-stage] canvas");
      if (!c) return 0;
      const ctx = c.getContext("2d");
      if (!ctx) return 0;
      const cam = window.__blancoTest!.camera();
      const x = Math.round(270 * cam.zoom + cam.offsetX);
      const y = Math.round(250 * cam.zoom + cam.offsetY);
      const w = Math.round(140 * cam.zoom);
      const h = Math.round(120 * cam.zoom);
      const data = ctx.getImageData(x, y, w, h).data;
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) {
        if ((data[i] ?? 255) < 120 && (data[i + 1] ?? 255) < 120 && (data[i + 2] ?? 255) < 120) {
          dark++;
        }
      }
      return dark;
    });

  await expect.poll(countTextPixels).toBe(0);

  await body.click();
  await page.keyboard.type("Hello ");
  await expect(body).toBeFocused();

  // Canvas model must update while typing, well before the 500 ms idle timer or blur
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]?.texts["body"]), {
      timeout: 200,
    })
    .toBe("Hello ");
  await expect.poll(countTextPixels).toBeGreaterThan(20);

  // Even after a pause and a second burst in the same edit session, one undo reverts all of it
  await page.waitForTimeout(600);
  await page.keyboard.type("world");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]?.texts["body"]))
    .toBe("Hello world");

  // Blur and undo: entire edit session must revert in one undo step
  await canvas(page).click({ position: { x: 40, y: 120 } });
  await page.keyboard.press("ControlOrMeta+z");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]?.texts["body"] ?? ""))
    .toBe("");
});

test("N16: opening Search while Inspector is open does not overlap Inspector", async ({ page }) => {
  await loadBoard(page);
  const pt = await screenPoint(page, 470, 375);
  await page.mouse.click(pt.x, pt.y);
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details", exact: true })
    .click();

  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector).toBeVisible();

  await page.getByRole("button", { name: "Search" }).click();
  const searchPanel = page.locator(".blanco-search-panel");
  await expect(searchPanel).toBeVisible();
  await expect(inspector).toHaveCount(0);
});

test("N19 toolbar: phone dock has no empty slot between Sticky and More", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loadBoard(page);
  const dock = page.getByRole("toolbar", { name: "Phone tools" });
  await expect(dock).toBeVisible();
  const sticky = await dock.getByRole("button", { name: "Sticky" }).boundingBox();
  const more = await dock.getByRole("button", { name: "More" }).boundingBox();
  if (!sticky || !more) throw new Error("Missing phone dock buttons");
  expect(more.x - (sticky.x + sticky.width)).toBeLessThan(sticky.width / 2);
});
