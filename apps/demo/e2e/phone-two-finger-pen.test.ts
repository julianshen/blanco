import { expect, test } from "@playwright/test";
import type {} from "../src/index";
import { stationaryTouchEnd } from "./touch-drag";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("Q-02: two fingers navigate while Pen stays ready for the next stroke", async ({
  context,
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await page
    .getByRole("toolbar", { name: "Phone tools" })
    .getByRole("button", { name: "More" })
    .tap();
  await page
    .getByRole("dialog", { name: "More tools" })
    .getByRole("button", { name: "Pen", exact: true })
    .tap();
  const camera = () => page.evaluate(() => window.__blancoTest!.camera());
  const nodes = () => page.evaluate(() => window.__blancoTest!.snapshot().nodes.length);
  const initial = await camera();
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
  await expect.poll(async () => (await camera()).zoom).toBeCloseTo(initial.zoom * 1.5, 3);
  await expect(page.getByRole("toolbar", { name: "Pen tools" })).toBeVisible();
  expect(await nodes()).toBe(0);

  await touch("touchStart", [[150, 350]]);
  await touch("touchMove", [[160, 360]]);
  await touch("touchMove", [[180, 370]]);
  await cdp.send("Input.dispatchTouchEvent", await stationaryTouchEnd());
  await expect.poll(nodes).toBe(1);
});
