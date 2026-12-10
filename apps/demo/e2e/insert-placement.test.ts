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

interface Node {
  readonly id: string;
  readonly type: string;
  readonly pose: Pose;
}

const nodes = (page: Page): Promise<readonly Node[]> =>
  page.evaluate(() => window.__blancoTest!.snapshot().nodes);

const intersects = (a: Pose, b: Pose): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/* G-17: dock inserts land at the view centre and step aside to the first free spot, so a new
   object never fully covers an existing one. Fails on 5245901:
   the dock uses a fixed cascade position that overlaps objects at the view centre. */
test("G-17: a dock insert steps aside from an object at the view centre", async ({ page }) => {
  await openBlank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 640, y: 370, w: 160, h: 160, r: 0 },
    });
  });
  await expect.poll(async () => (await nodes(page)).length).toBe(1);
  const seeded = (await nodes(page))[0]!;
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "Sticky note", exact: true })
    .click();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await nodes(page)).length).toBe(2);
  const inserted = (await nodes(page)).find(({ id }) => id !== seeded.id);
  expect(inserted).toBeDefined();
  expect(intersects(inserted!.pose, seeded.pose)).toBe(false);
  // It still lands near the view centre rather than in a far corner.
  const centre = {
    x: inserted!.pose.x + inserted!.pose.w / 2,
    y: inserted!.pose.y + inserted!.pose.h / 2,
  };
  expect(Math.abs(centre.x - 720)).toBeLessThan(400);
  expect(Math.abs(centre.y - 450)).toBeLessThan(400);
});

test("G-17: an insert on an empty board is centred on the view", async ({ page }) => {
  await openBlank(page);
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "Sticky note", exact: true })
    .click();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await nodes(page)).length).toBe(1);
  const camera = await page.evaluate(() => window.__blancoTest!.camera());
  const centre = {
    x: (1440 / 2 - camera.offsetX) / camera.zoom,
    y: (900 / 2 - camera.offsetY) / camera.zoom,
  };
  const sticky = (await nodes(page))[0]!;
  expect(sticky.pose.x + sticky.pose.w / 2).toBeCloseTo(centre.x, 6);
  expect(sticky.pose.y + sticky.pose.h / 2).toBeCloseTo(centre.y, 6);
});

test("G-17 M1: duplicate offsets beside the right edge and paste finds free space", async ({
  page,
}) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await openBlank(page);
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "Sticky note", exact: true })
    .click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  const [sticky] = await nodes(page);
  if (!sticky) throw new Error("Missing sticky");
  await page.mouse.move(sticky.pose.x + sticky.pose.w / 2, sticky.pose.y + sticky.pose.h / 2);
  await page.mouse.down();
  await page.mouse.move(1340, 450, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await nodes(page))[0]?.pose.x).toBe(1340 - sticky.pose.w / 2);
  await page.keyboard.press("ControlOrMeta+d");
  await expect.poll(async () => (await nodes(page)).length).toBe(2);
  const [first, copy] = await nodes(page);
  if (!first || !copy) throw new Error("Missing duplicate");
  expect(copy.pose).toMatchObject({ x: first.pose.x + 16, y: first.pose.y + 16 });
  expect(copy.pose.x).toBeGreaterThanOrEqual(0);
  expect(copy.pose.x + copy.pose.w).toBeLessThanOrEqual(1440);
  expect(copy.pose.y).toBeGreaterThanOrEqual(0);
  expect(copy.pose.y + copy.pose.h).toBeLessThanOrEqual(900);
  await page.keyboard.press("ControlOrMeta+c");
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain("blanco-fragment");
  await page.keyboard.press("ControlOrMeta+v");
  await expect.poll(async () => (await nodes(page)).length).toBe(3);
  const pasted = (await nodes(page)).find((node) => node.id !== first.id && node.id !== copy.id);
  if (!pasted) throw new Error("Missing pasted sticky");
  expect(intersects(first.pose, pasted.pose)).toBe(false);
  expect(intersects(copy.pose, pasted.pose)).toBe(false);
});

/* G-17: a new section defaults to 480 × 320 and shows its title on the canvas. Fails on
   5245901: the section is 800 × 600 and paints no title. */
test("G-17: a new section is 480 × 320 with a visible canvas title", async ({ page }) => {
  await openBlank(page);
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "More", exact: true })
    .click();
  await page
    .getByRole("menu", { name: "More tools" })
    .getByRole("menuitem", { name: "Section", exact: true })
    .click();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await nodes(page)).length).toBe(1);
  const section = (await nodes(page))[0]!;
  expect(section.type).toBe("core.section");
  expect(section.pose.w).toBe(480);
  expect(section.pose.h).toBe(320);

  // The outside title paints text above the frame; deselect so it uses `text.secondary`.
  await page.keyboard.press("Escape");
  const view = await page.evaluate(() => window.__blancoTest!.camera());
  const titleArea = {
    x: section.pose.x * view.zoom + view.offsetX,
    y: section.pose.y * view.zoom + view.offsetY,
    w: section.pose.w * view.zoom,
  };
  await expect
    .poll(() =>
      page.evaluate(({ x, y, w }) => {
        const canvas = document.querySelector("canvas");
        if (!canvas) return -1;
        const context = canvas.getContext("2d");
        if (!context) return -1;
        const dark = (data: Uint8ClampedArray): number => {
          let count = 0;
          for (let i = 0; i < data.length; i += 4)
            if (data[i]! < 120 && data[i + 1]! < 120 && data[i + 2]! < 120) count++;
          return count;
        };
        let total = 0;
        for (const row of [-24, -18, -12])
          total += dark(
            context.getImageData(Math.round(x + 8), Math.round(y + row), Math.round(w - 16), 2)
              .data,
          );
        return total;
      }, titleArea),
    )
    .toBeGreaterThan(20);
});
