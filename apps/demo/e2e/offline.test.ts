import { expect, test } from "@playwright/test";
import type {} from "../src/index";

test("D-03: waits for precache completion before showing Ready offline", async ({
  context,
  page,
}) => {
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requested = false;
  await context.route("**/index.html", async (route) => {
    if (route.request().serviceWorker()) {
      requested = true;
      await gate;
    }
    await route.continue();
  });
  try {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Examples" })).toBeVisible();
    await expect.poll(() => requested).toBe(true);
    await expect(page.getByText("Preparing offline use…", { exact: true })).toBeVisible();
    await expect(page.getByText("Ready offline", { exact: true })).toHaveCount(0);
  } finally {
    release?.();
  }
  await expect(page.getByRole("status", { name: "Offline availability" })).toHaveText(
    "Ready offline",
  );
});

test("D-03: saves a sticky while offline and reopens it in a new tab", async ({
  context,
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("status", { name: "Offline availability" })).toHaveText(
    "Ready offline",
  );
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("heading", { name: "Untitled board" })).toBeVisible();
  const url = page.url();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const nodes = await page.evaluate(() => window.__blancoTest?.snapshot().nodes);
  expect(nodes).toEqual([expect.objectContaining({ type: "core.sticky" })]);
  await page.close();

  const reopened = await context.newPage();
  const response = await reopened.goto(url);
  expect(response?.fromServiceWorker()).toBe(true);
  await expect(reopened.getByRole("heading", { name: "Untitled board" })).toBeVisible();
  await expect(reopened.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  expect(await reopened.evaluate(() => window.__blancoTest?.snapshot().nodes)).toEqual(nodes);
});

test("D-03, arch p12: a waiting update keeps the active worker in older tabs", async ({
  context,
  page,
}) => {
  const status = { name: "Offline availability" };
  await page.goto("/");
  await expect(page.getByRole("status", status)).toHaveText("Ready offline");
  const oldTab = await context.newPage();
  await oldTab.goto("/");
  await expect(oldTab.getByRole("status", status)).toHaveText("Ready offline");

  // A new script URL creates an update using the preview server's generated worker.
  await page.evaluate(async () => {
    const current = await navigator.serviceWorker.ready;
    if (!current.active) throw new Error("Missing active worker");
    const update = new URL(current.active.scriptURL);
    update.searchParams.set("version", "next");
    await navigator.serviceWorker.register(update, { scope: current.scope });
  });
  const workers = (tab: typeof page) =>
    tab.evaluate(async () => {
      const current = await navigator.serviceWorker.ready;
      const controlling = navigator.serviceWorker.controller;
      return {
        controlling: controlling && new URL(controlling.scriptURL).search,
        waiting: current.waiting && new URL(current.waiting.scriptURL).search,
      };
    });
  await expect(page.getByRole("status", status)).toHaveText("Update available");
  await expect(oldTab.getByRole("status", status)).toHaveText("Update available");
  expect(await workers(page)).toEqual({ controlling: "", waiting: "?version=next" });
  await page.close();
  expect(await workers(oldTab)).toEqual({ controlling: "", waiting: "?version=next" });
  const next = context
    .serviceWorkers()
    .find((worker) => new URL(worker.url()).search === "?version=next");
  if (!next) throw new Error("Missing waiting worker");
  await oldTab.close();
  await expect
    .poll(() =>
      next.evaluate(() => {
        const { registration } = self as unknown as { registration: ServiceWorkerRegistration };
        return registration.active?.scriptURL;
      }),
    )
    .toBe(next.url());
});

test("F7 TASK-165: offline status clears the header and identity group on Kanban example at 1440x900", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page
    .getByRole("region", { name: "Examples" })
    .getByRole("button", { name: "Kanban" })
    .click();

  const offlineStatus = page.getByRole("status", { name: "Offline availability" });
  await expect(offlineStatus).toBeVisible();
  const header = page.locator(".blanco-header");
  await expect(header).toBeVisible();

  const statusBox = await offlineStatus.boundingBox();
  const headerBox = await header.boundingBox();
  const identityBox = await page.locator(".blanco-header-identity").boundingBox();
  expect(statusBox).not.toBeNull();
  expect(headerBox).not.toBeNull();
  expect(identityBox).not.toBeNull();

  const disjoint = (
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number },
  ) =>
    a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

  expect(disjoint(statusBox!, headerBox!)).toBe(true);
  expect(disjoint(statusBox!, identityBox!)).toBe(true);
});

test.describe("F7 TASK-165 phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("offline status is not shown over the phone canvas at 390x844", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).click();

    await expect(page.locator("[data-blanco-board][data-blanco-phone]")).toBeVisible();
    await expect(page.locator("[data-blanco-stage]")).toBeVisible();
    await expect(page.getByRole("status", { name: "Save state" })).toBeVisible();
    const status = page.getByRole("status", { name: "Offline availability" });
    await expect(status).toHaveCount(1);
    await expect(status).toHaveText(/Preparing offline use…|Ready offline|Update available/);

    const statusBox = await status.boundingBox();
    const canvasBox = await page.locator("[data-blanco-stage]").boundingBox();
    const coversNoCanvas =
      statusBox === null ||
      (statusBox.width <= 1 && statusBox.height <= 1) ||
      (canvasBox !== null &&
        (statusBox.x + statusBox.width <= canvasBox.x ||
          canvasBox.x + canvasBox.width <= statusBox.x ||
          statusBox.y + statusBox.height <= canvasBox.y ||
          canvasBox.y + canvasBox.height <= statusBox.y));
    expect(coversNoCanvas).toBe(true);
  });
});
