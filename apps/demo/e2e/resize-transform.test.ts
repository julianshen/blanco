import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

async function openBlank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

interface Pose {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly r: number;
}

interface State {
  readonly camera: { zoom: number; offsetX: number; offsetY: number };
  readonly selection: readonly string[];
  readonly writes: number;
  readonly preview: {
    readonly nodes: readonly { readonly pose: Pose }[];
  } | null;
}

const state = (page: Page): Promise<State> =>
  page.evaluate(() => ({
    camera: window.__blancoTest!.camera(),
    selection: [...window.__blancoTest!.selection()],
    writes: window.__blancoTest!.writes(),
    preview: window.__blancoTest!.preview(),
  }));

const toScreen = (
  camera: { zoom: number; offsetX: number; offsetY: number },
  world: { readonly x: number; readonly y: number },
): { x: number; y: number } => ({
  x: world.x * camera.zoom + camera.offsetX,
  y: world.y * camera.zoom + camera.offsetY,
});

async function seed(page: Page, pose: Pose): Promise<void> {
  await page.evaluate(({ x, y, w, h, r }) => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.rect",
      pose: { x, y, w, h, r },
    });
  }, pose);
  await expect
    .poll(async () => page.evaluate(() => window.__blancoTest!.snapshot().nodes.length))
    .toBe(1);
}

async function selectByClick(page: Page, pose: Pose): Promise<void> {
  const camera = (await state(page)).camera;
  const centre = toScreen(camera, { x: pose.x + pose.w / 2, y: pose.y + pose.h / 2 });
  await page.mouse.click(centre.x, centre.y);
  await expect.poll(async () => (await state(page)).selection.length).toBe(1);
}

/* G-17, hard rules 6 and 12: the selected object gets fixed-screen-size corner, edge and rotate
   handles; a resize is one transaction with previews outside history. Fails on 5245901: Konva
   reports no Transformer, so dragging a corner moves the object instead. */
test("G-17: dragging a corner handle resizes in one transaction", async ({ page }) => {
  const pose: Pose = { x: 300, y: 300, w: 200, h: 100, r: 0 };
  await openBlank(page);
  await seed(page, pose);
  await selectByClick(page, pose);
  const before = await state(page);
  const camera = before.camera;
  const corner = toScreen(camera, { x: pose.x + pose.w, y: pose.y + pose.h });
  await page.mouse.move(corner.x, corner.y);
  await page.mouse.down();
  await page.mouse.move(corner.x + 60, corner.y + 40, { steps: 5 });
  const during = await state(page);
  expect(during.preview?.nodes[0]?.pose.w).toBeGreaterThan(pose.w);
  expect(during.writes).toBe(before.writes);
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).writes).toBe(before.writes + 1);
  const resized = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.pose);
  expect(resized.x).toBe(pose.x);
  expect(resized.y).toBe(pose.y);
  expect(resized.w).toBeCloseTo(pose.w + 60, 6);
  expect(resized.h).toBeCloseTo(pose.h + 40, 6);
  expect(resized.r).toBe(0);
  expect((await state(page)).preview).toBeNull();
});

test("G-17: dragging an edge handle resizes one side", async ({ page }) => {
  const pose: Pose = { x: 300, y: 300, w: 200, h: 100, r: 0 };
  await openBlank(page);
  await seed(page, pose);
  await selectByClick(page, pose);
  const camera = (await state(page)).camera;
  const edge = toScreen(camera, { x: pose.x + pose.w, y: pose.y + pose.h / 2 });
  const before = await state(page);
  await page.mouse.move(edge.x, edge.y);
  await page.mouse.down();
  await page.mouse.move(edge.x + 50, edge.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).writes).toBe(before.writes + 1);
  const resized = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.pose);
  expect(resized.w).toBeCloseTo(pose.w + 50, 6);
  expect(resized.h).toBeCloseTo(pose.h, 6);
  expect(resized.x).toBe(pose.x);
  expect(resized.y).toBe(pose.y);
});

