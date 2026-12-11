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
  const map = page.getByRole("application", { name: "Minimap" });
  const hidden: number[] = [];
  const shown: number[] = [];
  const rounds = [];
  for (const visible of [false, true, false, true, false, true]) {
    if ((await map.isVisible()) !== visible) await stage.press("Shift+m");
    await expect(map).toHaveCount(visible ? 1 : 0);
    await resetCamera(page);
    const result = await stage.evaluate(async (el) => {
      const hook = (window as unknown as { __blancoTest: { camera(): { offsetX: number } } })
        .__blancoTest;
      const before = hook.camera().offsetX;
      const samples: number[] = [];
      const rect = el.closest("[data-blanco-board]")?.querySelector("[data-minimap-view]");
      for (let i = 0; i < 105; i++) {
        await new Promise<number>((resolve) => requestAnimationFrame(resolve));
        const start = performance.now();
        el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: 3 }));
        await Promise.resolve(); // Flush synchronous external-store renders before layout.
        (rect ?? el).getBoundingClientRect();
        if (i >= 5) samples.push(performance.now() - start);
      }
      return { samples, distance: hook.camera().offsetX - before };
    });
    expect(result.distance).toBe(-315);
    (visible ? shown : hidden).push(...result.samples);
    rounds.push({ visible, ...statistics(result.samples) });
  }
  const off = statistics(hidden);
  const on = statistics(shown);
  writeResult("minimap-pan.json", { off, on, rounds });
  expect(on.p50 - off.p50).toBeLessThanOrEqual(1);
});
