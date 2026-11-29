import { test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  chooseClickTargets,
  fixture,
  importBoard,
  installClickProbe,
  readClickProbe,
  statistics,
  throttleNetwork,
  waitForCanvas,
  writeResult,
} from "./helpers";
import type { Sample } from "./helpers";

const TARGET_CLICKS = 40;

async function measureClicks(
  page: Page,
  limit: number,
): Promise<{ readonly samples: readonly number[]; readonly sample: Sample }> {
  const targets = await chooseClickTargets(page, limit);
  if (targets.length < 5) throw new Error(`Only ${String(targets.length)} click targets found`);
  const samples: number[] = [];
  for (const target of targets) {
    await installClickProbe(page, target.id);
    await page.mouse.click(target.x, target.y);
    await page.waitForFunction(() => {
      const value = (window as unknown as { __perfInput?: unknown }).__perfInput;
      return value !== undefined;
    });
    const sample = await readClickProbe(page);
    if (sample === null) {
      throw new Error(`Click on ${target.id} did not select the object`);
    }
    samples.push(sample);
  }
  return { samples, sample: statistics(samples) };
}

test.describe.configure({ mode: "serial" });

test("A-09 input: click-to-visible selection on the 2 MB board at 20 Mbps and 80 ms RTT", async ({
  browser,
}) => {
  const path = fixture("open");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await throttleNetwork(page);
    await importBoard(page, path);
    await waitForCanvas(page);
    const result = await measureClicks(page, TARGET_CLICKS);
    writeResult("input-open.json", {
      metric: "input",
      fixture: "open-39.blanco",
      conditions: { download: "20 Mbps", latencyMs: 80 },
      response: "pointerdown to the second animation frame after selection changes",
      ...result,
      environment: { browser: "chromium", version: browser.version() },
    });
  } finally {
    await context.close();
  }
});

test("A-09 input: click-to-visible selection on the 10,000-object board", async ({ browser }) => {
  const path = fixture("board");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await importBoard(page, path);
    await waitForCanvas(page);
    const result = await measureClicks(page, TARGET_CLICKS);
    writeResult("input-board.json", {
      metric: "input",
      fixture: "board-39.blanco",
      conditions: { viewport: { width: 1440, height: 900 } },
      response: "pointerdown to the second animation frame after selection changes",
      ...result,
      environment: { browser: "chromium", version: browser.version() },
    });
  } finally {
    await context.close();
  }
});
