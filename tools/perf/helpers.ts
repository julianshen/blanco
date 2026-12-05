import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import type { BrowserContext, Page } from "@playwright/test";

export const PERF_DIRECTORY = dirname(fileURLToPath(import.meta.url));
export const FIXTURE_DIRECTORY = resolve(PERF_DIRECTORY, "fixtures");
export const RESULTS_DIRECTORY = resolve(PERF_DIRECTORY, "results");
export const BASE_URL = "http://127.0.0.1:4273";

interface SceneNodeShape {
  readonly id: string;
  readonly pose: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
}

interface TestHook {
  snapshot(): { readonly nodes: readonly SceneNodeShape[]; readonly edges: readonly unknown[] };
  camera(): { readonly zoom: number; readonly offsetX: number; readonly offsetY: number };
  selection(): readonly string[];
  execute(commandId: string, input: unknown, source?: string): void;
}

interface PerfWindow {
  __blancoTest?: TestHook;
  __perfInput?: { start: number; end: number; matched: boolean };
}

export interface Sample {
  p50: number;
  p95: number;
  min: number;
  max: number;
  runs: readonly number[];
}

export interface PanPayload {
  readonly metric: "pan";
  readonly viewport: { readonly width: number; readonly height: number };
  readonly cpuThrottle: number;
  readonly durationMs: number;
  readonly visibleObjects: number;
  readonly runs: readonly { readonly intervals: readonly number[]; readonly sample: Sample }[];
  readonly sample: Sample;
}

export function fixture(preset: "board" | "open", seed = 39): string {
  mkdirSync(FIXTURE_DIRECTORY, { recursive: true });
  const output = resolve(FIXTURE_DIRECTORY, `${preset}-${String(seed)}.blanco`);
  execFileSync(
    process.execPath,
    [
      resolve(PERF_DIRECTORY, "generate-board.mjs"),
      "--preset",
      preset,
      "--seed",
      String(seed),
      "--out",
      output,
    ],
    { stdio: "pipe" },
  );
  return output;
}

export function statistics(samples: readonly number[]): Sample {
  if (samples.length === 0) throw new Error("Cannot summarize an empty sample");
  const sorted = [...samples].sort((a, b) => a - b);
  const percentile = (fraction: number): number => {
    const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
    return sorted[index] ?? 0;
  };
  return {
    p50: percentile(0.5),
    p95: percentile(0.95),
    min: sorted[0] ?? 0,
    max: sorted[sorted.length - 1] ?? 0,
    runs: sorted,
  };
}

export function writeResult(name: string, payload: unknown): void {
  mkdirSync(RESULTS_DIRECTORY, { recursive: true });
  writeFileSync(resolve(RESULTS_DIRECTORY, name), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

export async function importBoard(page: Page, path: string): Promise<void> {
  await page.goto(BASE_URL);
  const input = page.locator('input[aria-label="Import file"]');
  await input.waitFor();
  await input.setInputFiles(path);
}

export async function waitForCanvas(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const value = (window as unknown as PerfWindow).__blancoTest;
    return value !== undefined;
  });
  await page.locator("[data-blanco-stage]").waitFor();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
  // The pan and input workloads specify a 100% start view. Imports fit the board.
  await resetCamera(page);
}

export async function openBoard(context: BrowserContext, path: string): Promise<Page> {
  const page = await context.newPage();
  await importBoard(page, path);
  await waitForCanvas(page);
  return page;
}

export async function waitForEditable(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const win = window as unknown as PerfWindow;
        let clicked = false;
        let before = 0;
        const step = (): void => {
          const hook = win.__blancoTest;
          const button = document.querySelector<HTMLButtonElement>(
            'button[aria-label="Sticky note"]',
          );
          if (!hook || !button || button.disabled) {
            setTimeout(step, 20);
            return;
          }
          if (!clicked) {
            clicked = true;
            before = hook.snapshot().nodes.length;
            const at = performance.now();
            button.click();
            if (hook.snapshot().nodes.length > before) {
              resolve(at);
              return;
            }
          }
          if (hook.snapshot().nodes.length > before) {
            resolve(performance.now());
            return;
          }
          requestAnimationFrame(step);
        };
        step();
      }),
  );
}

export async function returnToStart(page: Page): Promise<void> {
  await page.evaluate(() => {
    location.hash = "";
  });
  await page.locator('a[href^="#board/"]').first().waitFor();
}

export async function openBoardWarm(page: Page): Promise<number> {
  await returnToStart(page);
  const started = await page.evaluate(() => {
    const link = document.querySelector<HTMLAnchorElement>('a[href^="#board/"]');
    if (!link) throw new Error("The start page has no board link");
    const at = performance.now();
    link.click();
    return at;
  });
  const ended = await waitForEditable(page);
  return ended - started;
}

export async function throttleNetwork(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 80,
    downloadThroughput: (20 * 1024 * 1024) / 8,
    uploadThroughput: (20 * 1024 * 1024) / 8,
    connectionType: "cellular4g",
  });
}

export async function throttleCpu(page: Page, rate: number): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setCPUThrottlingRate", { rate });
}

