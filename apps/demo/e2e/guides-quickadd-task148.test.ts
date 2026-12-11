import { expect, test, type Page } from "@playwright/test";
import { projectNode } from "./camera-projection.config";
import { saveState } from "./demo-example.config";

test.use({ viewport: { width: 1440, height: 900 } });

async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
}

async function rect(page: Page, x: number, y: number, w = 80, h = 80) {
  return page.evaluate(
    ({ x, y, w, h }) => {
      const board = window.__blancoTest!;
      board.execute("core.node.create", {
        type: "core.rect",
        exact: true,
        pose: { x, y, w, h, r: 0 },
      });
      return board.selection()[0]!;
    },
    { x, y, w, h },
  );
}
const pose = (page: Page, id: string) =>
  page.evaluate((id) => window.__blancoTest!.snapshot().nodes.find((n) => n.id === id)?.pose, id);
async function guidesSwitch(page: Page) {
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await page.getByRole("menuitem", { name: "View", exact: true }).press("ArrowRight");
  return page.getByRole("menuitemcheckbox", { name: "Alignment guides" });
}
async function lineAlpha(page: Page, x: number, y: number) {
  return page
    .locator("[data-blanco-stage] canvas")
    .nth(1)
    .evaluate(
      (c: HTMLCanvasElement, { x, y }) => {
        const b = c.getBoundingClientRect();
        return Math.max(
          ...[x - 1, x, x + 1].map(
            (v) =>
              c
                .getContext("2d")!
                .getImageData(
                  Math.round(((v - b.x) * c.width) / b.width),
                  Math.round(((y - b.y) * c.height) / b.height),
                  1,
                  1,
                ).data[3]!,
          ),
        );
      },
      { x, y },
    );
}
test("X-01: a pointer drag paints a guide, commits once, and Alt or the personal switch bypasses it", async ({
  page,
}, info) => {
  await blank(page);
  const near = await rect(page, 340, 350);
  const id = await rect(page, 200, 495);
  const target = await projectNode(page, near);
  for (const mode of ["guided", "alt", "off"]) {
    if (mode === "off") {
      const toggle = await guidesSwitch(page);
      await page.screenshot({ path: info.outputPath("guides-setting.png") });
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      await toggle.click();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
    }
    const box = await projectNode(page, id);
    if (mode === "alt") await page.keyboard.down("Alt");
    await expect(saveState(page)).toHaveText("Saved locally");
    const writes = await page.evaluate(() => window.__blancoTest!.writes());
    await page.mouse.move(box.centerX, box.centerY);
    await page.mouse.down();
    await page.mouse.move(target.centerX - 4, box.centerY, { steps: 5 });
    if (mode === "guided") await page.screenshot({ path: info.outputPath("guide-drag.png") });
    const alpha = () => lineAlpha(page, target.x, (target.y + target.height + box.y) / 2);
    if (mode === "guided") await expect.poll(alpha).toBeGreaterThan(0);
    else await expect.poll(alpha).toBe(0);
    await page.mouse.up();
    if (mode === "alt") await page.keyboard.up("Alt");
    await expect.poll(async () => (await pose(page, id))?.x).toBe(mode === "guided" ? 340 : 336);
    await expect.poll(alpha).toBe(0);
    await expect.poll(() => page.evaluate(() => window.__blancoTest!.writes())).toBe(writes + 1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await pose(page, id))?.x).toBe(200);
  }
});
test("X-01: resize snaps only the dragged edge and Shift nudge stops at a crossed guide", async ({
  page,
}) => {
  await blank(page);
  await rect(page, 402, 320);
  const id = await rect(page, 318, 456);
  const b = await projectNode(page, id);
  await page.mouse.move(b.x + b.width, b.centerY);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width + 7, b.centerY, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => pose(page, id)).toMatchObject({ x: 318, w: 84 });
  await page.keyboard.press("ControlOrMeta+z");
  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(() => pose(page, id)).toMatchObject({ x: 322, w: 80 });
});
test("X-01: a middle object snaps to two equal gaps", async ({ page }, info) => {
  await blank(page);
  await rect(page, 220, 420);
  await rect(page, 540, 420);
  const mid = await rect(page, 360, 565);
  const b = await projectNode(page, mid);
  await page.mouse.move(b.centerX, b.centerY);
  await page.mouse.down();
  await page.mouse.move(b.centerX + 17, b.centerY - 145, { steps: 5 });
  await page.screenshot({ path: info.outputPath("equal-gaps.png") });
  await page.mouse.up();
  await expect.poll(() => pose(page, mid)).toMatchObject({ x: 380, y: 420 });
});

test("X-01: Alignment guides default on and persist for this board independently of grid snap", async ({
  page,
}, info) => {
  await blank(page);
  let toggle = await guidesSwitch(page);
  await page.screenshot({ path: info.outputPath("guides-settings.png") });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await page.reload();
  await expect(saveState(page)).toHaveText("Saved locally");
  toggle = await guidesSwitch(page);
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("menuitemcheckbox", { name: "Snap to grid" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
});
