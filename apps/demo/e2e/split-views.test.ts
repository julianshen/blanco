import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/board-views";

async function split(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Split view", exact: true }).click();
  await expect(page.getByRole("region", { name: "Whiteboard" })).toHaveCount(2);
}

test("D-05: split views share edits and isolate selection, camera, shortcuts and disposal", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await split(page);
  const left = page.getByRole("region", { name: "Left view", exact: true });
  const right = page.getByRole("region", { name: "Right view", exact: true });
  const leftCanvas = left.getByRole("region", { name: "Whiteboard" });
  const rightCanvas = right.getByRole("region", { name: "Whiteboard" });
  const state = (side: "left" | "right") =>
    page.evaluate((side) => window.__blancoSplitViews?.get(side)?.(), side);

  await left.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(left.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const sticky = (await state("left"))?.scene.nodes[0];
  const initialRight = await state("right");
  if (!sticky || !initialRight) throw new Error("Missing split view state");
  expect(initialRight.scene.nodes).toEqual([sticky]);

  await leftCanvas.click({ position: { x: 475, y: 625 } });
  await expect.poll(async () => (await state("left"))?.view.selection).toEqual([]);
  await leftCanvas.click({ position: { x: sticky.pose.x + 40, y: sticky.pose.y + 40 } });
  await expect.poll(async () => (await state("left"))?.view.selection).toEqual([sticky.id]);
  expect((await state("right"))?.view.selection).toEqual([]);

  const bounds = await leftCanvas.boundingBox();
  if (!bounds) throw new Error("Missing left canvas bounds");
  const drag = async (x: number, y: number, dx: number, dy: number): Promise<void> => {
    await page.mouse.move(bounds.x + x, bounds.y + y);
    await page.mouse.down();
    await page.mouse.move(bounds.x + x + dx, bounds.y + y + dy, { steps: 6 });
    await page.mouse.up();
  };
  await left
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "More", exact: true })
    .click();
  await left.getByRole("menuitem", { name: "Hand (H)", exact: true }).click();
  await drag(420, 525, 30, 35);
  const camera = (await state("left"))?.view.camera;
  expect(camera).toMatchObject({ offsetX: 30, offsetY: 35 });
  expect((await state("right"))?.view.camera).toEqual(initialRight.view.camera);
  if (!camera) throw new Error("Missing left camera");

  await left.getByRole("button", { name: "Select", exact: true }).click();
  await drag(sticky.pose.x + camera.offsetX + 40, sticky.pose.y + camera.offsetY + 40, 95, 15);
  const moved = { ...sticky.pose, x: sticky.pose.x + 95, y: sticky.pose.y + 15 };
  await expect.poll(async () => (await state("right"))?.scene.nodes[0]?.pose).toEqual(moved);
  await expect(left.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  // Hit only the new location in the other renderer.
  await rightCanvas.click({ position: { x: moved.x + moved.w - 20, y: moved.y + 35 } });
  await expect(rightCanvas).toBeFocused();
  expect((await state("right"))?.view.selection).toEqual([sticky.id]);

  const beforeShortcut = (await state("left"))?.view;
  const noteTool = right.getByRole("button", { name: "Sticky note tool" });
  await page.keyboard.press("n");
  await expect(noteTool).toHaveAttribute("aria-pressed", "true");
  expect((await state("left"))?.view).toEqual(beforeShortcut);
  expect((await state("right"))?.scene.nodes).toHaveLength(1);

  const oldLeft = await page.evaluateHandle(() => window.__blancoSplitViews?.get("left"));
  expect(await oldLeft.evaluate((read) => read?.().selectAvailable)).toBe(true);
  await left.getByRole("button", { name: "Board actions", exact: true }).click();
  await left.getByRole("menuitem", { name: "Close left view", exact: true }).click();
  await expect(left).toHaveCount(0);
  await expect.poll(() => state("left")).toBeUndefined();
  await expect.poll(() => oldLeft.evaluate((read) => read?.().selectAvailable)).toBe(false);
  await oldLeft.dispose();
  await expect(noteTool).toHaveAttribute("aria-pressed", "true");
  await expect(rightCanvas).toBeFocused();
  await rightCanvas.click({ position: { x: 460, y: 380 } });
  await expect.poll(async () => (await state("right"))?.scene.nodes.length).toBe(2);
  await expect(right.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  expect(errors).toEqual([]);
});

test("D-05: split canvases sit side by side and stack below 600 pixels", async ({ page }) => {
  await split(page);
  const frames = async () =>
    page.getByRole("region", { name: "Whiteboard" }).evaluateAll((elements) =>
      elements.map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return { x, y, width, height };
      }),
    );
  const [left, right] = await frames();
  if (!left || !right) throw new Error("Missing split canvases");
  expect(right.x).toBeGreaterThanOrEqual(left.x + left.width);
  expect(right.y).toBe(left.y);
  await page.setViewportSize({ width: 599, height: 800 });
  const [top, bottom] = await frames();
  if (!top || !bottom) throw new Error("Missing stacked canvases");
  expect(bottom.x).toBe(top.x);
  expect(bottom.y).toBeGreaterThanOrEqual(top.y + top.height);

  const rightView = page.getByRole("region", { name: "Right view" });
  await rightView.getByRole("button", { name: "Board actions", exact: true }).click();
  await rightView.getByRole("menuitem", { name: "Close right view", exact: true }).click();
  await expect(page.getByRole("region", { name: "Whiteboard" })).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Whiteboard" })).toBeFocused();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
});
