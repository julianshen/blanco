import { breakpoint, size } from "@blanco/theme";
import { stationaryTouchEnd } from "./touch-drag";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import type {} from "../src/index";
import type { HttpBodies } from "@blanco/model";
import { launchSharedServer } from "./shared-server-process.test";
import { identity, request } from "./shared-server-wire.test";

const tools = (page: Page) => page.getByRole("toolbar", { name: "Phone tools" });
const more = (page: Page) => tools(page).getByRole("button", { name: "More", exact: true });
const sheet = (page: Page) => page.getByRole("dialog", { name: "More tools", exact: true });

async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

async function rect(control: Locator) {
  const box = await control.boundingBox();
  if (!box) throw new Error("Missing visible control");
  return box;
}

test.use({ hasTouch: true, isMobile: true });

for (const [width, height] of [
  [320, 700],
  [360, 760],
  [390, 844],
  [430, 900],
  [844, 390],
] as const) {
  test(`R-28 G-31 Q-02: phone workspace fits ${String(width)} × ${String(height)}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height });
    await blank(page);
    const header = page.locator("header.blanco-header");
    await expect(header.getByRole("button", { name: "Board outline" })).toBeVisible();
    await expect(header.getByRole("button", { name: "Export", exact: true })).toBeVisible();
    const dock = await rect(tools(page));
    const fit = await rect(page.getByRole("button", { name: "Fit", exact: true }));
    expect(fit.width).toBeGreaterThanOrEqual(44);
    expect(fit.height).toBeGreaterThanOrEqual(44);
    expect(fit.y + fit.height).toBeLessThanOrEqual(dock.y);
    expect(dock.y + dock.height).toBeLessThan(height);
    const buttons = tools(page).getByRole("button");
    await expect(buttons).toHaveText(["Select", "Sticky", "More", "Undo", "Redo"]);
    const entries = await Promise.all((await buttons.all()).map(rect));
    const headerButtons = await header.getByRole("button").all();
    const headerEntries = await Promise.all(headerButtons.map(rect));
    for (const row of [entries, headerEntries]) {
      for (const [index, box] of row.entries()) {
        expect(box.y).toBe(row[0]?.y);
        const next = row[index + 1];
        if (next) expect(box.x + box.width).toBeLessThanOrEqual(next.x);
      }
    }
    for (const control of [...headerButtons, ...(await buttons.all())]) {
      const box = await rect(control);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
    }
    if (width === 390 || width === 844) {
      await page.screenshot({ path: info.outputPath(`phone-${String(width)}-navigate.png`) });
    }
    if (width === 844) {
      await header.getByRole("button", { name: "Board outline" }).tap();
      await expect(page.getByRole("dialog", { name: "Board outline" })).toBeVisible();
      await page.getByRole("button", { name: "Close", exact: true }).tap();
      await more(page).tap();
      const menu = await rect(sheet(page));
      expect(menu.y).toBeGreaterThanOrEqual(0);
      expect(menu.y + menu.height).toBeLessThanOrEqual(dock.y);
    }
  });
}

test("R-28 G-31: Pen exits More tools and Done restores Select", async ({
  page,
  context,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blank(page);
  await more(page).tap();
  await expect(sheet(page)).toBeVisible();
  const grid = sheet(page).getByRole("group", { name: "Grid" });
  await expect(grid.getByRole("button", { name: "Dots" })).toHaveAttribute("aria-pressed", "true");
  await expect(grid.getByRole("button", { name: "Lines" })).toBeEnabled();
  await page.screenshot({ path: info.outputPath("phone-390-more.png") });
  await sheet(page).getByRole("button", { name: "Pen", exact: true }).tap();
  await expect(sheet(page)).toHaveCount(0);
  const pen = page.getByRole("toolbar", { name: "Pen tools" });
  await expect(pen.getByRole("button", { name: "Done" })).toBeVisible();
  const cdp = await context.newCDPSession(page);
  const camera = () => page.evaluate(() => window.__blancoTest!.camera());
  const before = await camera();
  const first = { id: 1, x: 95, y: 230 };
  const points = [first, { id: 2, x: 160, y: 260 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: points.map(({ id, x, y }) => ({ id, x: x + 12, y: y + 30 })),
  });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(camera).not.toEqual(before);
  const nodes = () => page.evaluate(() => window.__blancoTest!.snapshot().nodes);
  expect(await nodes()).toHaveLength(0);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [first] });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ id: 1, x: 145, y: 275 }],
  });
  expect(await nodes()).toHaveLength(0);
  await cdp.send("Input.dispatchTouchEvent", await stationaryTouchEnd());
  await expect.poll(nodes).toMatchObject([{ type: "core.freehand" }]);
  await pen.getByRole("button", { name: "Done" }).tap();
  await expect(tools(page).getByRole("button", { name: "Select" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

async function withSharedPhone(
  browser: Browser,
  role: "ian" | "viewer",
  check: (page: Page) => Promise<void>,
) {
  const service = await launchSharedServer();
  try {
    const { token } = await identity(service.server, "ian");
    const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
      token,
      key: "phone-layout-dock",
      body: { title: "Shared board" },
    });
    await service.stop();
    await service.provisionMembers(boardId);
    await service.start();
    const member = await browser.newPage({
      viewport: { width: breakpoint.phone.verifyAt[2], height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      await member.goto(
        `${service.origin}/?shared=1&room=${encodeURIComponent(boardId)}&identity=${role}`,
      );
      await check(member);
    } finally {
      await member.close();
    }
  } finally {
    await service.close();
  }
}

test("R-28 Q-02 N19: hiding Comment closes the gap between Sticky and More", async ({
  page,
  browser,
}) => {
  const target = size["target.min"];
  const widths = [...breakpoint.phone.verifyAt, ...breakpoint.tablet.verifyAt];
  const phoneHeight = 844;
  const dockOf = (p: Page, width: number) =>
    width <= breakpoint.phone.max ? tools(p) : p.locator(".blanco-dock");
  const assertDockFits = async (dock: Locator) => {
    const inner = await dock.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        left: r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft),
        right: r.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight),
      };
    });
    let lastRight = inner.left;
    for (const button of await dock.getByRole("button").all()) {
      const box = await rect(button);
      expect(box.width).toBeGreaterThanOrEqual(target);
      expect(box.height).toBeGreaterThanOrEqual(target);
      expect(box.x).toBeGreaterThanOrEqual(lastRight - 0.5);
      lastRight = box.x + box.width;
      expect(lastRight).toBeLessThanOrEqual(inner.right + 0.5);
      expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  };

  await page.setViewportSize({ width: widths[1]!, height: phoneHeight });
  await blank(page);
  await withSharedPhone(browser, "ian", async (member) => {
    await expect(member.getByRole("status", { name: "Save state" })).toHaveText("Synced");
    for (const width of widths) {
      await page.setViewportSize({ width, height: phoneHeight });
      await member.setViewportSize({ width, height: phoneHeight });
      const localDock = dockOf(page, width);
      const memberDock = dockOf(member, width);
      await expect(localDock).toBeVisible();
      await expect(memberDock).toBeVisible();
      await expect(memberDock.getByRole("button", { name: "Comment", exact: true })).toBeVisible();
      if (width <= breakpoint.phone.max) {
        const names = await memberDock
          .getByRole("button")
          .evaluateAll((els) =>
            els.map((el) => el.getAttribute("aria-label") ?? el.textContent.trim()),
          );
        for (const label of ["Undo", "Redo"]) {
          const historyLabel = memberDock
            .getByRole("button", { name: label, exact: true })
            .locator(".blanco-phone-dock-label");
          if (width < breakpoint.phone.compactBelow) await expect(historyLabel).toBeHidden();
          else {
            await expect(historyLabel).toBeVisible();
            await expect(historyLabel).toHaveCSS(
              "font-size",
              await memberDock
                .getByRole("button", { name: "More", exact: true })
                .evaluate((b) => getComputedStyle(b).fontSize),
            );
          }
        }
        expect(names).toEqual(["Select", "Sticky", "Comment", "More", "Undo", "Redo"]);
      }
      await assertDockFits(localDock);
      await assertDockFits(memberDock);
    }

    const verifyPhoneWidth = breakpoint.phone.verifyAt[2];
    await page.setViewportSize({ width: verifyPhoneWidth, height: phoneHeight });
    await member.setViewportSize({ width: verifyPhoneWidth, height: phoneHeight });
    const comment = tools(member).getByRole("button", { name: "Comment", exact: true });
    expect((await rect(comment)).height).toBeGreaterThanOrEqual(target);
    for (const name of ["Select", "Sticky", "More"]) {
      expect(
        (await rect(tools(page).getByRole("button", { name, exact: true }))).height,
      ).toBeGreaterThanOrEqual(target);
      expect(
        (await rect(tools(member).getByRole("button", { name, exact: true }))).height,
      ).toBeGreaterThanOrEqual(target);
    }
    const localSticky = await rect(
      tools(page).getByRole("button", { name: "Sticky", exact: true }),
    );
    const localMore = await rect(tools(page).getByRole("button", { name: "More", exact: true }));
    expect(localMore.x - (localSticky.x + localSticky.width)).toBeLessThan(localSticky.width / 2);
  });
});

test("N19: viewer history availability and reasons agree in the phone dock and More", async ({
  browser,
}, info) => {
  await withSharedPhone(browser, "viewer", async (member) => {
    const comment = tools(member).getByRole("button", { name: "Comment", exact: true });
    await expect(member.getByText("View only", { exact: true })).toBeVisible();
    await expect(comment).toHaveCount(0);
    const sticky = tools(member).getByRole("button", { name: "Sticky", exact: true });
    await expect(sticky).toBeDisabled();
    const viewerSticky = await rect(sticky);
    const viewerMore = await rect(tools(member).getByRole("button", { name: "More", exact: true }));
    expect(viewerMore.x - (viewerSticky.x + viewerSticky.width)).toBeLessThan(
      viewerSticky.width / 2,
    );
    // Viewer read-only Undo and Redo in dock match More sheet availability.
    const dockUndo = tools(member).getByRole("button", { name: "Undo", exact: true });
    const dockRedo = tools(member).getByRole("button", { name: "Redo", exact: true });
    await expect(dockUndo).toBeDisabled();
    await expect(dockRedo).toBeDisabled();
    const dockUndoTitle = await dockUndo.getAttribute("title");
    const dockRedoTitle = await dockRedo.getAttribute("title");
    expect(dockUndoTitle).toBe("Session is read-only");
    expect(dockRedoTitle).toBe(dockUndoTitle);
    await tools(member).getByRole("button", { name: "More", exact: true }).tap();
    const moreDialog = member.getByRole("dialog", { name: "More tools", exact: true });
    const history = moreDialog.getByRole("group", { name: "History" });
    await member.screenshot({ path: info.outputPath("disabled-tools.png") });
    for (const tool of await moreDialog.locator('.blanco-phone-tool[aria-disabled="true"]').all()) {
      await expect(tool).toHaveAccessibleName(
        await tool.locator(".blanco-phone-tool-label").innerText(),
      );
      const descriptionId = await tool.getAttribute("aria-describedby");
      if (!descriptionId) throw new Error("Disabled tool has no description reference");
      await expect(tool).toHaveAccessibleDescription(
        await moreDialog.locator(`[id="${descriptionId}"]`).innerText(),
      );
    }
    const sheetUndo = history.getByRole("button", { name: "Undo", exact: true });
    const sheetRedo = history.getByRole("button", { name: "Redo", exact: true });
    await expect(sheetUndo).toBeDisabled();
    await expect(sheetRedo).toBeDisabled();
    expect(await sheetUndo.getAttribute("title")).toBe(dockUndoTitle);
    expect(await sheetRedo.getAttribute("title")).toBe(dockRedoTitle);
  });
});

test("R-28 G-32 Q-05 product p8 hard rule 7: Sticky placement keeps active IME and selects on Done", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blank(page);
  await tools(page).getByRole("button", { name: "Sticky", exact: true }).tap();
  await expect(page.getByText("Tap to place a sticky")).toBeVisible();
  expect(await page.evaluate(() => window.__blancoTest?.snapshot().nodes.length)).toBe(0);
  await page.touchscreen.tap(180, 150);
  const editor = page.getByRole("dialog");
  const field = editor.getByRole("textbox", { name: "body", exact: true });
  await expect(field).toBeFocused();
  await expect(editor.getByText("Editing sticky")).toBeVisible();
  const done = editor.getByRole("button", { name: "Done" });
  const writes = () => page.evaluate(() => window.__blancoTest!.writes());
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const before = await writes();
  await field.evaluate((element) => {
    element.dataset["imeInput"] = "original";
    element.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    for (const key of ["Enter", "Escape"]) {
      element.dispatchEvent(
        new KeyboardEvent("keydown", { key, isComposing: true, bubbles: true }),
      );
    }
    const viewport = window.visualViewport;
    if (!viewport) throw new Error("Missing visual viewport");
    Object.defineProperty(viewport, "height", { configurable: true, value: 462 });
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect(field).toHaveAttribute("data-ime-input", "original");
  await expect(field).toBeFocused();
  expect(await writes()).toBe(before);
  await field.evaluate((element) => {
    element.dispatchEvent(new CompositionEvent("compositionend", { data: "下午", bubbles: true }));
  });
  await field.fill("下午的想法");
  expect((await rect(done)).y + (await rect(done)).height).toBeLessThanOrEqual(463);
  await page.evaluate(() => {
    const keyboard = document.createElement("div");
    keyboard.style.cssText =
      "position:fixed;inset:462px 0 0;display:grid;place-items:center;background:#eeeef3;color:#292735;z-index:20;pointer-events:none";
    keyboard.textContent = "Keyboard area (simulated)";
    keyboard.setAttribute("aria-hidden", "true");
    document.body.append(keyboard);
  });
  await page.screenshot({ path: info.outputPath("phone-390-editing.png") });
  await done.tap();
  await expect(editor).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]?.texts["body"]))
    .toBe("下午的想法");
  const object = await page.evaluate(() => ({
    note: window.__blancoTest?.snapshot().nodes[0],
    selection: window.__blancoTest?.selection(),
  }));
  expect(object.note?.pose).toMatchObject({ x: 100, y: 70 });
  expect(object.selection).toEqual([object.note?.id]);
});

test("R-28 G-32 Q-02: Move to frame reparents the selected note without dragging", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blank(page);
  await page.evaluate(() => {
    const hook = window.__blancoTest;
    hook?.execute("core.node.create", {
      type: "core.section",
      pose: { x: 250, y: 245, w: 220, h: 300 },
      texts: { title: "Ideas" },
    });
    hook?.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 90, y: 140, w: 80, h: 60 },
      texts: { body: "Loose note" },
    });
  });
  await page.touchscreen.tap(125, 170);
  const actions = page.getByRole("toolbar", { name: "Object actions" });
  await actions.getByRole("button", { name: "Move to frame" }).tap();
  const frames = page.getByRole("dialog", { name: "Move to frame" });
  await frames.getByRole("button", { name: "Ideas" }).tap();
  await expect(frames).toHaveCount(0);
  const readParent = () =>
    page.evaluate(() => {
      const nodes = window.__blancoTest?.snapshot().nodes ?? [];
      return {
        chosen: nodes.find(({ type }) => type === "core.sticky")?.parentId,
        frame: nodes.find(({ type }) => type === "core.section")?.id,
      };
    });
  await expect
    .poll(async () => {
      const { chosen, frame } = await readParent();
      return !!frame && chosen === frame;
    })
    .toBe(true);
});
