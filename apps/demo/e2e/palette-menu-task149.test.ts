import { projectNode } from "./camera-projection.config";

import { expect, test, type Page } from "@playwright/test";
import { saveState } from "./demo-example.config";
test.use({ viewport: { width: 1440, height: 900 } });
async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
}
test("X-02: keyboard palette aligns the selection, restores focus and hands a query to Search", async ({
  page,
}, info) => {
  await blank(page);
  const stage = page.locator("[data-blanco-stage]");
  const ids = await page.evaluate(() => {
    const b = window.__blancoTest!;
    const ids = [200, 400].map((x) => {
      b.execute("core.node.create", {
        type: "core.rect",
        exact: true,
        pose: { x, y: x, w: 80, h: 80, r: 0 },
      });
      return b.selection()[0]!;
    });
    b.execute("core.select.set", { ids });
    return ids;
  });
  await stage.focus();
  await page.keyboard.press("Control+k");
  const box = page.getByRole("combobox", { name: "Command palette" });
  await page.screenshot({ path: info.outputPath("palette-open.png") });
  await box.fill("align le");
  await page.screenshot({ path: info.outputPath("palette-results.png") });
  await expect(page.getByRole("option").last()).toHaveText("Search board for 'align le'");
  await box.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(
        (ids) =>
          window
            .__blancoTest!.snapshot()
            .nodes.filter((n) => ids.includes(n.id))
            .map((n) => n.pose.x),
        ids,
      ),
    )
    .toEqual([200, 200]);
  await stage.focus();
  await stage.press("Control+k");
  await box.press("Escape");
  await expect(stage).toBeFocused();
  await stage.press("Control+k");
  await box.fill("nonexistent zebra");
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("palette-no-match.png") });
  await box.press("Enter");
  await expect(page.locator('input[value="nonexistent zebra"]')).toBeVisible();
});

test.describe("phone palette", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("X-02: More opens a full-width palette with touch-sized results", async ({ page }, info) => {
    await blank(page);
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Command palette…" }).tap();
    const dialog = page.getByRole("dialog", { name: "Command palette" });
    await expect(dialog).toBeVisible();
    expect((await dialog.boundingBox())?.width).toBe(390);
    expect((await dialog.getByRole("combobox").boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await dialog.getByRole("combobox").fill("note");
    expect((await dialog.getByRole("option").first().boundingBox())?.height).toBeGreaterThanOrEqual(
      44,
    );
    await page.screenshot({ path: info.outputPath("phone-palette.png") });
  });
});

test("X-14: context menu selects its target, copies PNG, duplicates in one undo and opens at a keyboard anchor", async ({
  page,
  context,
}, info) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await blank(page);
  const id = await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", {
      type: "core.sticky",
      exact: true,
      pose: { x: 200, y: 200, w: 160, h: 160, r: 0 },
    });
    const id = b.selection()[0]!;
    b.execute("core.select.set", { ids: [] });
    return id;
  });
  const box = await projectNode(page, id);
  await page.mouse.click(box.centerX, box.centerY, { button: "right" });
  const menu = page.getByRole("menu", { name: "Canvas actions" });
  await page.screenshot({ path: info.outputPath("context-object.png") });
  await expect(menu).toBeVisible();
  expect(await page.evaluate(() => window.__blancoTest!.selection())).toEqual([id]);
  const labels = await menu
    .getByRole("menuitem")
    .evaluateAll((items) => items.map((item) => item.firstChild?.textContent));
  expect(labels).toEqual([
    "Copy",
    "Paste",
    "Duplicate",
    "Copy as PNG",
    "Export selection…",
    "Link…",
    "Bring to front",
    "Bring forward",
    "Send backward",
    "Send to back",
    "Lock",
    "Delete",
  ]);
  const rightEdges = await menu
    .locator("kbd")
    .evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().right)));
  expect(new Set(rightEdges).size).toBe(1);
  await menu.getByRole("menuitem", { name: "Copy as PNG" }).click();
  await expect
    .poll(() =>
      page.evaluate(async () => (await navigator.clipboard.read()).flatMap((i) => i.types)),
    )
    .toContain("image/png");
  const dimensions = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const bitmap = await createImageBitmap(await item!.getType("image/png"));
    const result = [bitmap.width, bitmap.height];
    bitmap.close();
    return result;
  });
  expect(dimensions).toEqual([192, 192]);
  const stage = page.locator("[data-blanco-stage]");
  await stage.focus();
  await stage.press("Shift+F10");
  await menu.getByRole("menuitem", { name: /Duplicate/ }).click();
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes.length))
    .toBe(2);
  await stage.focus();
  await stage.press("Control+z");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes.length))
    .toBe(1);
  await page.mouse.click(800, 550, { button: "right" });
  await expect(menu.getByRole("menuitem", { name: /Fit board/ })).toBeVisible();
  await page.screenshot({ path: info.outputPath("context-blank.png") });
  await page.keyboard.press("Escape");
  await expect(stage).toBeFocused();
});

