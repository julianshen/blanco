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

async function seedRotated(page: Page, degrees: number): Promise<Pose> {
  await expect.poll(() => page.evaluate(() => Boolean(window.__blancoTest))).toBe(true);
  await page.evaluate(
    (r) => {
      window.__blancoTest!.execute("core.node.create", {
        type: "core.rect",
        pose: { x: 1000, y: 400, w: 200, h: 120, r },
      });
    },
    (degrees * Math.PI) / 180,
  );
  return (await state(page)).scene.nodes[0]!.pose;
}

async function select(page: Page, pose: Pose): Promise<void> {
  const cam = (await state(page)).camera;
  const at = toScreen(cam, { x: pose.x + pose.w / 2, y: pose.y + pose.h / 2 });
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await state(page)).selection.length).toBe(1);
}

const rotatedCorners = (pose: Pose): { x: number; y: number }[] => {
  const cos = Math.cos(pose.r);
  const sin = Math.sin(pose.r);
  const cx = pose.x + pose.w / 2;
  const cy = pose.y + pose.h / 2;
  return [
    { x: 0, y: 0 },
    { x: pose.w, y: 0 },
    { x: pose.w, y: pose.h },
    { x: 0, y: pose.h },
  ].map(({ x, y }) => {
    const dx = x - pose.w / 2;
    const dy = y - pose.h / 2;
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  });
};

/** Purple selection-stroke pixel (focus.ring) near a canvas point. */
const purpleNear = (page: Page, at: { x: number; y: number }, radius = 3): Promise<boolean> =>
  page.evaluate(
    ({ x, y, radius }) => {
      const overlay = document.querySelector<HTMLCanvasElement>(
        "[data-blanco-stage] canvas:last-of-type",
      );
      if (!overlay) throw new Error("Overlay canvas not found");
      const context = overlay.getContext("2d");
      if (!context) throw new Error("No 2d context");
      const data = context.getImageData(
        Math.round(x) - radius,
        Math.round(y) - radius,
        radius * 2 + 1,
        radius * 2 + 1,
      ).data;
      for (let i = 0; i < data.length; i += 4)
        if (data[i + 3]! > 120 && data[i]! < 150 && data[i + 1]! < 130 && data[i + 2]! > 150)
          return true;
      return false;
    },
    { x: at.x, y: at.y, radius },
  );

/* N5: on a rotated shape the selection outline matches the shape at every angle. Fails on
   8bcbeb7: the frame is drawn at about twice the angle, so no stroke sits on the shape's
   corners and a stale stroke sits at the doubled-angle frame instead. */
for (const degrees of [20, 45]) {
  test(`N5: the selection outline matches a ${String(degrees)}° rotated shape`, async ({
    page,
  }) => {
    await openBlank(page);
    const pose = await seedRotated(page, degrees);
    await select(page, pose);
    const cam = (await state(page)).camera;
    for (const corner of rotatedCorners(pose)) {
      const at = toScreen(cam, corner);
      // Radius 5 reaches the handle ring drawn over the outline at each corner. The stroke
      // appears once the redraw lands; poll the observable presence. [TASK-139 pattern]
      await expect.poll(async () => purpleNear(page, at, 5)).toBe(true);
    }
    // The doubled-angle frame would put corners at the axis-aligned bounding box corners,
    // which no rotated corner of a 200 × 120 shape shares.
    const xs = rotatedCorners(pose).map(({ x }) => x);
    const ys = rotatedCorners(pose).map(({ y }) => y);
    const bboxCorners = [
      { x: Math.min(...xs), y: Math.min(...ys) },
      { x: Math.max(...xs), y: Math.max(...ys) },
    ];
    for (const corner of bboxCorners) {
      const at = toScreen(cam, corner);
      expect(await purpleNear(page, at, 2)).toBe(false);
    }
  });
}

/* N5: the drawn corner handle of a rotated shape resizes it. Fails on 8bcbeb7: the drawn
   handle is not where the hit test looks, so the drag moves or deselects instead. */
