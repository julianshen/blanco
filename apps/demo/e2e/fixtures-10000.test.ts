import { expect, test } from "@playwright/test";
import { readNativeFile } from "@blanco/export";
import { readFile } from "node:fs/promises";
import type {} from "../src/index";

const fixture = new URL("../../../tools/perf/fixtures/board-39.blanco", import.meta.url);

test("A-09: the generated board has 10,000 objects and 300 visible at the start", async ({
  page,
}) => {
  const decoded = readNativeFile(new Uint8Array(await readFile(fixture)));
  if (!decoded.ok) throw new Error(decoded.problem.message);
  const scene = decoded.value.scene;
  expect(scene.nodes.length + scene.edges.length).toBe(10_000);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByLabel("Import file").setInputFiles({
    name: "board-39.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(await readFile(fixture)),
  });
  await page.getByLabel("Save state").filter({ hasText: "Saved locally" }).waitFor();
  const visible = await page.evaluate(() => {
    const hook = window.__blancoTest;
    const stage = document.querySelector<HTMLElement>("[data-blanco-stage]");
    if (!hook || !stage) throw new Error("The board is not ready");
    // The benchmark specifies its 100% start position. A fresh import now fits the whole board.
    hook.execute("core.view.set", { camera: { zoom: 1, offsetX: 0, offsetY: 0 }, selection: [] });
    const camera = hook.camera();
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x <= width && y <= height;
    const snapshot = hook.snapshot();
    let count = 0;
    for (const { pose } of snapshot.nodes) {
      const x = (pose.x + pose.w / 2) * camera.zoom + camera.offsetX;
      const y = (pose.y + pose.h / 2) * camera.zoom + camera.offsetY;
      if (inside(x, y)) count += 1;
    }
    for (const edge of snapshot.edges) {
      if (edge.a.kind !== "point" || edge.b.kind !== "point") continue;
      const x = ((edge.a.x + edge.b.x) / 2) * camera.zoom + camera.offsetX;
      const y = ((edge.a.y + edge.b.y) / 2) * camera.zoom + camera.offsetY;
      if (inside(x, y)) count += 1;
    }
    return count;
  });
  expect(visible).toBe(300);
});