test("X-05: directional selection and section entry share canvas keyboard focus", async ({
  page,
}) => {
  await blank(page);
  const ids = await page.evaluate(() => {
    const b = window.__blancoTest!;
    const add = (type: string, x: number, y: number) => {
      b.execute("core.node.create", {
        type,
        exact: true,
        pose: { x, y, w: type === "core.section" ? 300 : 100, h: 150, r: 0 },
      });
      return b.selection()[0]!;
    };
    const left = add("core.rect", 100, 200),
      frame = add("core.section", 500, 200),
      child = add("core.rect", 850, 500);
    b.execute("core.node.moveToFrame", { id: child, parent: frame });
    b.execute("core.select.set", { ids: [left] });
    if (b.snapshot().nodes.find((n) => n.id === child)?.parentId !== frame)
      throw Error("Fixture child was not placed in frame");
    return { frame, child };
  });
  const stage = page.locator("[data-blanco-stage]");
  await stage.focus();
  for (const [key, id] of [
    ["Control+ArrowRight", ids.frame],
    ["Meta+Shift+ArrowDown", ids.child],
    ["Control+Shift+ArrowUp", ids.frame],
  ] as const) {
    await page.keyboard.press(key);
    await expect
      .poll(() => page.evaluate(() => window.__blancoTest!.selection()), { message: key })
      .toEqual([id]);
    await expect(stage.locator("[data-blanco-keyboard-object]")).toBeFocused();
  }
});
test("X-06: all four layer shortcuts and selection size steps work from the canvas", async ({
  page,
}, info) => {
  await blank(page);
  const id = await page.evaluate(() => {
    const b = window.__blancoTest!;
    const ids = [200, 230, 260].map((x) => {
      b.execute("core.node.create", {
        type: "core.rect",
        exact: true,
        pose: { x, y: 250, w: 100, h: 100, r: 0 },
      });
      return b.selection()[0]!;
    });
    b.execute("core.select.set", { ids: [ids[0]!] });
    return ids[0]!;
  });
  const stage = page.locator("[data-blanco-stage]");
  await stage.focus();
  for (const [key, position] of [
    ["Control+BracketRight", 1],
    ["Meta+Shift+BracketRight", 2],
    ["Meta+BracketLeft", 1],
    ["Control+Shift+BracketLeft", 0],
  ] as const) {
    await page.keyboard.press(key);
    await expect
      .poll(
        () =>
          page.evaluate(
            (id) =>
              [...window.__blancoTest!.snapshot().nodes]
                .sort((a, b) => (a.order < b.order ? -1 : 1))
                .findIndex((n) => n.id === id),
            id,
          ),
        { message: key },
      )
      .toBe(position);
  }
  const width = () =>
    page.evaluate(
      (id) => window.__blancoTest!.snapshot().nodes.find((n) => n.id === id)?.pose.w,
      id,
    );
  await stage.press("Control+Shift+Period");
  await expect.poll(width).toBeCloseTo(110);
  await stage.press("Control+z");
  await expect.poll(width).toBe(100);
  await stage.press("Meta+Shift+Comma");
  await expect.poll(width).toBeCloseTo(90);
  await stage.press("?");
  await expect(page.getByText("Grow selection", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("shortcut-sheet.png") });
});

