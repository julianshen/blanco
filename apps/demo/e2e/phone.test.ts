import { stationaryTouchEnd } from "./touch-drag";
import { expect, test } from "@playwright/test";
import type {} from "../src/index";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("product p8, Q-02: phone pans, selects, moves, connects, edits and sizes its controls", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const canvas = page.getByRole("region", { name: "Whiteboard" });
  const toolbar = page.getByRole("toolbar", { name: "Phone tools" });
  await expect(toolbar).toBeVisible();
  await page.evaluate(() => {
    const add = (x: number, y: number, body: string): void => {
      window.__blancoTest?.execute("core.node.create", {
        type: "core.sticky",
        pose: { x, y, w: 85, h: 65, r: 0 },
        texts: { body },
      });
    };
    add(75, 130, "First stop");
    add(240, 180, "Second stop");
  });
  const state = () =>
    page.evaluate(() => {
      const board = window.__blancoTest;
      return { scene: board?.snapshot(), selection: board?.selection(), camera: board?.camera() };
    });
  await expect.poll(async () => (await state()).scene?.nodes.length).toBe(2);
  const [first, second] = (await state()).scene?.nodes ?? [];
  if (!first || !second) throw new Error("Missing stickies");
  const cdp = await context.newCDPSession(page);
  const drag = async (x: number, y: number, dx: number, dy: number): Promise<void> => {
    // Keep the movement speed consistent across CI workers.
    const start = (Date.now() - 20) / 1000;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
      timestamp: start,
    });
    for (const part of [0.5, 1])
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        timestamp: start + part * 0.016,
        touchPoints: [{ x: x + part * dx, y: y + part * dy }],
      });
    await cdp.send("Input.dispatchTouchEvent", await stationaryTouchEnd());
  };
  const initial = (await state()).camera;
  await drag(185, 360, 14, 24);
  await expect.poll(async () => (await state()).camera?.offsetY).toBe((initial?.offsetY ?? 0) + 24);
  await toolbar.getByRole("button", { name: "More", exact: true }).tap();
  await page
    .getByRole("dialog", { name: "More tools" })
    .getByRole("button", { name: "Hand", exact: true })
    .tap();
  const pan = toolbar.getByRole("button", { name: "Pan", exact: true });
  await expect(pan).toBeVisible();
  await drag(115, 177, 9, 15);
  await expect.poll(async () => (await state()).camera?.offsetY).toBe((initial?.offsetY ?? 0) + 39);
  expect((await state()).scene?.nodes[0]?.pose).toEqual(first.pose);
  await pan.tap();

  const project = async (x: number, y: number) => {
    const camera = (await state()).camera;
    if (!camera) throw new Error("Missing camera");
    return {
      x: x * camera.zoom + camera.offsetX,
      y: y * camera.zoom + camera.offsetY,
      zoom: camera.zoom,
    };
  };
  const tap = async (x: number, y: number) => {
    const point = await project(x, y);
    await page.touchscreen.tap(point.x, point.y);
  };
  await tap(110, 157);
  const sheet = page.getByRole("dialog", { name: /First stop/ });
  await expect(page.getByRole("toolbar", { name: "Object actions" })).toBeVisible();
  expect((await state()).selection).toEqual([first.id]);
  const point = await project(110, 157);
  await drag(point.x, point.y, 30 * point.zoom, 12 * point.zoom);
  await expect.poll(async () => (await state()).scene?.nodes[0]?.pose.x).toBe(first.pose.x + 30);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  await page.getByRole("button", { name: "Edit", exact: true }).tap();
  const field = sheet.getByRole("textbox", { name: "body", exact: true });
  await field.fill("First stop revised");
  await sheet.getByRole("button", { name: "Done" }).tap();
  await expect
    .poll(async () => (await state()).scene?.nodes[0]?.texts["body"])
    .toBe("First stop revised");
  await tap(140, 169);
  await page.getByRole("button", { name: "Edit", exact: true }).tap();
  const revised = page.getByRole("dialog", { name: /First stop revised/ });
  await expect(revised.getByRole("textbox", { name: "body", exact: true })).toHaveValue(
    "First stop revised",
  );

  const undersized = await page
    .locator(
      "[data-blanco-board] :is(button, a, input, textarea, select, [role='button'], [tabindex='0']):visible",
    )
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        const { width, height } = element.getBoundingClientRect();
        return width < 44 || height < 44
          ? [element.getAttribute("aria-label") ?? element.textContent]
          : [];
      }),
    );
  expect(undersized).toEqual([]);
  if (process.env["TASK_33_SCREENSHOT"])
    await page.screenshot({ path: process.env["TASK_33_SCREENSHOT"] });
  await revised.getByRole("button", { name: "Done" }).tap();
  await toolbar.getByRole("button", { name: "More", exact: true }).tap();
  await page.getByRole("button", { name: "Connector" }).tap();
  await tap(145, 171);
  await tap(280, 208);
  await expect.poll(async () => (await state()).scene?.edges.length).toBe(1);
  expect((await state()).scene?.edges[0]).toMatchObject({
    a: { kind: "bound", target: first.id },
    b: { kind: "bound", target: second.id },
  });

  await page.touchscreen.tap(205, 340);
  await toolbar.getByRole("button", { name: "More" }).tap();
  await page.getByRole("button", { name: "Select multiple" }).tap();
  const selectionBar = page.getByRole("toolbar", { name: "Selection tools" });
  await tap(145, 171);
  await tap(280, 208);
  await expect(selectionBar).toContainText("2 selected");
  await tap(145, 171);
  await expect(selectionBar).toContainText("1 selected");
  await selectionBar.getByRole("button", { name: "Done" }).tap();

  const beforeTwo = await state();
  const touches = [
    { x: 180, y: 300, id: 1 },
    { x: 280, y: 300, id: 2 },
  ];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: touches });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: touches.map(({ x, y, id }) => ({ x: x + 15, y: y + 30, id })),
  });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect
    .poll(async () => (await state()).camera?.offsetY)
    .toBeCloseTo((beforeTwo.camera?.offsetY ?? 0) + 30, 4);
  expect((await state()).scene?.nodes).toEqual(beforeTwo.scene?.nodes);
  await expect(canvas).toBeVisible();
});

