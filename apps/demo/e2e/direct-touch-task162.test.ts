import { expect, test, type Locator, type Page } from "@playwright/test";
import { size } from "@blanco/theme";
import { projectNode, waitForCameraSettled } from "./camera-projection.config";
import { stationaryTouchEnd } from "./touch-drag";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
async function object(page: Page, type = "core.sticky", x = 90, linked = false) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const id = await page.evaluate(
    ({ type, x, linked }) => {
      const board = window.__blancoTest!;
      const props: Record<string, { kind: string; href: string }> = {};
      if (linked) props["link"] = { kind: "url", href: "https://example.org/" };
      board.execute("core.node.create", {
        type,
        exact: true,
        pose: { x, y: 285, w: 140, h: 120, r: 0 },
        texts: type === "core.rect" ? { label: "Original" } : { body: "Original" },
        props,
      });
      const id = board.selection()[0]!;
      board.execute("core.view.set", {
        selection: [],
        camera: { zoom: 1, offsetX: 0, offsetY: 0 },
      });
      return id;
    },
    { type, x, linked },
  );
  await waitForCameraSettled(page);
  return id;
}
async function clearsPhoneChrome(control: Locator) {
  await expect
    .poll(() =>
      control.evaluate((el) => {
        const box = el.getBoundingClientRect(),
          board = el.closest("[data-blanco-board]")!;
        const surfaces = board.querySelectorAll(
          ".blanco-header,.blanco-phone-bar,.blanco-phone-selection,.blanco-phone-fit",
        );
        return [...surfaces]
          .filter((s) => s.getClientRects().length)
          .every((s) => {
            const wall = s.getBoundingClientRect();
            return (
              box.right <= wall.left ||
              box.left >= wall.right ||
              box.bottom <= wall.top ||
              box.top >= wall.bottom
            );
          });
      }),
    )
    .toBe(true);
}
interface Point {
  x: number;
  y: number;
  id?: number;
}
async function gesture(page: Page, start: Point[], end: Point[], mid?: () => Promise<void>) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: start });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: end });
    await mid?.();
    await cdp.send("Input.dispatchTouchEvent", await stationaryTouchEnd());
  } finally {
    await cdp.detach();
  }
}
const nodes = (page: Page) => page.evaluate(() => window.__blancoTest!.snapshot().nodes);
const camera = (page: Page) => page.evaluate(() => window.__blancoTest!.camera());
test("B09 hard rule 6: drag an unselected sticky once; empty drags and two fingers navigate", async ({
  page,
}) => {
  const id = await object(page);
  const cam = await camera(page);
  await gesture(page, [{ x: 90, y: 540 }], [{ x: 118, y: 560 }]);
  await expect.poll(async () => (await camera(page)).offsetX).toBe(cam.offsetX + 28);
  await gesture(
    page,
    [
      { x: 120, y: 540, id: 0 },
      { x: 220, y: 540, id: 1 },
    ],
    [
      { x: 110, y: 540, id: 0 },
      { x: 230, y: 540, id: 1 },
    ],
  );
  await expect.poll(async () => (await camera(page)).zoom).toBeCloseTo(1.2, 3);
  await waitForCameraSettled(page);
  const b = await projectNode(page, id);
  const pose = (await nodes(page))[0]!.pose;
  await gesture(
    page,
    [{ x: b.centerX, y: b.centerY }],
    [{ x: b.centerX + 100, y: b.centerY }],
    async () => {
      await expect.poll(() => page.evaluate(() => window.__blancoTest!.selection())).toEqual([id]);
      await expect
        .poll(() => page.evaluate(() => window.__blancoTest!.preview()?.nodes[0]?.id))
        .toBe(id);
      expect((await nodes(page))[0]!.pose).toEqual(pose);
    },
  );
  await expect
    .poll(async () => Math.round(((await nodes(page))[0]!.pose.x - pose.x) * 1.2))
    .toBe(100);
  await page.locator("[data-blanco-stage]").press("Control+z");
  await expect.poll(async () => (await nodes(page))[0]?.pose).toEqual(pose);
});
for (const type of ["core.sticky", "core.rect", "core.text"]) {
  test(`B09: double-tap ${type} edits its label in place`, async ({ page }, info) => {
    const id = await object(page, type);
    const b = await projectNode(page, id);
    await page.touchscreen.tap(b.centerX, b.centerY);
    await page.touchscreen.tap(b.centerX, b.centerY);
    await page.screenshot({ path: info.outputPath("label-editor.png") });
    const input = page.getByRole("textbox", { name: "Edit text", exact: true });
    await expect(input).toBeFocused();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    if (type === "core.sticky") {
      await page.evaluate(() => {
        const vp = window.visualViewport;
        if (!vp) throw Error("Missing visual viewport");
        Object.defineProperty(vp, "height", { configurable: true, value: 320 });
        vp.dispatchEvent(new Event("resize"));
      });
      await expect
        .poll(async () => {
          const r = (await input.boundingBox())!;
          return r.y + r.height;
        })
        .toBeLessThanOrEqual(320);
      await expect(input).toBeFocused();
      await clearsPhoneChrome(input);
      await page.evaluate(() => {
        const vp = window.visualViewport!;
        Object.defineProperty(vp, "offsetTop", { configurable: true, value: 275 });
        vp.dispatchEvent(new Event("scroll"));
      });
      await expect.poll(async () => (await input.boundingBox())!.y).toBeGreaterThanOrEqual(275);
      await clearsPhoneChrome(input);
    }
    await input.fill("After double tap");
    await input.press("Escape");
    await expect
      .poll(async () => (await nodes(page))[0]?.texts[type === "core.rect" ? "label" : "body"])
      .toBe("After double tap");
  });
}
test("B09 Q-02: four touch resize targets clear the linked rectangle and commit on release", async ({
  page,
}, info) => {
  const id = await object(page, "core.rect", 90, true);
  const b = await projectNode(page, id);
  await page.touchscreen.tap(b.centerX, b.centerY);
  await page.screenshot({ path: info.outputPath("linked-rectangle.png") });
  const handles = page.locator("[data-blanco-phone-handle]");
  await expect(handles).toHaveCount(4);
  const link = (await page.locator("[data-blanco-link-icon]").boundingBox())!;
  const rectangles = [link];
  for (const handle of await handles.all()) {
    const r = (await handle.boundingBox())!;
    expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(size["target.min"]);
    for (const box of rectangles)
      expect(
        r.x >= box.x + box.width ||
          r.x + r.width <= box.x ||
          r.y >= box.y + box.height ||
          r.y + r.height <= box.y,
      ).toBe(true);
    rectangles.push(r);
  }
  const se = (await page.locator('[data-blanco-phone-handle="se"]').boundingBox())!;
  // Start inside the 44 px hit box but outside the painted square.
  const start = { x: se.x + se.width - 2, y: se.y + se.height - 2 };
  const pose = (await nodes(page))[0]!.pose;
  await gesture(page, [start], [{ x: start.x + 30, y: start.y + 35 }], async () => {
    await expect
      .poll(() => page.evaluate(() => window.__blancoTest!.preview()?.nodes[0]?.pose.w))
      .toBe(pose.w + 30);
    expect((await nodes(page))[0]!.pose).toEqual(pose);
  });
  await expect
    .poll(async () => (await nodes(page))[0]?.pose)
    .toMatchObject({ w: pose.w + 30, h: pose.h + 35 });
  await page.locator("[data-blanco-stage]").press("Control+z");
  await expect.poll(async () => (await nodes(page))[0]?.pose).toEqual(pose);
});
test("B09 Q-02: phone quick-add dots are visible and inside the viewport", async ({
  page,
}, info) => {
  const id = await object(page, "core.sticky", -22);
  const b = await projectNode(page, id);
  await page.touchscreen.tap(b.centerX, b.centerY);
  await page.screenshot({ path: info.outputPath("selected-sticky.png") });
  const dots = page.locator("[data-blanco-quick-add]");
  await expect(quickAddButton(page, "left")).toHaveCount(0);
  await expect(dots).toHaveCount(3);
  for (const dot of await dots.all()) {
    const r = (await dot.boundingBox())!,
      glyph = (await dot.locator("span").boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(390);
    expect(r.y + r.height).toBeLessThanOrEqual(844);
    expect(Math.min(glyph.width, glyph.height)).toBeGreaterThanOrEqual(size.space["4"]);
  }
});

test("B09: double-tap inside a selected sticky corner opens its canvas editor", async ({
  page,
}) => {
  const id = await object(page);
  const b = await projectNode(page, id);
  await page.touchscreen.tap(b.centerX, b.centerY);
  await expect(page.locator("[data-blanco-phone-handle]")).toHaveCount(4);
  for (let i = 0; i < 2; i++) await page.touchscreen.tap(b.x + 10, b.y + 10);
  await expect(page.getByRole("textbox", { name: "Edit text", exact: true })).toBeFocused();
});

test("B09 hard rule 7: keyboard placement on phone opens one sticky editor", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await page.getByRole("button", { name: "Sticky", exact: true }).tap();
  await page.locator("[data-blanco-stage]").press("Enter");
  const editor = page.locator(
    'textarea[aria-label="Edit text"],textarea[data-blanco-inspector-field="text:body"]',
  );
  await expect(editor).toHaveCount(1);
  await expect(
    page.getByRole("dialog").getByRole("textbox", { name: "body", exact: true }),
  ).toBeFocused();
});