test("X-02: Board actions opens the palette while a sticky editor keeps Ctrl+K", async ({
  page,
}) => {
  await blank(page);
  const id = await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", { type: "core.sticky", pose: { x: 300, y: 200 }, exact: true });
    return b.selection()[0]!;
  });
  const box = await projectNode(page, id);
  await page.mouse.dblclick(box.centerX, box.centerY);
  const input = page.getByRole("textbox", { name: "Edit text" });
  await expect(input).toBeFocused();
  await input.press("Control+k");
  await expect(page.getByRole("combobox", { name: "Command palette" })).toHaveCount(0);
  await expect(input).toBeFocused();
  await input.press("Escape");
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Command palette…" }).click();
  const query = page.getByRole("combobox", { name: "Command palette" });
  await query.fill("note");
  await expect(page.getByRole("option").first()).toContainText("Sticky note");
  await query.press("Escape");
  await expect(page.getByRole("button", { name: "Board actions", exact: true })).toBeFocused();
});
test("X-14: bring to front changes the painted overlap and locked objects offer Unlock", async ({
  page,
}) => {
  await blank(page);
  const ids = await page.evaluate(() => {
    const b = window.__blancoTest!;
    return ["#cc3311", "#1155aa"].map((fill, i) => {
      b.execute("core.node.create", {
        type: "core.rect",
        props: { fill },
        pose: { x: 200 + 60 * i, y: 240, w: 160, h: 160, r: 0 },
        exact: true,
      });
      return b.selection()[0]!;
    });
  });
  const first = await projectNode(page, ids[0]!);
  const pixel = () =>
    page
      .locator("[data-blanco-stage] canvas")
      .first()
      .evaluate(
        (el: HTMLCanvasElement, p) => {
          const box = el.getBoundingClientRect();
          return Array.from(
            el
              .getContext("2d")!
              .getImageData(
                Math.floor(((p.x - box.x) * el.width) / box.width),
                Math.floor(((p.y - box.y) * el.height) / box.height),
                1,
                1,
              )
              .data.slice(0, 3),
          );
        },
        { x: first.x + first.width * 0.8, y: first.centerY },
      );
  await expect.poll(pixel).toEqual([17, 85, 170]);
  await page.mouse.click(first.x + first.width * 0.2, first.centerY, { button: "right" });
  const menu = page.getByRole("menu", { name: "Canvas actions" });
  await menu.getByRole("menuitem", { name: /Bring to front/ }).click();
  await expect.poll(pixel).toEqual([204, 51, 17]);
  await page.mouse.click(first.centerX, first.centerY, { button: "right" });
  await menu.getByRole("menuitem", { name: "Lock", exact: true }).click();
  await page.mouse.click(first.centerX, first.centerY, { button: "right" });
  await expect(menu.getByRole("menuitem", { name: "Unlock", exact: true })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /Delete/ })).toHaveCount(0);
});

test("X-02: the Fab example has one placement command and unique option keys", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: /Fab layout/i })
    .first()
    .click();
  const stage = page.locator("[data-blanco-stage]");
  await stage.focus();
  await stage.press("Control+k");
  await page.getByRole("combobox", { name: "Command palette" }).fill("fab");
  await expect(page.getByRole("option", { name: "Fab placement" })).toHaveCount(1);
  expect(errors.filter((e) => /same key|unique.*key/i.test(e))).toEqual([]);
});

test("X-02: frame titles appear only after opening Move to frame", async ({ page }) => {
  await blank(page);
  await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", {
      type: "core.section",
      texts: { title: "Private planning" },
      pose: { x: 500, y: 200, w: 300, h: 300, r: 0 },
    });
    b.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 200, y: 200, w: 80, h: 80, r: 0 },
    });
  });
  await page.locator("[data-blanco-stage]").press("Control+k");
  const input = page.getByRole("combobox");
  await input.fill("Private planning");
  await expect(page.getByRole("option")).toHaveCount(1);
  await input.fill("Move to frame");
  await page.getByRole("option", { name: "Move to frame…", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: /Private planning/ })).toBeVisible();
});

