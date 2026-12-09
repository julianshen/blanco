import { test } from "@playwright/test";
import { fixture, importBoard, statistics, waitForCanvas, writeResult } from "./helpers";

const MOVES = 200;

interface ProfileNode {
  readonly id: number;
  readonly callFrame: {
    readonly functionName: string;
    readonly url: string;
    readonly lineNumber: number;
  };
  readonly hitCount?: number;
}

function topCpuFunctions(
  nodes: readonly ProfileNode[],
  samples: readonly number[],
  timeDeltas: readonly number[],
): readonly { readonly name: string; readonly url: string; readonly ms: number }[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const totals = new Map<string, { name: string; url: string; us: number }>();
  for (let i = 0; i < samples.length; i++) {
    const id = samples[i];
    const dt = timeDeltas[i] ?? 0;
    const node = byId.get(id);
    if (!node) continue;
    const name = node.callFrame.functionName || "(anonymous)";
    const url = node.callFrame.url
      ? `${node.callFrame.url}:${String(node.callFrame.lineNumber)}`
      : "";
    const key = `${name}|${url}`;
    const entry = totals.get(key) ?? { name, url, us: 0 };
    entry.us += dt;
    totals.set(key, entry);
  }
  return [...totals.values()]
    .sort((a, b) => b.us - a.us)
    .slice(0, 12)
    .map((entry) => ({
      name: entry.name,
      url: entry.url,
      ms: Math.round((entry.us / 1000) * 100) / 100,
    }));
}

test("P8 pen input: 200-move stroke latency and CPU profile on the 10,000-object board", async ({
  browser,
}) => {
  const path = fixture("board");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await importBoard(page, path);
    await waitForCanvas(page);

    await page.getByRole("button", { name: "Pen", exact: true }).click();
    const box = await page.locator("[data-blanco-stage]").boundingBox();
    if (!box) throw new Error("Missing stage bounding box");

    const startX = box.x + box.width * 0.25;
    const startY = box.y + box.height * 0.5;
    const spanX = box.width * 0.5;

    const cdp = await context.newCDPSession(page);
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");

    await page.mouse.move(startX, startY);
    await page.mouse.down();

    const samples: number[] = [];
    for (let i = 1; i <= MOVES; i++) {
      const x = startX + (spanX * i) / MOVES;
      const y = startY + Math.sin(i * 0.2) * 30;
      const ms = await page.evaluate(
        ({ px, py }) =>
          new Promise<number>((resolve) => {
            const stage = document.querySelector("[data-blanco-stage]");
            if (!stage) {
              resolve(-1);
              return;
            }
            const t0 = performance.now();
            stage.dispatchEvent(
              new PointerEvent("pointermove", {
                bubbles: true,
                cancelable: true,
                pointerId: 1,
                pointerType: "mouse",
                buttons: 1,
                clientX: px,
                clientY: py,
              }),
            );
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve(performance.now() - t0);
              });
            });
          }),
        { px: x, py: y },
      );
      samples.push(ms);
    }

    await page.mouse.up();
    const { profile } = await cdp.send("Profiler.stop");
    const topCpu = topCpuFunctions(profile.nodes, profile.samples ?? [], profile.timeDeltas ?? []);
    const stats = statistics(samples);
    writeResult("pen-input-board.json", {
      metric: "pen-input",
      fixture: "board-39.blanco",
      moves: MOVES,
      sample: stats,
      topCpu,
      environment: { browser: "chromium", version: browser.version() },
    });
  } finally {
    await context.close();
  }
});
