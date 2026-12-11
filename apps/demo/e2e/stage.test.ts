import { test, expect, type Page } from "@playwright/test";
import type {} from "../src/index";
async function openBlank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

test("arch p7, D-03, E-01, hard rule 8: canvas, atomic drag, persistence, anchored zoom and durability", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await openBlank(page);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const bounds = await page.locator("canvas").first().boundingBox();
  expect(bounds).toEqual({ x: 0, y: 0, width: 1100, height: 760 });
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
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
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const moved = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]?.pose);
  expect(moved?.x).toBe(node.pose.x + 110);
  expect(moved?.y).toBe(node.pose.y + 60);
  await page.reload();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  expect(await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]?.pose)).toEqual(moved);
  const old = await page.evaluate(() => window.__blancoTest!.camera());
  await page
    .locator("[data-blanco-stage]")
    .dispatchEvent("wheel", { clientX: 650, clientY: 420, deltaY: -100, ctrlKey: true });
  const camera = await page.evaluate(() => window.__blancoTest!.camera());
  expect(camera.zoom).toBeGreaterThan(old.zoom);
  expect((650 - camera.offsetX) / camera.zoom).toBeCloseTo((650 - old.offsetX) / old.zoom, 8);
  expect((420 - camera.offsetY) / camera.zoom).toBeCloseTo((420 - old.offsetY) / old.zoom, 8);
  await page.evaluate(() => {
    window.__blancoTest!.delayWrites();
  });
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saving…");
  await page.evaluate(() => {
    window.__blancoTest!.releaseWrites();
  });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.getByRole("button", { name: "Shapes", exact: true }).click();
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await page.getByRole("menuitem", { name: "Fit board", exact: true }).click();
  await page.screenshot({ path: "test-results/stage-demo.png" });
  expect(errors).toEqual([]);
  await page.evaluate(() => window.__blancoTest!.close());
});

test("arch p7: offset coordinates, coalescing, cancellation, resize and disposal", async ({
  page,
}) => {
  await openBlank(page);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.locator("#board").evaluate((el) => {
    el.style.left = "50px";
    el.style.top = "60px";
  });
  await expect
    .poll(async () => (await page.locator("canvas").first().boundingBox())?.width)
    .toBe(1050);
  // The dock insert lands at the view centre (G-17); the client point maps to its centre
  // through the CSS offset (the camera is identity on a fresh board).
  const created = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.pose);
  const centre = { x: created.x + created.w / 2, y: created.y + created.h / 2 };
  await page.mouse.move(centre.x + 50, centre.y + 60);
  await page.mouse.down();
  const down = await page.evaluate(() =>
    window.__blancoTest!.pointers().find((p) => p.phase === "down"),
  );
  expect(down?.pointer.world).toEqual(centre);
  expect(down?.pointer.targets).toHaveLength(1);
  const coalesced = await page.evaluate(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => {
        resolve();
      }),
    );
    const before = window.__blancoTest!.pointers().filter((p) => p.phase === "move").length;
    const board = document.querySelector("[data-blanco-stage]")!;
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
  await page.locator("[data-blanco-stage]").dispatchEvent("pointercancel", { pointerId: 1 });
  expect(await page.evaluate(() => window.__blancoTest!.preview())).toBeNull();
  await page.mouse.up();
  expect(await page.evaluate(() => window.__blancoTest!.writes())).toBe(1);
  await page.mouse.move(centre.x + 50, centre.y + 60);
  await page.mouse.down();
  await page.mouse.move(centre.x + 100, centre.y + 80);
  await page.locator("[data-blanco-stage]").dispatchEvent("lostpointercapture", { pointerId: 1 });
  await page.mouse.up();
  expect(
    await page.evaluate(
      () => window.__blancoTest!.pointers().filter((p) => p.phase === "cancel").length,
    ),
  ).toBe(2);
  expect(await page.evaluate(() => window.__blancoTest!.writes())).toBe(1);
  const previous = await page.evaluate(() => window.__blancoTest!.camera());
  await page.locator("[data-blanco-stage]").dispatchEvent("wheel", { deltaX: 20, deltaY: 30 });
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
  await openBlank(page);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  const page2 = await context.newPage();
  await page2.goto(page.url());
  await expect(page2.getByRole("status", { name: "Save state" })).toHaveText("Open in another tab");
  const readOnlyTools = page2.getByRole("toolbar", { name: "Board tools" }).getByRole("button");
  await expect(readOnlyTools).toHaveCount(2);
  await expect(readOnlyTools.nth(0)).toHaveAccessibleName("Select");
  await expect(readOnlyTools.nth(1)).toHaveAccessibleName("More");
  await readOnlyTools.nth(1).click();
  const menu = page2.getByRole("menu", { name: "More tools" });
  await expect(menu.getByRole("menuitem")).toHaveCount(1);
  await expect(menu.getByRole("menuitem", { name: "Hand (H)" })).toBeVisible();

  await page.close();
  await page2.reload();
  await expect(page2.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  expect(await page2.evaluate(() => window.__blancoTest!.snapshot().nodes)).toHaveLength(1);
  await page2.evaluate(() => window.__blancoTest!.close());
});

