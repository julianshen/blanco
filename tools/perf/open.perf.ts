import { test } from "@playwright/test";
import {
  BASE_URL,
  fixture,
  importBoard,
  openBoardWarm,
  statistics,
  throttleNetwork,
  waitForEditable,
  writeResult,
} from "./helpers";

const COLD_RUNS = 5;

test.describe.configure({ mode: "serial" });

test("A-09 open: 2 MB, 200-object board at 20 Mbps and 80 ms RTT", async ({ browser }) => {
  const path = fixture("open");
  const cold: number[] = [];
  const warm: number[] = [];
  let browserVersion = "";
  let userAgent = "";
  for (let index = 0; index < COLD_RUNS; index++) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const page = await context.newPage();
      await throttleNetwork(page);
      if (index === 0) {
        browserVersion = browser.version();
        userAgent = await page.evaluate(() => navigator.userAgent);
      }
      await importBoard(page, path);
      cold.push(await waitForEditable(page));
      warm.push(await openBoardWarm(page));
    } finally {
      await context.close();
    }
  }
  writeResult("open.json", {
    metric: "open",
    fixture: "open-39.blanco",
    conditions: {
      download: "20 Mbps",
      upload: "20 Mbps",
      latencyMs: 80,
      viewport: { width: 1440, height: 900 },
    },
    editable: "first click on the Sticky note button that adds a node",
    cold: { runs: cold, sample: statistics(cold) },
    warm: { runs: warm, sample: statistics(warm) },
    environment: { browser: "chromium", version: browserVersion, userAgent, baseURL: BASE_URL },
  });
});
