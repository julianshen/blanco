import { expect, test } from "@playwright/test";
import { fixture, importBoard, waitForCanvas, statistics, writeResult } from "./helpers";
test("X-04: measure 100 processed eraser moves over a 10,000-object board", async ({ page }) => {
  await importBoard(page, fixture("board"));
  await waitForCanvas(page);
  const stage = page.locator("[data-blanco-stage]");
  const bounds = await stage.boundingBox();
  if (!bounds) throw Error("Missing canvas");
  const x = bounds.x + bounds.width / 3,
    y = bounds.y + bounds.height / 2;
  await stage.press("d");
  await page.mouse.move(x, y - 40);
  await page.mouse.down();
  await page.mouse.move(x, y + 40, { steps: 8 });
  await page.mouse.up();
  await stage.press("e");
  await page.mouse.move(x - 20, y);
  await page.mouse.down();
  const samples: number[] = [];
  for (let i = 0; i < 100; i++) {
    const ms = await stage.evaluate(
      (el, { x, y }) =>
        new Promise<number>((resolve) => {
          const start = performance.now();
          el.dispatchEvent(
            new PointerEvent("pointermove", {
              pointerId: 1,
              pointerType: "mouse",
              buttons: 1,
              bubbles: true,
              clientX: x,
              clientY: y,
            }),
          );
          requestAnimationFrame(() => {
            resolve(performance.now() - start);
          });
        }),
      { x: x - 20 + i, y },
    );
    samples.push(ms);
  }
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as Window & {
              __blancoTest?: { preview(): { fadedInk?: readonly string[] } | null };
            }
          ).__blancoTest?.preview()?.fadedInk?.length ?? 0,
      ),
    )
    .toBeGreaterThan(0);
  await page.mouse.up();
  writeResult("eraser-input", statistics(samples));
});