export async function countVisibleObjects(page: Page): Promise<number> {
  return page.evaluate(() => {
    const win = window as unknown as PerfWindow;
    const hook = win.__blancoTest;
    const stage = document.querySelector<HTMLElement>("[data-blanco-stage]");
    if (!hook || !stage) throw new Error("The board is not ready");
    const camera = hook.camera();
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const visible = (x: number, y: number): boolean =>
      x >= 0 && y >= 0 && x <= width && y <= height;
    const scene = hook.snapshot();
    let count = 0;
    for (const node of scene.nodes) {
      const { x, y, w, h } = node.pose;
      const centerX = (x + w / 2) * camera.zoom + camera.offsetX;
      const centerY = (y + h / 2) * camera.zoom + camera.offsetY;
      if (visible(centerX, centerY)) count++;
    }
    for (const edge of scene.edges) {
      const value = edge as {
        readonly a?: { readonly x?: number; readonly y?: number };
        readonly b?: { readonly x?: number; readonly y?: number };
      };
      if (
        value.a?.x === undefined ||
        value.a.y === undefined ||
        value.b?.x === undefined ||
        value.b.y === undefined
      )
        continue;
      const x = ((value.a.x + value.b.x) / 2) * camera.zoom + camera.offsetX;
      const y = ((value.a.y + value.b.y) / 2) * camera.zoom + camera.offsetY;
      if (visible(x, y)) count++;
    }
    return count;
  });
}

export async function runPan(
  page: Page,
  durationMs: number,
): Promise<{ readonly intervals: readonly number[]; readonly sample: Sample }> {
  const intervals = await page.evaluate(
    (duration) =>
      new Promise<number[]>((resolve) => {
        const stage = document.querySelector<HTMLElement>("[data-blanco-stage]");
        if (!stage) throw new Error("The board is not ready");
        const rect = stage.getBoundingClientRect();
        const clientX = rect.left + rect.width / 2;
        const clientY = rect.top + rect.height / 2;
        const samples: number[] = [];
        let previous: number | undefined;
        let started: number | undefined;
        const tick = (now: number): void => {
          if (previous !== undefined) samples.push(now - previous);
          previous = now;
          started ??= now;
          stage.dispatchEvent(
            new WheelEvent("wheel", {
              deltaX: -4,
              deltaY: -2,
              clientX,
              clientY,
              bubbles: true,
              cancelable: true,
            }),
          );
          if (now - started < duration) requestAnimationFrame(tick);
          else resolve(samples);
        };
        requestAnimationFrame(tick);
      }),
    durationMs,
  );
  const settled = intervals.slice(2);
  return { intervals: settled, sample: statistics(settled) };
}

export async function resetCamera(page: Page): Promise<void> {
  await page.evaluate(() => {
    const hook = (window as unknown as PerfWindow).__blancoTest;
    if (!hook) throw new Error("The board is not ready");
    hook.execute(
      "core.view.set",
      { camera: { zoom: 1, offsetX: 0, offsetY: 0 }, selection: hook.selection() },
      "host",
    );
  });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

export interface ClickTarget {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export async function chooseClickTargets(page: Page): Promise<readonly ClickTarget[]> {
  return page.evaluate(() => {
    const win = window as unknown as PerfWindow;
    const hook = win.__blancoTest;
    const stage = document.querySelector<HTMLElement>("[data-blanco-stage]");
    if (!hook || !stage) throw new Error("The board is not ready");
    const rect = stage.getBoundingClientRect();
    const camera = hook.camera();
    const targets: { id: string; x: number; y: number }[] = [];
    for (const node of hook.snapshot().nodes) {
      const { x, y, w, h } = node.pose;
      const screenX = (x + w / 2) * camera.zoom + camera.offsetX + rect.left;
      const screenY = (y + h / 2) * camera.zoom + camera.offsetY + rect.top;
      if (
        screenX > rect.left + 220 &&
        screenX < rect.right - 220 &&
        screenY > rect.top + 220 &&
        screenY < rect.bottom - 220
      )
        targets.push({ id: node.id, x: screenX, y: screenY });
    }
    return targets;
  });
}

export async function clickTargetIsUnobstructed(page: Page, target: ClickTarget): Promise<boolean> {
  return page.evaluate(({ x, y }) => {
    const stage = document.querySelector("[data-blanco-stage]");
    if (!stage) throw new Error("The board is not ready");
    return stage.contains(document.elementFromPoint(x, y));
  }, target);
}

export async function installClickProbe(page: Page, id: string): Promise<void> {
  await page.evaluate((target) => {
    const win = window as unknown as PerfWindow;
    const stage = document.querySelector<HTMLElement>("[data-blanco-stage]");
    if (!stage) throw new Error("The board is not ready");
    win.__perfInput = undefined;
    const onDown = (event: PointerEvent): void => {
      const start = performance.now();
      if (!(event.target instanceof Element) || !stage.contains(event.target)) {
        win.__perfInput = { start, end: start, matched: false };
        return;
      }
      let attempts = 0;
      const check = (): void => {
        attempts++;
        const selection = win.__blancoTest?.selection() ?? [];
        if (selection.includes(target)) {
          requestAnimationFrame(() => {
            win.__perfInput = { start, end: performance.now(), matched: true };
          });
        } else if (attempts < 240) {
          requestAnimationFrame(check);
        } else {
          win.__perfInput = { start, end: performance.now(), matched: false };
        }
      };
      requestAnimationFrame(check);
    };
    document.addEventListener("pointerdown", onDown, { capture: true, once: true });
  }, id);
}

export async function readClickProbe(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    const value = (window as unknown as PerfWindow).__perfInput;
    return value?.matched === true ? value.end - value.start : null;
  });
}
