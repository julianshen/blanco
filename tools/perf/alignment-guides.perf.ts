import { test, expect } from "@playwright/test";
import { fixture, importBoard, waitForCanvas, statistics, writeResult } from "./helpers";
interface GuideWindow {
  __blancoTest?: {
    selection(): readonly string[];
    execute(id: string, input: unknown): void;
    camera(): { zoom: number; offsetX: number; offsetY: number };
    snapshot(): {
      nodes: readonly {
        id: string;
        type: string;
        pose: { x: number; y: number; w: number; h: number };
      }[];
      edges: readonly unknown[];
    };
    preview(): { guides?: readonly unknown[]; nodes: readonly { id: string }[] } | null;
  };
}

for (const mode of ["100%", "Fit"] as const)
  test("X-01: 100 processed pointer moves at " + mode, async ({ page }) => {
    await importBoard(page, fixture("board"));
    await waitForCanvas(page);
    if (mode === "Fit") {
      await page.getByRole("button", { name: "Fit", exact: true }).click();
      await page.getByRole("menuitem", { name: "Fit board", exact: true }).click();
    }
    const candidates = await page.evaluate(() => {
      const b = (window as GuideWindow).__blancoTest;
      if (!b) throw Error("Missing board");
      const s = b.snapshot();
      if (s.nodes.length + s.edges.length !== 10000) throw Error("Missing large board");
      const camera = b.camera();
      const points = s.nodes
        .filter((n) => n.type === "core.rect")
        .map((n) => ({
          id: n.id,
          zoom: camera.zoom,
          x: (n.pose.x + n.pose.w / 2) * camera.zoom + camera.offsetX,
          y: (n.pose.y + n.pose.h / 2) * camera.zoom + camera.offsetY,
        }));
      return points
        .filter((p) => p.x > 200 && p.x < innerWidth - 260 && p.y > 160 && p.y < innerHeight - 180)
        .sort(
          (a, b) =>
            Math.hypot(a.x - innerWidth / 2, a.y - innerHeight / 2) -
            Math.hypot(b.x - innerWidth / 2, b.y - innerHeight / 2),
        );
    });
    const origin = await page.locator("[data-blanco-stage]").boundingBox();
    if (!origin) throw Error("Missing stage");
    let p;
    for (const candidate of candidates) {
      await page.evaluate(() =>
        (window as GuideWindow).__blancoTest?.execute("core.select.set", { ids: [] }),
      );
      await page.mouse.click(origin.x + candidate.x, origin.y + candidate.y);
      if (
        (await page.evaluate(() => (window as GuideWindow).__blancoTest?.selection()[0])) ===
        candidate.id
      ) {
        p = candidate;
        break;
      }
    }
    if (!p) throw Error("No hittable rectangle");
    if (mode === "Fit") expect(p.zoom).toBeLessThan(1);
    let target: string | undefined;
    const samples = { on: [] as number[], off: [] as number[] };
    const guidedMoveCounts: number[] = [];
    for (const state of ["on", "off", "off", "on"] as const) {
      await page.getByRole("button", { name: "Fit", exact: true }).click();
      await page.getByRole("menuitem", { name: "View", exact: true }).press("ArrowRight");
      const toggle = page.getByRole("menuitemcheckbox", { name: "Alignment guides" });
      if ((await toggle.getAttribute("aria-checked")) !== String(state === "on"))
        await toggle.click();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      const stage = page.locator("[data-blanco-stage]");
      const area = await stage.boundingBox();
      if (!area) throw Error("Missing canvas");
      const x = area.x + p.x,
        y = area.y + p.y;
      await page.evaluate(() =>
        (window as GuideWindow).__blancoTest?.execute("core.select.set", { ids: [] }),
      );
      await page.mouse.move(x, y);
      await page.mouse.down();
      const id = await page.evaluate(() => (window as GuideWindow).__blancoTest?.selection()[0]);
      if (!id) throw Error("No selected object at drag origin");
      target ??= id;
      expect(id).toBe(target);
      const sample = await stage.evaluate(
        async (element, start) => {
          const board = (window as GuideWindow).__blancoTest;
          if (!board) throw Error("Missing board");
          const frame = () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() => {
                resolve();
              }),
            );
          await frame();
          const times: number[] = [];
          let guidedMoves = 0;
          for (let i = 1; i <= 100; i++) {
            const event = new PointerEvent("pointermove", {
              pointerId: 1,
              pointerType: "mouse",
              buttons: 1,
              bubbles: true,
              clientX: start.x + i + 5,
              clientY: start.y + Math.sin(i / 12) * 15,
            });
            const previous = board.preview();
            const begin = performance.now();
            element.dispatchEvent(event);
            await frame();
            const preview = board.preview();
            if (!preview || preview === previous || preview.nodes[0]?.id !== start.id)
              throw Error(
                `Unprocessed move ${String(i)} expected ${start.id} saw ${preview?.nodes[0]?.id ?? "no node"}`,
              );
            times.push(performance.now() - begin);
            if (preview.guides?.length) guidedMoves++;
          }
          return { times, guidedMoves };
        },
        { x, y, id },
      );
      expect(
        await page.evaluate(() => (window as GuideWindow).__blancoTest?.preview()?.nodes[0]?.id),
      ).toBe(id);
      if (state === "on") expect(sample.guidedMoves).toBeGreaterThan(0);
      else expect(sample.guidedMoves).toBe(0);
      guidedMoveCounts.push(sample.guidedMoves);
      samples[state].push(...sample.times);
      await page.mouse.move(x + 100, y);
      await page.mouse.up();
      await page.keyboard.press("ControlOrMeta+z");
    }
    const on = statistics(samples.on),
      off = statistics(samples.off),
      overhead = on.p50 - off.p50;
    writeResult("alignment-guides-" + mode + ".json", {
      zoom: p.zoom,
      on,
      off,
      overhead,
      guidedMoveCounts,
    });
    expect(overhead).toBeLessThanOrEqual(2);
  });
