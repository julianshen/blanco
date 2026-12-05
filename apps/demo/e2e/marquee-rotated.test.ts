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
  }));

async function openBlank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await expect.poll(() => page.evaluate(() => Boolean(window.__blancoTest))).toBe(true);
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

/* M8: the marquee preview and the final selection use the same hit rule, including rotated
   shapes. A marquee that touches only the rotated shape's empty bounding-box corner must not
   select it — live during the drag (the preview) and on release (the result). Fails on
   256b871, where the result selects on the axis-aligned bounds. */

test("M8: a marquee over a rotated shape's empty bounds corner selects nothing", async ({
  page,
}) => {
  await openBlank(page);
  await page.evaluate(() => {
    const t = window.__blancoTest!;
    t.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 900, y: 400, w: 200, h: 120, r: Math.PI / 4 },
    });
  });
  await page.mouse.click(500, 300);
  const pose = (await state(page)).scene.nodes[0]!.pose;
  const cam = (await state(page)).camera;
  const corners = rotatedCorners(pose).map((point) => ({
    x: point.x * cam.zoom + cam.offsetX,
    y: point.y * cam.zoom + cam.offsetY,
  }));
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  // The marquee crosses the bounding-box corner that no rotated corner occupies.
  const bboxTopLeft = { x: Math.min(...xs), y: Math.min(...ys) };
  // The marquee covers only the bounding-box corner, small enough in world units at the
  // settled zoom that it cannot reach the drawn rotated shape's nearest point.
  // 4 screen px keep the marquee inside the empty corner even at the fitted zoom.
  const screenInset = 12;
  await page.mouse.move(bboxTopLeft.x - screenInset, bboxTopLeft.y - screenInset);
  await page.mouse.down();
  await page.mouse.move(bboxTopLeft.x + 4, bboxTopLeft.y + 4, { steps: 2 });
  expect((await state(page)).selection).toEqual([]);
  await page.mouse.up();
  expect((await state(page)).selection).toEqual([]);
});

test("M8: a marquee over the drawn rotated shape selects it", async ({ page }) => {
  await openBlank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 900, y: 400, w: 200, h: 120, r: Math.PI / 4 },
    });
  });
  await page.mouse.click(500, 300);
  const pose = (await state(page)).scene.nodes[0]!.pose;
  const cam = (await state(page)).camera;
  // The shape's centre is inside the drawn rotated shape.
  const centre = {
    x: (pose.x + pose.w / 2) * cam.zoom + cam.offsetX,
    y: (pose.y + pose.h / 2) * cam.zoom + cam.offsetY,
  };
  await page.mouse.move(centre.x - 300, centre.y - 100);
  await page.mouse.down();
  await page.mouse.move(centre.x + 100, centre.y + 60, { steps: 4 });
  await expect
    .poll(async () => (await state(page)).selection)
    .toEqual([(await state(page)).scene.nodes[0]!.id]);
  await page.mouse.up();
  expect((await state(page)).selection).toEqual([(await state(page)).scene.nodes[0]!.id]);
});
