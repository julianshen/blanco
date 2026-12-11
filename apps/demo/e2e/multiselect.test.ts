import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

interface Pose {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly r: number;
}

interface Node {
  readonly id: string;
  readonly type: string;
  readonly pose: Pose;
}

const state = (page: Page) =>
  page.evaluate(() => ({
    scene: window.__blancoTest!.snapshot(),
    camera: window.__blancoTest!.camera(),
    selection: [...window.__blancoTest!.selection()],
    writes: window.__blancoTest!.writes(),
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

async function seed(page: Page): Promise<{ a: Node; b: Node }> {
  await expect.poll(() => page.evaluate(() => Boolean(window.__blancoTest))).toBe(true);
  await page.evaluate(() => {
    const t = window.__blancoTest!;
    t.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 300, y: 300, w: 100, h: 80, r: 0 },
    });
    t.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 500, y: 300, w: 100, h: 80, r: 0 },
    });
  });
  const nodes = (await state(page)).scene.nodes;
  const a = nodes[0]!;
  const b = nodes[1]!;
  return { a, b };
}

const centre = (pose: Pose): { x: number; y: number } => ({
  x: pose.x + pose.w / 2,
  y: pose.y + pose.h / 2,
});

/* N2: dragging on empty canvas with the Select tool draws a marquee and selects what it
   touches. Fails on 8bcbeb7: an empty-canvas drag draws no marquee and selects nothing. */
test("N2: an empty-canvas drag selects the objects it touches", async ({ page }) => {
  await openBlank(page);
  const { a, b } = await seed(page);
  await page.mouse.move(250, 250);
  await page.mouse.down();
  await page.mouse.move(640, 420, { steps: 6 });
  await page.mouse.up();
  const selection = (await state(page)).selection.sort();
  expect(selection).toEqual([a.id, b.id].sort());
});

test("N2: a marquee touching part of an object selects it", async ({ page }) => {
  await openBlank(page);
  const { a } = await seed(page);
  // The marquee crosses only the lower-left corner region of a.
  await page.mouse.move(250, 330);
  await page.mouse.down();
  await page.mouse.move(340, 420, { steps: 4 });
  await page.mouse.up();
  expect((await state(page)).selection).toEqual([a.id]);
});

test("N2: Shift+click adds and removes from the selection", async ({ page }) => {
  await openBlank(page);
  const { a, b } = await seed(page);
  const cam = (await state(page)).camera;
  const at = (pose: Pose) => toScreen(cam, centre(pose));
  await page.mouse.click(at(a.pose).x, at(a.pose).y);
  expect((await state(page)).selection).toEqual([a.id]);
  await page.keyboard.down("Shift");
  await page.mouse.click(at(b.pose).x, at(b.pose).y);
  await page.keyboard.up("Shift");
  expect((await state(page)).selection.sort()).toEqual([a.id, b.id].sort());
  await page.keyboard.down("Shift");
  await page.mouse.click(at(b.pose).x, at(b.pose).y);
  await page.keyboard.up("Shift");
  expect((await state(page)).selection).toEqual([a.id]);
});

test("N2: Shift+marquee adds to the selection", async ({ page }) => {
  await openBlank(page);
  const { a, b } = await seed(page);
  const cam = (await state(page)).camera;
  const at = toScreen(cam, centre(a.pose));
  await page.mouse.click(at.x, at.y);
  await page.keyboard.down("Shift");
  // Start below the selection bar, which sits over the strip above the selected object.
  await page.mouse.move(470, 330);
  await page.mouse.down();
  await page.mouse.move(640, 420, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  expect((await state(page)).selection.sort()).toEqual([a.id, b.id].sort());
});

/* Multi-selection moves as one gesture and one transaction. Fails on 8bcbeb7: a multi-selection
   cannot be made in the first place, and drags move only the pressed object. */
for (const centreGrab of [false, true])
  test(
    "N2: a multi-selection moves as one gesture in one transaction " +
      (centreGrab ? "across the row from the centre" : "diagonally from the body"),
    async ({ page }) => {
      await openBlank(page);
      const { a, b } = await seed(page);
      const cam = (await state(page)).camera;
      await page.mouse.move(250, 250);
      await page.mouse.down();
      await page.mouse.move(640, 420, { steps: 6 });
      await page.mouse.up();
      expect((await state(page)).selection.sort()).toEqual([a.id, b.id].sort());
      const before = await state(page);
      const from = toScreen(cam, centre(a.pose));
      if (!centreGrab) from.x += 16;
      const dx = centreGrab ? 40 : 60,
        dy = centreGrab ? 60 : 40;
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + dx, from.y + dy, { steps: 5 });
      await expect
        .poll(() => page.evaluate(() => window.__blancoTest!.preview()?.nodes.length))
        .toBe(2);
      await expect(page.locator("[data-blanco-dimensions]")).toHaveCount(0);
      await page.mouse.up();
      await expect.poll(async () => (await state(page)).writes).toBe(before.writes + 1);
      const nodes = (await state(page)).scene.nodes;
      expect(nodes[0]!.pose.x).toBe(a.pose.x + dx);
      expect(nodes[0]!.pose.y).toBe(a.pose.y + dy);
      expect(nodes[1]!.pose.x).toBe(b.pose.x + dx);
      expect(nodes[1]!.pose.y).toBe(b.pose.y + dy);
      await expect(page.getByRole("status", { name: "Object dimensions" })).toBeEmpty();
    },
  );
