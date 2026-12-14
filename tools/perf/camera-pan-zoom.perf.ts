import { expect, test } from "@playwright/test";
import { writeNativeFile } from "@blanco/export";
import { resetCamera, statistics, waitForCanvas, writeResult } from "./helpers";
import { stdout } from "node:process";

interface BoardWindow extends Window {
  __blancoTest: { camera(): { zoom: number; offsetX: number; offsetY: number } };
}

for (const count of [1, 32, 128, 200]) {
  test(`B01: camera frame intervals with ${String(count)} stickies`, async ({ page }) => {
    const nodes = Array.from({ length: count }, (_, i) => ({
      id: String(i),
      type: "core.sticky",
      v: 1,
      parentId: null,
      order: "h",
      pose: { x: 80 + (i % 16) * 74, y: 60 + Math.floor(i / 16) * 48, w: 160, h: 160, r: 0 },
      props: { color: "yellow" },
      texts: { body: "Review note " + String(i) },
      assetIds: [],
    }));
    const file = writeNativeFile(
      { format: "blanco", version: 1, id: "camera", title: "Camera", nodes, edges: [], assets: [] },
      new Map(),
    );
    if (!file.ok) throw new Error(file.problem.message);
    await page.goto("/");
    await page.getByLabel("Import file").setInputFiles({
      name: "camera.blanco",
      mimeType: "application/zip",
      buffer: Buffer.from(file.value),
    });
    await waitForCanvas(page);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    for (const gesture of ["hand", "wheel", "zoom"]) {
      await resetCamera(page);
      await page.mouse.move(715, 450);
      if (gesture === "hand") {
        await page.keyboard.down("Space");
        await page.mouse.down();
      }
      if (gesture === "zoom") await page.keyboard.down("Control");
      const sample = await page.evaluateHandle(() => {
        const times: number[] = [];
        const tasks: number[] = [];
        const observer = new PerformanceObserver((list) => {
          for (const e of list.getEntries()) tasks.push(e.duration);
        });
        observer.observe({ entryTypes: ["longtask"] });
        let id = 0;
        function frame(t: number): void {
          times.push(t);
          id = requestAnimationFrame(frame);
        }
        id = requestAnimationFrame(frame);
        return () => {
          cancelAnimationFrame(id);
          tasks.push(...observer.takeRecords().map((e) => e.duration));
          observer.disconnect();
          return { times, tasks, camera: (window as unknown as BoardWindow).__blancoTest.camera() };
        };
      });
      for (let i = 1; i <= 48; i++) {
        if (gesture === "hand") await page.mouse.move(715 + i * 2, 450 + i);
        else await page.mouse.wheel(gesture === "wheel" ? 3 : 0, gesture === "zoom" ? -2 : 1);
      }
      if (gesture === "hand") {
        await page.mouse.up();
        await page.keyboard.up("Space");
      }
      if (gesture === "zoom") await page.keyboard.up("Control");
      const { times, tasks, camera } = await sample.evaluate((stop) => stop());
      await sample.dispose();
      expect(camera).not.toEqual({ zoom: 1, offsetX: 0, offsetY: 0 });
      const intervals = times.slice(1).map((time, i) => time - (times[i] ?? time));
      expect(intervals.length).toBeGreaterThan(4);
      const stats = statistics(intervals);
      const p90 = stats.runs[Math.ceil(stats.runs.length * 0.9) - 1];
      const result = { count, gesture, median: stats.p50, p90, max: stats.max, longTasks: tasks };
      writeResult(`camera-${String(count)}-${gesture}.json`, result);
      stdout.write(JSON.stringify(result) + "\n");
      // Integer pans should fit two 60 Hz frames even on the dense overlap fixture.
      if (count === 200 && gesture !== "zoom") expect.soft(p90).toBeLessThan(34);
      if (count === 200 && gesture === "zoom") expect.soft(p90).toBeLessThan(95);
    }
  });
}