test("B09: adding a second finger cancels an object move before pinching", async ({
  page,
  context,
}) => {
  const id = await object(page);
  const b = await projectNode(page, id);
  const pose = (await nodes(page))[0]!.pose;
  const cdp = await context.newCDPSession(page);
  const first = { id: 0, x: b.centerX, y: b.centerY };
  const moved = { ...first, x: first.x + 25 };
  const second = { id: 1, x: moved.x + 75, y: moved.y };
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [first] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [moved] });
    await expect
      .poll(() => page.evaluate(() => window.__blancoTest!.preview()?.nodes[0]?.id))
      .toBe(id);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [moved, second],
    });
    await expect.poll(() => page.evaluate(() => window.__blancoTest!.preview())).toBeNull();
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [moved, { ...second, x: second.x + 30 }],
    });
    await cdp.send("Input.dispatchTouchEvent", await stationaryTouchEnd());
    await expect.poll(async () => (await camera(page)).zoom).toBeCloseTo(1.4, 3);
    expect((await nodes(page))[0]!.pose).toEqual(pose);
  } finally {
    await cdp.detach();
  }
});

test("B09: dragging a locked sticky leaves its preview and pose unchanged", async ({ page }) => {
  const id = await object(page);
  await page.evaluate((id) => {
    window.__blancoTest!.execute("core.lock.set", { ids: [id], locked: true });
  }, id);
  const node = (await nodes(page))[0]!;
  expect(node.locked).toBe(true);
  const b = await projectNode(page, id);
  await gesture(
    page,
    [{ x: b.centerX, y: b.centerY }],
    [{ x: b.centerX + 70, y: b.centerY }],
    async () => {
      await page.evaluate(
        () =>
          new Promise<void>((r) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                r();
              }),
            ),
          ),
      );
      expect(await page.evaluate(() => window.__blancoTest!.preview()?.nodes.length ?? 0)).toBe(0);
    },
  );
  expect((await nodes(page))[0]!.pose).toEqual(node.pose);
});
test("B09: resize from the single outward corner at quarter zoom", async ({ page }) => {
  const id = await object(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.view.set", {
      selection: [],
      camera: { zoom: 0.25, offsetX: 140, offsetY: 260 },
    });
  });
  await waitForCameraSettled(page);
  const b = await projectNode(page, id);
  await page.touchscreen.tap(b.centerX, b.centerY);
  const handles = page.locator("[data-blanco-phone-handle]");
  await expect(handles).toHaveCount(1);
  await expect(handles).toHaveAttribute("data-blanco-phone-handle", "se");
  const rect = (await handles.boundingBox())!;
  expect(rect.x).toBeGreaterThanOrEqual(b.x + b.width);
  const start = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  const pose = (await nodes(page))[0]!.pose;
  await gesture(page, [start], [{ x: start.x + 15, y: start.y + 20 }]);
  await expect
    .poll(async () => (await nodes(page))[0]?.pose)
    .toEqual({ ...pose, w: pose.w + 60, h: pose.h + 80 });
});