test("G-17: Shift keeps the aspect ratio while resizing", async ({ page }) => {
  const pose: Pose = { x: 300, y: 300, w: 200, h: 100, r: 0 };
  await openBlank(page);
  await seed(page, pose);
  await selectByClick(page, pose);
  const camera = (await state(page)).camera;
  const corner = toScreen(camera, { x: pose.x + pose.w, y: pose.y + pose.h });
  const before = await state(page);
  await page.keyboard.down("Shift");
  await page.mouse.move(corner.x, corner.y);
  await page.mouse.down();
  await page.mouse.move(corner.x + 60, corner.y + 40, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect.poll(async () => (await state(page)).writes).toBe(before.writes + 1);
  const resized = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.pose);
  expect(resized.w).toBeCloseTo(pose.w + 60, 6);
  expect(resized.h).toBeCloseTo((pose.w + 60) / 2, 6);
});

test("G-17: the rotate handle rotates the object about its centre", async ({ page }) => {
  const pose: Pose = { x: 300, y: 300, w: 200, h: 100, r: 0 };
  await openBlank(page);
  await seed(page, pose);
  await selectByClick(page, pose);
  const camera = (await state(page)).camera;
  const centre = toScreen(camera, { x: pose.x + pose.w / 2, y: pose.y + pose.h / 2 });
  const start = { x: centre.x, y: centre.y + pose.h / 2 + 24 }; // rotate handle sits below the bottom edge
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x - 50, start.y - 50, { steps: 5 });
  await page.mouse.up();
  const rotated = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.pose);
  expect(rotated.r).toBeGreaterThan(0.3);
  expect(rotated.r).toBeLessThan(1.6);
  expect(rotated.x).toBe(pose.x);
  expect(rotated.y).toBe(pose.y);
  expect(rotated.w).toBe(pose.w);
  expect(rotated.h).toBe(pose.h);
});

/* The handle hit area is fixed in screen pixels: the same world offset is a handle at 50% zoom
   and a plain move at 200% zoom. Fails when handle sizes scale with zoom. */
test("G-17: handle hit areas keep their screen size across zoom", async ({ page }) => {
  const pose: Pose = { x: 300, y: 300, w: 200, h: 100, r: 0 };
  await openBlank(page);
  await seed(page, pose);
  const centreAt = async (): Promise<{ x: number; y: number }> => {
    const camera = (await state(page)).camera;
    return toScreen(camera, { x: pose.x + pose.w / 2, y: pose.y + pose.h / 2 });
  };
  // Zoom out to 50%, anchored on the object so it stays reachable.
  const centre = await centreAt();
  await page
    .locator("[data-blanco-stage]")
    .dispatchEvent("wheel", { clientX: centre.x, clientY: centre.y, deltaY: 347, ctrlKey: true });
  let camera = (await state(page)).camera;
  expect(camera.zoom).toBeGreaterThan(0.45);
  expect(camera.zoom).toBeLessThan(0.55);
  await selectByClick(page, pose);
  const before = await state(page);
  // 14 world units from the corner is 10 screen px at 50% zoom: still a handle.
  const near = toScreen(camera, { x: pose.x + pose.w + 14, y: pose.y + pose.h + 14 });
  await page.mouse.move(near.x, near.y);
  await page.mouse.down();
  await page.mouse.move(near.x + 30, near.y + 20, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).writes).toBe(before.writes + 1);
  const resized = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.pose);
  expect(resized.w).toBeGreaterThan(pose.w);
  expect(resized.x).toBeCloseTo(pose.x, 6);

  // Zoom in to 200%: 20 world units inside the resized corner is 40 screen px, well outside
  // the fixed hit area, so the same gesture is a move, not a resize.
  const centreIn = await centreAt();
  await page.locator("[data-blanco-stage]").dispatchEvent("wheel", {
    clientX: centreIn.x,
    clientY: centreIn.y,
    deltaY: -693,
    ctrlKey: true,
  });
  camera = (await state(page)).camera;
  expect(camera.zoom).toBeGreaterThan(1.9);
  expect(camera.zoom).toBeLessThan(2.1);
  await selectByClick(page, resized);
  const afterZoom = await state(page);
  const inside = toScreen(camera, { x: resized.x + resized.w - 20, y: resized.y + resized.h - 20 });
  await page.mouse.move(inside.x, inside.y);
  await page.mouse.down();
  await page.mouse.move(inside.x + 40, inside.y + 30, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).writes).toBe(afterZoom.writes + 1);
  const moved = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.pose);
  expect(moved.w).toBe(resized.w);
  expect(moved.h).toBe(resized.h);
  expect(moved.x).toBeGreaterThan(resized.x);
});

