import { test, expect } from "@playwright/test";
import {
  fixture,
  importBoard,
  resetCamera,
  statistics,
  waitForCanvas,
  writeResult,
} from "./helpers";
test("X-03: cached overview adds at most 1 ms per frame on a 100-step pan", async ({ page }) => {
  await importBoard(page, fixture("board"));
  await waitForCanvas(page);
  const stage = page.locator("[data-blanco-stage]");
  async function measure() {
    await resetCamera(page);
    return statistics(
      await stage.evaluate(async (el) => {
        const samples: number[] = [];
        let last = await new Promise<number>((r) => requestAnimationFrame(r));
        for (let i = 0; i < 105; i++) {
          el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: 3 }));
          const t = await new Promise<number>((r) => requestAnimationFrame(r));
          if (i >= 5) samples.push(t - last);
          last = t;
        }
        return samples;
      }),
    );
  }
  const off = await measure();
  await stage.press("Shift+m");
  await expect(page.locator('[aria-label="Minimap"] canvas')).toBeVisible();
  const on = await measure();
  writeResult("minimap-pan.json", { off, on });
  expect(on.p50 - off.p50).toBeLessThanOrEqual(1);
});