test("B09: tapping empty canvas inside a corner target deselects", async ({ page }) => {
  const id = await object(page);
  const b = await projectNode(page, id);
  await page.touchscreen.tap(b.centerX, b.centerY);
  const handle = page.locator('[data-blanco-phone-handle="nw"]');
  const box = (await handle.boundingBox())!;
  await page.touchscreen.tap(box.x + 1, box.y + 1);
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.selection())).toEqual([]);
});

for (const [edge, offsetY] of [
  ["header", -243],
  ["dock", 400],
] as const) {
  test(`B09: quick-add clears phone ${edge} controls`, async ({ page }) => {
    const id = await object(page);
    await page.evaluate((offsetY) => {
      window.__blancoTest!.execute("core.view.set", {
        selection: [],
        camera: { zoom: 1, offsetX: 0, offsetY },
      });
    }, offsetY);
    await waitForCameraSettled(page);
    const b = await projectNode(page, id);
    await page.touchscreen.tap(b.centerX, b.y + 30);
    const dots = page.locator("[data-blanco-quick-add]");
    await expect(quickAddButton(page, edge === "header" ? "above" : "below")).toHaveCount(0);
    await expect(quickAddButton(page, edge === "header" ? "below" : "above")).toBeVisible();
    await expect(dots).toHaveCount(edge === "header" ? 3 : 1);
    for (const dot of await dots.all()) await clearsPhoneChrome(dot);
  });
}
test("B09: the canvas editor opens clear of the phone bottom bars", async ({ page }) => {
  const id = await object(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.view.set", {
      selection: [],
      camera: { zoom: 1, offsetX: 0, offsetY: 375 },
    });
  });
  await waitForCameraSettled(page);
  const b = await projectNode(page, id);
  await page.touchscreen.tap(b.x + 35, b.y + 22);
  await page.touchscreen.tap(b.x + 35, b.y + 22);
  const input = page.getByRole("textbox", { name: "Edit text", exact: true });
  await expect(input).toBeFocused();
  await clearsPhoneChrome(input);
});