test("X-14: denying clipboard write reports the Copy as PNG problem", async ({ page, context }) => {
  await blank(page);
  await context.grantPermissions(["clipboard-read"]);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Browser.setPermission", {
    origin: new URL(page.url()).origin,
    permission: { name: "clipboard-write" },
    setting: "denied",
  });
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", { type: "core.rect" });
  });
  await page.locator("[data-blanco-stage]").press("Shift+F10");
  await page.getByRole("menuitem", { name: "Copy as PNG" }).click();
  await expect(page.locator(".blanco-feedback")).toHaveAttribute(
    "data-problem-code",
    "PERMISSION_DENIED",
  );
  await expect(
    page
      .locator(".blanco-notification")
      .filter({ hasText: "Could not copy the selection as PNG." })
      .first(),
  ).toBeVisible();
});

test("X-02: Ctrl+K leaves the open shortcuts modal in control", async ({ page }) => {
  await blank(page);
  await page.locator("[data-blanco-stage]").press("?");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("combobox", { name: "Command palette" })).toHaveCount(0);
  await expect(dialog).toHaveCount(1);
});

test("X-05: plain Tab orders ink by its document box", async ({ page }) => {
  await blank(page);
  const ids = await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", {
      type: "core.freehand",
      props: {
        points: [0, 0, 10, 10],
        width: 2,
      },
      exact: true,
      pose: { x: 100, y: 100, w: 160, h: 160, r: 0 },
    });
    const ink = b.selection()[0];
    b.execute("core.node.create", {
      type: "core.rect",
      exact: true,
      pose: { x: 300, y: 125, w: 50, h: 50, r: 0 },
    });
    const rect = b.selection()[0];
    b.execute("core.select.set", { ids: [] });
    return [rect, ink];
  });
  const stage = page.locator("[data-blanco-stage]");
  await stage.focus();
  expect(ids.every(Boolean)).toBe(true);
  for (const [i, id] of ids.entries()) {
    await page.keyboard.press(i === 0 ? "ArrowDown" : "Tab");
    await expect(stage.locator("[data-blanco-keyboard-object]")).toHaveAttribute(
      "data-blanco-keyboard-object",
      id!,
    );
  }
});

