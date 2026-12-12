import { motion } from "@blanco/theme";
import { expect, test } from "@playwright/test";
import { waitForCameraSettled } from "./camera-projection.config";
import type {} from "./presence-page";

test("Q-06 §6: motion tokens apply to UI controls and camera jumps, and reduced-motion sets transitions/camera to 0ms while keeping toast timers", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("region", { name: "Whiteboard", exact: true })).toBeVisible();

  const zoomOut = page.getByRole("button", { name: /Zoom out/ });
  await expect(zoomOut).toBeVisible();

  const splitCss = (value: string): string[] => value.split(",").map((part) => part.trim());
  const normalButtonMotion = await zoomOut.evaluate((el) => {
    const s = getComputedStyle(el);
    return { duration: s.transitionDuration, timing: s.transitionTimingFunction };
  });
  expect(splitCss(normalButtonMotion.duration).every((v) => v === "0.12s")).toBe(true);
  expect(normalButtonMotion.timing).toContain("cubic-bezier(0.2, 0, 0, 1)");

  await page.getByRole("button", { name: /Fit/ }).click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  const normalMenuMotion = await menu.evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(splitCss(normalMenuMotion).every((v) => v === "0.12s")).toBe(true);
  await page.keyboard.press("Escape");

  // Create a sticky, pan away, and verify normal-motion camera jump glides (~280ms) before settling
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  const textEditor = page.getByRole("textbox", { name: "Edit text" });
  await expect(textEditor).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(textEditor).toHaveCount(0);

  const stage = page.getByRole("region", { name: "Whiteboard", exact: true });
  const box = await stage.boundingBox();
  if (!box) throw new Error("Missing stage box");
  const panAway = async (): Promise<void> => {
    await stage.focus();
    const startX = await page.evaluate(() => window.__blancoTest!.camera().offsetX);
    await page.keyboard.down("Space");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 400, box.y + box.height / 2 + 300);
    await expect
      .poll(() => page.evaluate(() => window.__blancoTest!.camera().offsetX))
      .toBeGreaterThan(startX);
    await page.mouse.up();
    await page.keyboard.up("Space");
  };
  const readCenterSticky = (): Promise<boolean> =>
    page.evaluate(() => {
      // Canvas 0 is shapes, canvas 1 is overlay
      const shapes = document.querySelectorAll("[data-blanco-stage] .konvajs-content canvas")[0];
      if (!(shapes instanceof HTMLCanvasElement)) return false;
      const ctx = shapes.getContext("2d");
      if (!ctx) return false;
      const dpr = shapes.width / Math.max(1, shapes.clientWidth);
      const size = Math.max(1, Math.floor(40 * dpr));
      const x = Math.max(0, Math.floor(shapes.width / 2 - size / 2));
      const y = Math.max(0, Math.floor(shapes.height / 2 - size));
      const data = ctx.getImageData(x, y, size, size).data;
      for (let i = 3; i < data.length; i += 4) {
        if ((data[i] ?? 0) > 200) return true;
      }
      return false;
    });
  const isCenterSticky = (): Promise<boolean> =>
    page
      .evaluate(
        () =>
          new Promise<boolean>((resolve) =>
            requestAnimationFrame(() => {
              resolve(true);
            }),
          ),
      )
      .then(readCenterSticky);

  await panAway();
  await waitForCameraSettled(page);
  await expect.poll(readCenterSticky).toBe(false);
  await page.getByRole("button", { name: /Fit/ }).click();
  await page.getByRole("menuitem", { name: "Fit board" }).focus();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5000);
  const startX = await page.evaluate(() => window.__blancoTest!.camera().offsetX);
  await page.keyboard.press("Enter");
  const targetX = await page.evaluate(() => window.__blancoTest!.camera().offsetX);
  expect(targetX).not.toBe(startX);
  // The editor publishes Fit's destination immediately. Step the paused clock until the
  // rendered shapes layer has actually moved between its starting point and destination.
  await expect
    .poll(async () => {
      await page.clock.runFor(16);
      const x = await page.evaluate(() => {
        const { Konva } = window as Window & {
          Konva?: { stages: { getLayers(): { x(): number }[] }[] };
        };
        return Konva?.stages[0]?.getLayers()[0]?.x();
      });
      return x !== undefined && x > Math.min(startX, targetX) && x < Math.max(startX, targetX);
    })
    .toBe(true);
  expect(await page.evaluate(() => window.__blancoTest?.cameraSettled())).toBe(false);
  expect(await readCenterSticky()).toBe(false);
  await page.clock.runFor(motion.camera);
  await waitForCameraSettled(page);
  expect(await readCenterSticky()).toBe(true);
  await page.clock.resume();

  await page.emulateMedia({ reducedMotion: "reduce" });
  const reducedButtonMotion = await zoomOut.evaluate(
    (el) => getComputedStyle(el).transitionDuration,
  );
  expect(splitCss(reducedButtonMotion).every((v) => v === "0s")).toBe(true);

  await page.getByRole("button", { name: /Fit/ }).click();
  await expect(menu).toBeVisible();
  const reducedMenuMotion = await menu.evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(splitCss(reducedMenuMotion).every((v) => v === "0s")).toBe(true);
  await page.keyboard.press("Escape");

  // Pan away again, then trigger Fit board and verify 0ms jump on next frame under reduced motion
  await panAway();
  await waitForCameraSettled(page);
  await expect.poll(readCenterSticky).toBe(false);
  await page.getByRole("button", { name: /Fit/ }).click();
  await page.getByRole("menuitem", { name: "Fit board" }).focus();
  await page.keyboard.press("Enter");
  expect(await isCenterSticky()).toBe(true);
  expect(await page.evaluate(() => window.__blancoTest?.cameraSettled())).toBe(true);

  // Toast hold timer keeps its duration under reduced motion
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByRole("button", { name: "Selection actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Lock" }).click();
  await page.mouse.move(0, 0);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5000);
  await page.keyboard.press("Delete");
  const toast = page.locator("[data-blanco-notification]").filter({ hasText: "Sticky note" });
  await expect(toast).toBeVisible();
  await page.clock.runFor(motion.toastHold - 1);
  await expect(toast).toBeVisible();
  await page.clock.runFor(200);
  await expect(toast).toHaveCount(0);
});

