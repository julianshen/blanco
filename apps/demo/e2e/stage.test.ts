import { test, expect } from "@playwright/test";
import type {} from "../src/index";

test("arch p7, D-03, E-01, hard rule 8: canvas, atomic drag, persistence, anchored zoom and durability", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("/");
  await expect(page.locator("#status")).toHaveText("Saved");
  const bounds = await page.locator("canvas").first().boundingBox();
  expect(bounds).toEqual({ x: 0, y: 0, width: 1100, height: 760 });
  await page.getByRole("button", { name: "Sticky", exact: true }).click();
  await expect(page.locator("#status")).toHaveText("Saved");
  const before = await page.evaluate(() => ({
    scene: window.__blancoTest!.snapshot(),
    writes: window.__blancoTest!.writes(),
  }));
  const node = before.scene.nodes[0];
  if (!node) throw new Error("Missing created sticky");
  await page.mouse.move(node.pose.x + 40, node.pose.y + 40);
  await page.mouse.down();
  await page.mouse.move(node.pose.x + 150, node.pose.y + 100, { steps: 10 });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.writes()))
    .toBe(before.writes + 1);
  await expect(page.locator("#status")).toHaveText("Saved");
  const moved = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]?.pose);
  expect(moved?.x).toBe(node.pose.x + 110);
  expect(moved?.y).toBe(node.pose.y + 60);
  await page.reload();
  await expect(page.locator("#status")).toHaveText("Saved");
  expect(await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]?.pose)).toEqual(moved);
  const old = await page.evaluate(() => window.__blancoTest!.camera());
  await page
    .locator("#board")
    .dispatchEvent("wheel", { clientX: 650, clientY: 420, deltaY: -100, ctrlKey: true });
  const camera = await page.evaluate(() => window.__blancoTest!.camera());
  expect(camera.zoom).toBeGreaterThan(old.zoom);
  expect((650 - camera.offsetX) / camera.zoom).toBeCloseTo((650 - old.offsetX) / old.zoom, 8);
  expect((420 - camera.offsetY) / camera.zoom).toBeCloseTo((420 - old.offsetY) / old.zoom, 8);
  await page.evaluate(() => {
    window.__blancoTest!.delayWrites();
  });
  await page.getByRole("button", { name: "Sticky", exact: true }).click();
  await expect(page.locator("#status")).toHaveText("Saving…");
  await page.evaluate(() => {
    window.__blancoTest!.releaseWrites();
  });
  await expect(page.locator("#status")).toHaveText("Saved");
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await expect(page.locator("#status")).toHaveText("Saved");
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await page.screenshot({ path: "../../.claude/evidence/TASK-16/stage-demo.png" });
  expect(errors).toEqual([]);
  await page.evaluate(() => window.__blancoTest!.close());
});

test("arch p7: offset coordinates, coalescing, cancellation, resize and disposal", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#status")).toHaveText("Saved");
  await page.getByRole("button", { name: "Sticky", exact: true }).click();
  await expect(page.locator("#status")).toHaveText("Saved");
  await page.locator("#board").evaluate((el) => {
    el.style.left = "50px";
    el.style.top = "60px";
  });
  await expect
    .poll(async () => (await page.locator("canvas").first().boundingBox())?.width)
    .toBe(1050);
  await page.mouse.move(210, 250);
  await page.mouse.down();
  const down = await page.evaluate(() =>
    window.__blancoTest!.pointers().find((p) => p.phase === "down"),
  );
  expect(down?.pointer.world).toEqual({ x: 160, y: 190 });
  expect(down?.pointer.targets).toHaveLength(1);
  const coalesced = await page.evaluate(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => {
        resolve();
      }),
    );
    const before = window.__blancoTest!.pointers().filter((p) => p.phase === "move").length;
    const board = document.querySelector("#board")!;
    for (let i = 0; i < 20; i++)
      board.dispatchEvent(
        new PointerEvent("pointermove", {
          pointerId: 1,
          clientX: 230 + i,
          clientY: 290,
          pointerType: "mouse",
          buttons: 1,
        }),
      );
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => {
        resolve();
      }),
    );
    return window.__blancoTest!.pointers().filter((p) => p.phase === "move").length - before;
  });
  expect(coalesced).toBe(1);
  expect(await page.evaluate(() => window.__blancoTest!.preview())).not.toBeNull();
  await page.locator("#board").dispatchEvent("pointercancel", { pointerId: 1 });
  expect(await page.evaluate(() => window.__blancoTest!.preview())).toBeNull();
  await page.mouse.up();
  expect(await page.evaluate(() => window.__blancoTest!.writes())).toBe(1);
  await page.mouse.move(210, 250);
  await page.mouse.down();
  await page.mouse.move(260, 270);
  await page.locator("#board").dispatchEvent("lostpointercapture", { pointerId: 1 });
  await page.mouse.up();
  expect(
    await page.evaluate(
      () => window.__blancoTest!.pointers().filter((p) => p.phase === "cancel").length,
    ),
  ).toBe(2);
  expect(await page.evaluate(() => window.__blancoTest!.writes())).toBe(1);
  const previous = await page.evaluate(() => window.__blancoTest!.camera());
  await page.locator("#board").dispatchEvent("wheel", { deltaX: 20, deltaY: 30 });
  expect(await page.evaluate(() => window.__blancoTest!.camera())).toEqual({
    ...previous,
    offsetX: previous.offsetX - 20,
    offsetY: previous.offsetY - 30,
  });
  await page.evaluate(() => {
    window.__blancoTest!.disposeStage();
    window.__blancoTest!.disposeStage();
  });
  await expect(page.locator("canvas")).toHaveCount(0);
  const count = await page.evaluate(() => window.__blancoTest!.pointers().length);
  await page.locator("#board").dispatchEvent("pointermove", { clientX: 500, clientY: 300 });
  await page.setViewportSize({ width: 900, height: 600 });
  expect(await page.evaluate(() => window.__blancoTest!.pointers().length)).toBe(count);
  await page.evaluate(() => window.__blancoTest!.close());
});

test("D-03, TASK-18: reload stays writable via Web Locks; second tab is read-only until first closes", async ({
  context,
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#status")).toHaveText("Saved");
  await page.getByRole("button", { name: "Sticky", exact: true }).click();
  await expect(page.locator("#status")).toHaveText("Saved");

  const page2 = await context.newPage();
  await page2.goto("/");
  await expect(page2.locator("#status")).toHaveText("Read only");

  await page.close();
  await page2.reload();
  await expect(page2.locator("#status")).toHaveText("Saved");
  expect(await page2.evaluate(() => window.__blancoTest!.snapshot().nodes)).toHaveLength(1);
  await page2.evaluate(() => window.__blancoTest!.close());
});