test("E-05: editing a sticky with CJK text survives reload", async ({ page }) => {
  const text = "卡片顯示步行時間";
  await openBlank(page);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const sticky = page.getByRole("button", { name: "Sticky note", exact: true });
  await sticky.click();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const before = await page.evaluate(() => ({
    node: window.__blancoTest!.snapshot().nodes[0],
    writes: window.__blancoTest!.writes(),
  }));
  if (!before.node) throw new Error("Missing created sticky");
  await page.mouse.dblclick(before.node.pose.x + 40, before.node.pose.y + 40);
  const input = page.getByRole("textbox", { name: "Edit text" });
  await expect(input).toBeFocused();
  await input.evaluate((element: HTMLTextAreaElement) => {
    element.select();
  });
  await page.keyboard.insertText(text);
  await page.mouse.click(800, 650);
  await expect(input).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.writes()))
    .toBe(before.writes + 1);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.reload();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  expect(await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]?.texts["body"])).toBe(
    text,
  );
  await page.evaluate(() => window.__blancoTest!.close());
});

test("D-05, C-04: keyboard toolbar creates, undoes, and redoes a sticky", async ({ page }) => {
  await openBlank(page);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const toolbar = page.getByRole("toolbar", { name: "Board tools" });
  const names = [
    "Select",
    "Sticky note",
    "Text",
    "Shapes",
    "Pen",
    "Highlighter",
    "Eraser",
    "Connector",
    "More",
  ];
  const tree = await toolbar.ariaSnapshot();
  for (const name of names) expect(tree).toContain(`button "${name}"`);
  const history = await page.getByRole("toolbar", { name: "History" }).ariaSnapshot();
  for (const name of ["Undo", "Redo"]) expect(history).toContain(`button "${name}"`);
  const zoom = await page.getByRole("toolbar", { name: "Zoom" }).ariaSnapshot();
  for (const name of ["Zoom out", "Zoom in", "Fit"]) expect(zoom).toContain(`button "${name}"`);

  for (const control of [
    page.getByRole("link", { name: "Your boards" }),
    page.getByRole("button", { name: "Board outline" }),
    page.getByRole("heading", { name: "Untitled board" }).getByRole("button"),
    page.getByRole("button", { name: "Board actions" }),
    page.getByRole("button", { name: "Search", exact: true }),
    page.getByRole("button", { name: "Export", exact: true }),
  ]) {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }
  for (const name of names.slice(0, 2)) {
    await page.keyboard.press("Tab");
    await expect(toolbar.getByRole("button", { name, exact: true })).toBeFocused();
  }
  await expect(
    toolbar.locator(".blanco-ui-tooltip").filter({ hasText: "Sticky note (N)" }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes.length))
    .toBe(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  await page.keyboard.press("Control+z");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes.length))
    .toBe(0);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  await page.keyboard.press("Control+Shift+z");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes.length))
    .toBe(1);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.screenshot({ path: "../../.claude/evidence/TASK-23/header-toolbar.png" });
  await page.evaluate(() => window.__blancoTest!.close());
});

test("E-01, E-04: Pan changes the camera only and Connector accepts two clicks", async ({
  page,
}) => {
  await openBlank(page);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await expect(page.getByRole("heading", { name: "Untitled board" })).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("h");
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "More", exact: true })
    .click();
  await expect(page.getByRole("menuitem", { name: "Hand (H)" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await page.keyboard.press("Escape");
  await page.mouse.move(500, 400);
  await page.mouse.down();
  await page.mouse.move(568, 440);
  await page.mouse.up();
  expect(await page.evaluate(() => window.__blancoTest!.camera())).toEqual({
    offsetX: 68,
    offsetY: 40,
    zoom: 1,
  });
  expect(await page.evaluate(() => window.__blancoTest!.writes())).toBe(0);

  await page.getByRole("button", { name: "Connector" }).click();
  await page.mouse.click(600, 400);
  expect(await page.evaluate(() => window.__blancoTest!.writes())).toBe(0);
  await page.mouse.click(680, 430);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().edges[0]?.b))
    .toEqual({
      kind: "point",
      x: 612,
      y: 390,
    });
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.evaluate(() => window.__blancoTest!.close());
});
