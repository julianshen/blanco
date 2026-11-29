import { test } from "@playwright/test";
import {
  countVisibleObjects,
  fixture,
  openBoard,
  resetCamera,
  runPan,
  statistics,
  throttleCpu,
  writeResult,
} from "./helpers";
import type { PanPayload, Sample } from "./helpers";

const DURATION_MS = 30_000;
const RUNS = 5;

function summarize(runs: readonly { readonly sample: Sample }[]): Sample {
  return statistics(runs.flatMap((run) => run.sample.runs));
}

test.describe.configure({ mode: "serial" });

test("A-09 pan: 10,000-object board, 30 s, five runs per viewport", async ({ browser }) => {
  const path = fixture("board");
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const desktopPage = await openBoard(desktop, path);
    const desktopVisible = await countVisibleObjects(desktopPage);
    const desktopRuns = [];
    for (let index = 0; index < RUNS; index++) {
      if (index > 0) await resetCamera(desktopPage);
      desktopRuns.push(await runPan(desktopPage, DURATION_MS));
    }
    const desktopPayload: PanPayload = {
      metric: "pan",
      viewport: { width: 1440, height: 900 },
      cpuThrottle: 1,
      durationMs: DURATION_MS,
      visibleObjects: desktopVisible,
      runs: desktopRuns,
      sample: summarize(desktopRuns),
    };
    writeResult("pan-desktop.json", desktopPayload);

    const phonePage = await openBoard(phone, path);
    await throttleCpu(phonePage, 4);
    const phoneVisible = await countVisibleObjects(phonePage);
    const phoneRuns = [];
    for (let index = 0; index < RUNS; index++) {
      if (index > 0) await resetCamera(phonePage);
      phoneRuns.push(await runPan(phonePage, DURATION_MS));
    }
    const phonePayload: PanPayload = {
      metric: "pan",
      viewport: { width: 390, height: 844 },
      cpuThrottle: 4,
      durationMs: DURATION_MS,
      visibleObjects: phoneVisible,
      runs: phoneRuns,
      sample: summarize(phoneRuns),
    };
    writeResult("pan-phone.json", phonePayload);

    const browserVersion = browser.version();
    writeResult("pan-environment.json", {
      browser: "chromium",
      version: browserVersion,
      userAgent: await desktopPage.evaluate(() => navigator.userAgent),
      phoneUserAgent: await phonePage.evaluate(() => navigator.userAgent),
    });
  } finally {
    await desktop.close();
    await phone.close();
  }
});