test("§9.1 §3.6: remote presence starts at presence.2 and clamps cursor chips 8px inside viewport", async ({
  page,
}) => {
  await page.goto("/e2e/presence.html");
  const alice = page.getByRole("region", { name: "Alice view" });
  const bob = page.getByRole("region", { name: "Bob view" });

  const aliceAvatar = bob.getByRole("button", { name: "Alice" });
  await expect(aliceAvatar).toBeVisible();
  // presence.2 = #167465 -> rgb(22, 116, 101)
  const aliceBg = await aliceAvatar.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(aliceBg).toBe("rgb(22, 116, 101)");

  await page.getByRole("button", { name: "Join Yuki" }).click();
  const yukiAvatar = bob.getByRole("button", { name: "Yuki" });
  await expect(yukiAvatar).toBeVisible();
  // presence.3 = #a8431f -> rgb(168, 67, 31)
  const yukiBg = await yukiAvatar.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(yukiBg).toBe("rgb(168, 67, 31)");

  // Hover near the bottom-right edge of Bob's viewport so the cursor arrow stays clear of the 8px margin
  // while the un-clamped chip at (+12, +16) would overflow without 8px viewport clamping.
  const bobStage = bob.getByRole("region", { name: "Whiteboard" });
  const bobBox = await bobStage.boundingBox();
  if (!bobBox) throw new Error("Missing Bob stage box");

  const aliceStage = alice.getByRole("region", { name: "Whiteboard" });
  await aliceStage.hover({
    position: { x: Math.max(10, bobBox.width - 30), y: Math.max(10, bobBox.height - 30) },
  });

  const overlay = bob.locator(".konvajs-content canvas").last();
  await expect
    .poll(() =>
      overlay.evaluate((el: HTMLCanvasElement) => {
        const ctx = el.getContext("2d");
        if (!ctx) return { hasInside: false, hasMarginViolation: true };
        const dpr = el.width / Math.max(1, el.clientWidth);
        const margin = Math.floor(8 * dpr);
        const w = el.width;
        const h = el.height;
        const hasPresence2 = (data: Uint8ClampedArray): boolean => {
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i] ?? 0;
            const g = data[i + 1] ?? 0;
            const b = data[i + 2] ?? 0;
            const a = data[i + 3] ?? 0;
            if (
              a > 200 &&
              Math.abs(r - 22) < 15 &&
              Math.abs(g - 116) < 15 &&
              Math.abs(b - 101) < 15
            ) {
              return true;
            }
          }
          return false;
        };
        // Check bottom 6px strip (inside 8px margin) for presence.2 (#167465 = 22,116,101) chip pixels
        const strip = Math.max(1, Math.floor(6 * dpr));
        const bottomEdge = ctx.getImageData(0, h - strip, w, strip).data;
        const hasMarginViolation = hasPresence2(bottomEdge);
        // Check clamped region inside margin near bottom-right
        const region = ctx.getImageData(
          Math.max(0, w - Math.floor(140 * dpr)),
          Math.max(0, h - Math.floor(60 * dpr)),
          Math.min(w, Math.floor(140 * dpr)) - margin,
          Math.min(h, Math.floor(60 * dpr)) - margin,
        ).data;
        const hasInside = hasPresence2(region);
        return { hasInside, hasMarginViolation };
      }),
    )
    .toEqual({ hasInside: true, hasMarginViolation: false });
});