test("product p8: a resized visual viewport leaves the same focused field and Done above it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  const toolbar = page.getByRole("toolbar", { name: "Phone tools" });
  await toolbar.getByRole("button", { name: "More", exact: true }).tap();
  await page
    .getByRole("dialog", { name: "More tools" })
    .getByRole("button", { name: "Text", exact: true })
    .tap();
  await page.touchscreen.tap(180, 300);
  const sheet = page.getByRole("dialog");
  const title = sheet.getByRole("heading");
  const field = sheet.getByRole("textbox", { name: "body", exact: true });
  const done = sheet.getByRole("button", { name: "Done" });
  await expect(field).toBeFocused();
  await field.fill("Keep my draft");
  await field.evaluate((element) => {
    const input = element as HTMLTextAreaElement;
    input.setSelectionRange(4, 4);
    input.dataset["testIdentity"] = "same-field";
  });
  await page.evaluate(() => {
    const viewport = window.visualViewport;
    if (!viewport) throw new Error("Missing visual viewport");
    Object.defineProperty(viewport, "height", { configurable: true, value: 340 });
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect
    .poll(async () => {
      const boxes = await Promise.all([
        title.boundingBox(),
        field.boundingBox(),
        done.boundingBox(),
      ]);
      return boxes.every((box) => box !== null && box.y >= 0 && box.y + box.height <= 341);
    })
    .toBe(true);
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("data-test-identity", "same-field");
  await expect(field).toHaveValue("Keep my draft");
  expect(await field.evaluate((element) => (element as HTMLTextAreaElement).selectionStart)).toBe(
    4,
  );
  await page.evaluate(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    Object.defineProperty(viewport, "height", { configurable: true, value: window.innerHeight });
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect(toolbar).toBeVisible();
  await expect(field).toHaveValue("Keep my draft");
  await expect(field).toHaveAttribute("data-test-identity", "same-field");
  for (const width of [768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(toolbar).toHaveCount(0);
    await expect(page.getByRole("toolbar", { name: "Board tools" })).toBeVisible();
  }
});

test("product p16: the Kanban phone sheet exposes Move to", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Kanban task board/ }).tap();
  await page.getByRole("button", { name: "TR-46 Walking time" }).tap();
  const sheet = page.getByRole("dialog", { name: /Walking time/ });
  await sheet.getByRole("button", { name: "Expand sheet" }).tap();
  await expect(sheet.getByRole("textbox", { name: "Title", exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Move to" }).tap();
  const column = sheet.getByRole("combobox", { name: "Column" });
  await expect(column).toBeVisible();
  expect(
    await column.evaluate((element) => element.getBoundingClientRect().height),
  ).toBeGreaterThanOrEqual(44);
  await column.selectOption({ label: "In Progress" });
  await sheet.getByRole("button", { name: "Last", exact: true }).tap();
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__blancoTest?.snapshot().nodes.find((node) => node.id === "TR-46")?.parentId,
      ),
    )
    .toBe("progress");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
});

test("K13: typing into a new phone text block fits its selection box", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await page
    .getByRole("toolbar", { name: "Phone tools" })
    .getByRole("button", { name: "More", exact: true })
    .tap();
  await page
    .getByRole("dialog", { name: "More tools" })
    .getByRole("button", { name: "Text", exact: true })
    .tap();
  await page.touchscreen.tap(180, 300);
  const sheet = page.getByRole("dialog");
  const body = sheet.getByRole("textbox", { name: "body", exact: true });
  await expect(body).toBeFocused();
  await page.keyboard.type("Idea");
  await sheet.getByRole("button", { name: "Done", exact: true }).tap();
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__blancoTest!.snapshot().nodes.find((n) => n.type === "core.text")?.pose.w,
      ),
    )
    .toBeLessThan(80);
});