test("X-02: arrows choose a palette row and a synonym row is clickable", async ({ page }) => {
  await blank(page);
  const stage = page.locator("[data-blanco-stage]");
  await stage.press("Control+k");
  const box = page.getByRole("combobox");
  await box.fill("post it");
  const sticky = page.getByRole("option", { name: /Sticky note/ });
  await expect(page.getByRole("dialog").getByRole("status")).toHaveText("1 command");
  await expect(sticky).toHaveAttribute("aria-selected", "true");
  await box.press("ArrowDown");
  await expect(page.getByRole("option").last()).toHaveAttribute("aria-selected", "true");
  await box.press("ArrowUp");
  await expect(sticky).toHaveAttribute("aria-selected", "true");
  await box.press("Enter");
  await expect(
    page.getByRole("button", { name: "Sticky note", exact: true }).first(),
  ).toHaveAttribute("aria-pressed", "true");
  await stage.press("Escape");
  await stage.press("Control+k");
  await box.fill("post it");
  await sticky.click();
  await expect(
    page.getByRole("button", { name: "Sticky note", exact: true }).first(),
  ).toHaveAttribute("aria-pressed", "true");
});
test("X-14: Menu key opens the selection menu and a corner menu fits the viewport", async ({
  page,
}) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.rect",
      exact: true,
      pose: { x: 360, y: 300 },
    });
  });
  const stage = page.locator("[data-blanco-stage]");
  await stage.press("ContextMenu");
  const menu = page.getByRole("menu", { name: "Canvas actions" });
  await expect(menu.getByRole("menuitem", { name: /Duplicate/ })).toBeVisible();
  // Open the second menu before the dismissed menu's deferred focus restoration.
  const now = new Date("2026-01-01T12:00:00Z");
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
  await page.keyboard.press("Escape");
  const bounds = await stage.boundingBox();
  if (!bounds) throw Error("Missing canvas");
  await page.mouse.click(bounds.x + bounds.width - 4, bounds.y + bounds.height - 4, {
    button: "right",
  });
  await expect(menu.getByRole("menuitem", { name: /Fit board/ })).toBeVisible();
  // Flush the old menu's zero-delay cleanup and allow the new menu to paint.
  await page.clock.runFor(32);
  await expect
    .poll(async () => {
      const box = await menu.boundingBox();
      return (
        !!box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 1440 && box.y + box.height <= 900
      );
    })
    .toBe(true);
});
test("X-14 X-05 X-06: sticky editor keeps its menu and editing keys", async ({ page }) => {
  await blank(page);
  const id = await page.evaluate(() => {
    const b = window.__blancoTest!;
    for (const x of [620, 300])
      b.execute("core.node.create", { type: "core.sticky", exact: true, pose: { x, y: 200 } });
    return b.selection()[0]!;
  });
  const before = await page.evaluate(() => window.__blancoTest!.snapshot().nodes);
  const box = await projectNode(page, id);
  await page.mouse.dblclick(box.centerX, box.centerY);
  const field = page.getByRole("textbox", { name: "Edit text" });
  await field.click({ button: "right" });
  await expect(page.getByRole("menu", { name: "Canvas actions" })).toHaveCount(0);
  await field.press("Control+ArrowRight");
  await field.press("Meta+BracketRight");
  await expect(field).toBeFocused();
  expect(await page.evaluate(() => window.__blancoTest!.selection())).toEqual([id]);
  expect(await page.evaluate(() => window.__blancoTest!.snapshot().nodes)).toEqual(before);
});
test("X-05 X-06: reveal the offscreen neighbour, grow its text box and preserve its font", async ({
  page,
}) => {
  await blank(page);
  const ids = await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", {
      type: "core.rect",
      exact: true,
      pose: { x: 300, y: 250, w: 120, h: 80, r: 0 },
    });
    const left = b.selection()[0]!;
    b.execute("core.node.create", {
      type: "core.text",
      exact: true,
      texts: { body: "Font probe" },
      pose: { x: 2600, y: 250, w: 120, h: 80, r: 0 },
    });
    const right = b.selection()[0]!;
    b.execute("core.select.set", { ids: [left] });
    return [left, right] as const;
  });
  const stage = page.locator("[data-blanco-stage]");
  const right = ids[1];
  expect((await projectNode(page, right)).centerX).toBeGreaterThan(1440);
  await stage.press("Meta+ArrowRight");
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.selection())).toEqual([right]);
  await expect.poll(async () => (await projectNode(page, right)).centerX).toBeLessThan(1440);
  const paintedFont = () =>
    page.evaluate(() => {
      const { Konva } = window as Window & {
        Konva?: { stages: { find(selector: string): { text(): string; fontSize(): number }[] }[] };
      };
      return Konva?.stages
        .flatMap((stage) => stage.find("Text"))
        .find((label) => label.text() === "Font probe")
        ?.fontSize();
    });
  await expect.poll(paintedFont).toBeGreaterThan(0);
  const font = await paintedFont();
  await page.keyboard.press("Meta+Shift+Period");
  await expect
    .poll(() =>
      page.evaluate((id) => window.__blancoTest!.snapshot().nodes.find((n) => n.id === id), right),
    )
    .toMatchObject({ pose: { w: 132 }, texts: { body: "Font probe" } });
  await expect.poll(paintedFont).toBe(font);
});

test("X-05 X-06: Chromium cancels browser Back chords on the canvas", async ({ page }) => {
  await blank(page);
  const stage = page.locator("[data-blanco-stage]");
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", { type: "core.rect" });
    history.pushState(history.state, "", "#canvas-keys");
    document.addEventListener("keydown", (event) => {
      if (event.metaKey)
        document.body.dataset["cancelledKey"] = event.code + ":" + String(event.defaultPrevented);
    });
  });
  for (const code of ["ArrowLeft", "BracketLeft"]) {
    await stage.press("Meta+" + code);
    await expect(page.locator("body")).toHaveAttribute("data-cancelled-key", code + ":true");
    await expect(page).toHaveURL(/#canvas-keys$/);
  }
});