const quickAddSides = ["left", "right", "above", "below"] as const;
type Side = (typeof quickAddSides)[number];
function quickAddButton(page: Page, side: Side) {
  const suffix = side === "left" || side === "right" ? "to the " + side : side;
  return page.getByRole("button", { name: "Add sticky " + suffix, exact: true });
}
interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
function sideClearance(side: Side, source: Rect, other: Rect) {
  switch (side) {
    case "left":
      return source.x - (other.x + other.width);
    case "right":
      return other.x - (source.x + source.width);
    case "above":
      return source.y - (other.y + other.height);
    case "below":
      return other.y - (source.y + source.height);
  }
}
async function checkDot(page: Page, side: Side, source: Rect) {
  const button = quickAddButton(page, side);
  await expect(button).toBeVisible();
  const box = (await button.boundingBox())!;
  expect(box.width).toBe(size["target.min"]);
  expect(box.height).toBe(size["target.min"]);
  expect(sideClearance(side, source, box)).toBeGreaterThanOrEqual(0);
  const horizontal = side === "left" || side === "right";
  const centre = horizontal ? box.y + box.height / 2 : box.x + box.width / 2;
  expect(centre).toBeGreaterThanOrEqual(horizontal ? source.y : source.x);
  expect(centre).toBeLessThanOrEqual(
    horizontal ? source.y + source.height : source.x + source.width,
  );
  await clearsPhoneChrome(button);
}
for (const viewport of [
  { width: 390, height: 844 },
  { width: 393, height: 659 },
]) {
  test(`F1 X-11: a resized sticky keeps its add dots on their sides at ${String(viewport.height)} px high`, async ({
    page,
  }, info) => {
    await page.setViewportSize(viewport);
    const id = await object(page);
    const initial = await projectNode(page, id);
    const start = { x: initial.centerX, y: initial.centerY };
    await gesture(page, [start], [{ x: start.x + 25, y: start.y - 2 }]);
    async function resizeTo(x: number) {
      const handle = (await page.locator('[data-blanco-phone-handle="se"]').boundingBox())!;
      await gesture(
        page,
        [{ x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 }],
        [{ x, y: 518 }],
      );
      await expect
        .poll(async () => {
          const b = await projectNode(page, id);
          return Math.abs(b.x + b.width - x);
        })
        .toBeLessThanOrEqual(1);
    }
    await resizeTo(332);
    const source = await projectNode(page, id);
    await expect(quickAddButton(page, "left")).toBeVisible();
    await page.screenshot({ path: info.outputPath("phone-right-edge.png") });
    for (const side of quickAddSides)
      if (await quickAddButton(page, side).isVisible()) await checkDot(page, side, source);
    // At x=332 the right target still fits between the sticky and the workspace inset.
    await checkDot(page, "right", source);
    await resizeTo(363);
    const wider = await projectNode(page, id);
    expect(viewport.width - wider.x - wider.width).toBeLessThan(size["target.min"]);
    await expect(quickAddButton(page, "right")).toHaveCount(0);
    await checkDot(page, "left", wider);
    await checkDot(page, "above", wider);
    if (viewport.height === 844) await checkDot(page, "below", wider);
    else await expect(quickAddButton(page, "below")).toHaveCount(0);
  });
}
for (const side of quickAddSides) {
  test("F1 X-11: a centred phone sticky adds on its " + side + " side", async ({ page }) => {
    const id = await object(page);
    const source = await projectNode(page, id);
    await page.touchscreen.tap(source.centerX, source.centerY);
    for (const direction of quickAddSides) await checkDot(page, direction, source);
    await quickAddButton(page, side).tap();
    await expect.poll(async () => (await nodes(page)).length).toBe(2);
    const scene = await nodes(page);
    const original = scene.find((n) => n.id === id)!.pose;
    const created = scene.find((n) => n.id !== id)!.pose;
    expect(
      sideClearance(
        side,
        { ...original, width: original.w, height: original.h },
        { ...created, width: created.w, height: created.h },
      ),
    ).toBeGreaterThan(0);
  });
}
