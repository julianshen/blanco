import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";
import { phoneViewport, saveState } from "./demo-example.config";
import { stationaryTouchEnd } from "./touch-drag";

async function blankBoard(page: Page, phone = false): Promise<void> {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Blank board" });
  if (phone) await button.tap();
  else await button.click();
  await expect(saveState(page)).toHaveText("Saved locally");
}

test.describe("B21 TASK-160 phone export targets", () => {
  test.use(phoneViewport);

  test("At 390x844 every button in the Export dialog is at least 44x44", async ({ page }, info) => {
    await blankBoard(page, true);
    await page.evaluate(() => {
      const hook = window.__blancoTest!;
      hook.execute("core.node.create", {
        type: "core.section",
        pose: { x: 20, y: 20, w: 200, h: 160, r: 0 },
        texts: { title: "A" },
      });
      hook.execute("core.node.create", {
        type: "core.section",
        pose: { x: 260, y: 20, w: 200, h: 160, r: 0 },
        texts: { title: "B" },
      });
    });

    await page.getByRole("button", { name: "Export", exact: true }).tap();
    const dialog = page.getByRole("dialog", { name: "Export", exact: true });
    await expect(dialog).toBeVisible();

    const checkButtons = async () => {
      const buttons = await dialog.getByRole("button").all();
      expect(buttons.length).toBeGreaterThan(0);
      for (const button of buttons) {
        const box = await button.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
    };

    await checkButtons();
    await page.screenshot({
      path: info.outputPath("export-dialog-phone.png"),
      animations: "disabled",
    });

    // Switch to Section scope with 2+ sections so Choose section buttons appear
    await dialog.getByRole("button", { name: "Section", exact: true }).tap();
    const chooseSection = dialog.getByRole("group", { name: "Choose section" });
    await expect(chooseSection).toBeVisible();
    await checkButtons();
  });
});

test.describe("B16 TASK-160 phone Pen style does not swallow drawing or pinch", () => {
  test.use(phoneViewport);

  test("At 390x844 opening Pen style still allows canvas tap dot and two-finger pinch zoom", async ({
    context,
    page,
  }) => {
    await blankBoard(page, true);
    await page
      .getByRole("toolbar", { name: "Phone tools" })
      .getByRole("button", { name: "More" })
      .tap();
    await page
      .getByRole("dialog", { name: "More tools" })
      .getByRole("button", { name: "Pen", exact: true })
      .tap();

    const penBar = page.getByRole("toolbar", { name: "Pen tools" });
    await expect(penBar).toBeVisible();
    const styleToggle = penBar.locator("[aria-expanded]").first();
    await styleToggle.tap();
    await expect(penBar.locator(".blanco-pen-panel")).toBeVisible();

    const initialZoom = await page.evaluate(() => window.__blancoTest!.camera().zoom);
    await page.touchscreen.tap(195, 320);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const nodes = window.__blancoTest!.snapshot().nodes;
          return { count: nodes.length, type: nodes[0]?.type };
        }),
      )
      .toEqual({ count: 1, type: "core.freehand" });

    const cdp = await context.newCDPSession(page);
    const touch = async (type: "touchStart" | "touchMove", points: [number, number][]) => {
      await cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      });
    };
    await touch("touchStart", [
      [120, 310],
      [220, 310],
    ]);
    await touch("touchMove", [
      [115, 335],
      [265, 335],
    ]);
    await cdp.send("Input.dispatchTouchEvent", await stationaryTouchEnd());
    await expect
      .poll(async () => (await page.evaluate(() => window.__blancoTest!.camera())).zoom)
      .toBeCloseTo(initialZoom * 1.5, 3);
  });
});

test("B16 TASK-160: dismissing desktop Pen popover leaves no dot", async ({ page }) => {
  await blankBoard(page);
  await page.getByRole("button", { name: "Pen", exact: true }).click();
  const trigger = page.locator('.blanco-dock [role="region"] button[aria-expanded]').first();
  await trigger.click();
  await expect(page.locator(".blanco-dock .blanco-pen-panel")).toBeVisible();

  const stage = page.locator("[data-blanco-stage]");
  const box = await stage.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);

  await expect(page.locator(".blanco-dock .blanco-pen-panel")).toHaveCount(0);
  const afterDismiss = await page.evaluate(() => window.__blancoTest!.snapshot().nodes.length);
  expect(afterDismiss).toBe(0);
});

test("B16 TASK-160: deliberate tap with Pen popover closed draws a dot", async ({ page }) => {
  await blankBoard(page);
  await page.getByRole("button", { name: "Pen", exact: true }).click();
  const trigger = page.locator('.blanco-dock [role="region"] button[aria-expanded]').first();
  await trigger.click();
  await expect(page.locator(".blanco-dock .blanco-pen-panel")).toBeVisible();
  await trigger.click();
  await expect(page.locator(".blanco-dock .blanco-pen-panel")).toHaveCount(0);

  const stage = page.locator("[data-blanco-stage]");
  const box = await stage.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);

  await expect
    .poll(() =>
      page.evaluate(() => {
        const nodes = window.__blancoTest!.snapshot().nodes;
        return { count: nodes.length, type: nodes[0]?.type };
      }),
    )
    .toEqual({ count: 1, type: "core.freehand" });
});

test("P0 TASK-160: Start a board works when crypto.randomUUID is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(globalThis.crypto, "randomUUID", {
      value: undefined,
      configurable: true,
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  await expect(page.getByRole("alert")).toHaveCount(0);
});