test("G-17: a locked object shows no handles and a corner drag does nothing", async ({ page }) => {
  const pose: Pose = { x: 300, y: 300, w: 200, h: 100, r: 0 };
  await openBlank(page);
  await seed(page, pose);
  await page.evaluate(() => {
    const id = window.__blancoTest!.snapshot().nodes[0]!.id;
    window.__blancoTest!.execute("core.lock.set", { ids: [id], locked: true });
  });
  await selectByClick(page, pose);
  // Selection can precede the queued lock write. Count both creation and lock before dragging.
  await expect.poll(async () => (await state(page)).writes).toBe(2);
  const before = await state(page);
  const camera = before.camera;
  const corner = toScreen(camera, { x: pose.x + pose.w, y: pose.y + pose.h });
  await page.mouse.move(corner.x, corner.y);
  await page.mouse.down();
  await page.mouse.move(corner.x + 60, corner.y + 40, { steps: 4 });
  await page.mouse.up();
  const after = await state(page);
  expect(after.writes).toBe(before.writes);
  const locked = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.pose);
  expect(locked).toEqual(pose);
});

/* The drawn handle square is handle.size (8 px) wide on screen at every zoom, so its opaque
   overlay run stays put while world sizes change. Measured on the overlay canvas. */
test("G-17: drawn handles keep their size.handle.size screen width across zoom", async ({
  page,
}) => {
  const pose: Pose = { x: 300, y: 300, w: 200, h: 100, r: 0 };
  await openBlank(page);
  await seed(page, pose);
  const centreOf = async (): Promise<{ x: number; y: number }> => {
    const camera = (await state(page)).camera;
    return toScreen(camera, { x: pose.x + pose.w / 2, y: pose.y + pose.h / 2 });
  };
  const measure = async (): Promise<number> => {
    await selectByClick(page, pose);
    const camera = (await state(page)).camera;
    const corner = toScreen(camera, { x: pose.x + pose.w, y: pose.y + pose.h });
    // Three pixels above the bottom edge: clear of the selection outline stroke.
    const y = Math.round(corner.y) - 3;
    const x = Math.round(corner.x);
    let width = 0;
    await expect
      .poll(async () => {
        width = await page.evaluate(
          ({ x, y }) => {
            // The grid layer is prepended and the overlay is added last in the stage container.
            const overlay = document.querySelector<HTMLCanvasElement>(
              "[data-blanco-stage] canvas:last-of-type",
            );
            if (!overlay) throw new Error("Overlay canvas not found");
            const context = overlay.getContext("2d");
            if (!context) throw new Error("No 2d context");
            const row = context.getImageData(x - 40, y, 80, 1).data;
            let start = -1;
            let end = -1;
            for (let i = 0; i < 80; i += 1) {
              if (row[i * 4 + 3]! > 80) {
                if (start === -1) start = i;
                end = i;
              }
            }
            return start === -1 ? 0 : end - start + 1;
          },
          { x, y },
        );
        return width;
      })
      .toBeGreaterThan(0);
    return width;
  };

  const at = async (deltaY: number): Promise<number> => {
    const centre = await centreOf();
    await page
      .locator("[data-blanco-stage]")
      .dispatchEvent("wheel", { clientX: centre.x, clientY: centre.y, deltaY, ctrlKey: true });
    return measure();
  };

  const at100 = await measure();
  const at50 = await at(347);
  const camera = (await state(page)).camera;
  expect(camera.zoom).toBeGreaterThan(0.45);
  expect(camera.zoom).toBeLessThan(0.55);
  const at200 = await at(-693);
  const zoomed = (await state(page)).camera;
  expect(zoomed.zoom).toBeGreaterThan(1.9);
  expect(zoomed.zoom).toBeLessThan(2.1);
  // 8 px square plus the 1 px ring stroke on each side, at every zoom.
  expect(at100).toBeGreaterThanOrEqual(8);
  expect(at100).toBeLessThanOrEqual(11);
  expect(at50).toBeGreaterThanOrEqual(8);
  expect(at50).toBeLessThanOrEqual(11);
  expect(at200).toBeGreaterThanOrEqual(8);
  expect(at200).toBeLessThanOrEqual(11);
});