test("N5: the drawn corner handle of a rotated shape resizes it", async ({ page }) => {
  await openBlank(page);
  const pose = await seedRotated(page, 45);
  await select(page, pose);
  const cam = (await state(page)).camera;
  const corners = rotatedCorners(pose);
  const se = toScreen(cam, corners[2]!);
  await page.mouse.move(se.x, se.y);
  await page.mouse.down();
  await page.mouse.move(se.x + 40, se.y + 30, { steps: 4 });
  await page.mouse.up();
  const after = (await state(page)).scene.nodes[0]!.pose;
  const kept = rotatedCorners(after)[0]!;
  const anchor = corners[0]!;
  expect(Math.hypot(kept.x - anchor.x, kept.y - anchor.y)).toBeLessThan(1e-6);
  // The drag projects onto the rotated local axes: width follows ex, height follows ey.
  const cos = Math.cos(pose.r);
  const sin = Math.sin(pose.r);
  expect(after.w).toBeCloseTo(pose.w + 40 * cos + 30 * sin, 4);
  expect(after.h).toBeCloseTo(pose.h - 40 * sin + 30 * cos, 4);
  expect(after.r).toBeCloseTo(pose.r, 9);
});

/* N5: drawn handles keep their fixed screen size on a rotated shape at 50% and 200% zoom.
   The white interior of the south-east handle is measured on the overlay canvas. */
test("N5: drawn handles on a rotated shape keep their screen size across zoom", async ({
  page,
}) => {
  await openBlank(page);
  const pose = await seedRotated(page, 45);
  const centreOf = async (): Promise<{ x: number; y: number }> => {
    const camera = (await state(page)).camera;
    return toScreen(camera, { x: pose.x + pose.w / 2, y: pose.y + pose.h / 2 });
  };
  const readHandleRun = async (): Promise<number> => {
    const cam = (await state(page)).camera;
    const se = toScreen(cam, rotatedCorners(pose)[2]!);
    const x = Math.round(se.x);
    const y = Math.round(se.y);
    return page.evaluate(
      ({ x, y }) => {
        const overlay = document.querySelector<HTMLCanvasElement>(
          "[data-blanco-stage] canvas:last-of-type",
        );
        if (!overlay) throw new Error("Overlay canvas not found");
        const context = overlay.getContext("2d");
        if (!context) throw new Error("No 2d context");
        const row = context.getImageData(x - 40, y, 80, 1).data;
        let run = 0;
        let best = 0;
        for (let i = 0; i < 80; i += 1) {
          const white =
            row[i * 4 + 3]! > 200 &&
            row[i * 4]! > 240 &&
            row[i * 4 + 1]! > 240 &&
            row[i * 4 + 2]! > 240;
          run = white ? run + 1 : 0;
          best = Math.max(best, run);
        }
        return best;
      },
      { x, y },
    );
  };
  // The white interior of the drawn handle appears once the redraw after the selection lands;
  // poll the observable presence instead of reading once. [TASK-139 pattern]
  const measure = async (): Promise<number> => {
    await select(page, pose);
    let width = 0;
    await expect
      .poll(async () => {
        width = await readHandleRun();
        return width;
      })
      .toBeGreaterThan(0);
    return width;
  };

  const at100 = await measure();
  const centre = await centreOf();
  await page
    .locator("[data-blanco-stage]")
    .dispatchEvent("wheel", { clientX: centre.x, clientY: centre.y, deltaY: 347, ctrlKey: true });
  expect((await state(page)).camera.zoom).toBeGreaterThan(0.45);
  expect((await state(page)).camera.zoom).toBeLessThan(0.55);
  const at50 = await measure();
  const centreIn = await centreOf();
  await page.locator("[data-blanco-stage]").dispatchEvent("wheel", {
    clientX: centreIn.x,
    clientY: centreIn.y,
    deltaY: -693,
    ctrlKey: true,
  });
  expect((await state(page)).camera.zoom).toBeGreaterThan(1.9);
  expect((await state(page)).camera.zoom).toBeLessThan(2.1);
  const at200 = await measure();
  for (const run of [at100, at50, at200]) {
    // 8 px handle square minus the 1 px ring stroke on each side, at every zoom.
    expect(run).toBeGreaterThanOrEqual(4);
    expect(run).toBeLessThanOrEqual(9);
  }
});
