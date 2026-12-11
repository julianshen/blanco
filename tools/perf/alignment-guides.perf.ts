import { test, expect } from "@playwright/test";
import { fixture, importBoard, waitForCanvas, statistics, writeResult } from "./helpers";
interface GuideWindow {
  __blancoTest?: {
    snapshot(): {
      nodes: readonly {
        id: string;
        type: string;
        pose: { x: number; y: number; w: number; h: number };
      }[];
      edges: readonly unknown[];
    };
    preview(): { nodes: readonly { id: string }[] } | null;
  };
}

test("X-01: bounded alignment queries add at most 2 ms to a 100-move drag", async ({ page }) => {
  await importBoard(page, fixture("board"));
  await waitForCanvas(page);
  const p = await page.evaluate(() => {
    const b = (window as GuideWindow).__blancoTest;
    if (!b) throw Error("Missing board");
    const s = b.snapshot();
    if (s.nodes.length + s.edges.length !== 10000) throw Error("Missing large board");
    const n = s.nodes.find(
      (n) =>
        n.type === "core.rect" &&
        n.pose.x > 220 &&
        n.pose.x < 880 &&
        n.pose.y > 160 &&
        n.pose.y < 630,
    );
    if (!n) throw Error("Missing on-screen rectangle");
    return { id: n.id, x: n.pose.x + n.pose.w / 2, y: n.pose.y + n.pose.h / 2 };
  });
  const samples = { on: [] as number[], off: [] as number[] };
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
    await page.mouse.move(x, y);
    await page.mouse.down();
    const times = await stage.evaluate(
      (element, start) => {
        const times: number[] = [];
        for (let i = 1; i <= 100; i++) {
          const event = new PointerEvent("pointermove", {
            pointerId: 1,
            pointerType: "mouse",
            buttons: 1,
            bubbles: true,
            clientX: start.x + i,
            clientY: start.y + Math.sin(i / 12) * 15,
          });
          const begin = performance.now();
          element.dispatchEvent(event);
          times.push(performance.now() - begin);
        }
        return times;
      },
      { x, y },
    );
    expect(
      await page.evaluate(() => (window as GuideWindow).__blancoTest?.preview()?.nodes[0]?.id),
    ).toBe(p.id);
    samples[state].push(...times);
    await page.mouse.move(x + 100, y);
    await page.mouse.up();
    await page.keyboard.press("ControlOrMeta+z");
  }
  const on = statistics(samples.on),
    off = statistics(samples.off),
    overhead = on.p50 - off.p50;
  writeResult("alignment-guides.json", { on, off, overhead });
  expect(overhead).toBeLessThanOrEqual(2);
});
