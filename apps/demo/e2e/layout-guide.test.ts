import { color, size } from "@blanco/theme";
import type { HttpBodies } from "@blanco/model";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { launchSharedServer } from "./shared-server-process.test";
import { identity, request } from "./shared-server-wire.test";

const dock = (page: Page) => page.getByRole("toolbar", { name: "Board tools" });
const boardActions = (page: Page) =>
  page.getByRole("button", { name: "Board actions", exact: true });

async function openLocal(page: Page, width: number) {
  await page.setViewportSize({ width, height: 760 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

async function bounds(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Expected visible workspace control");
  return box;
}

function intersects(a: Awaited<ReturnType<typeof bounds>>, b: typeof a): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function checkWorkspace(
  page: Page,
  width: number,
  selected: { x: number; y: number; width: number; height: number },
) {
  const header = page.locator("header.blanco-header");
  const top = await bounds(header);
  expect(top.width).toBeLessThan(width);
  await expect(header).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const identity = await bounds(page.getByRole("group", { name: "Board identity" }));
  const people = await bounds(page.getByRole("group", { name: "Collaboration" }));
  const creation = await bounds(dock(page));
  const history = await bounds(page.getByRole("toolbar", { name: "History" }));
  const zoom = await bounds(page.getByRole("toolbar", { name: "Zoom" }));
  expect(identity.x).toBeGreaterThan(0);
  expect(identity.y).toBeGreaterThan(0);
  expect(identity.x + identity.width).toBeLessThan(people.x);
  expect(people.x + people.width).toBeLessThan(width);
  expect(people.y).toBe(identity.y);
  expect(creation.x + creation.width / 2).toBeCloseTo(width / 2, 0);
  expect(history.x).toBeLessThan(creation.x);
  expect(zoom.x).toBeGreaterThan(creation.x + creation.width);
  const inspector = await bounds(page.getByRole("complementary", { name: "Inspector" }));
  const boxes = [identity, people, creation, history, zoom, inspector, selected];
  for (const [index, item] of boxes.entries()) {
    for (const other of boxes.slice(index + 1)) expect(intersects(item, other)).toBe(false);
  }
}

for (const width of [1100, 1440]) {
  test(`R-28 G-01 G-04: local workspace at ${String(width)} px fits around the selection`, async ({
    page,
  }, info) => {
    await openLocal(page, width);
    await dock(page).getByRole("button", { name: "Sticky note" }).click();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    // G-17: the dock insert lands at the view centre; select it where it was created.
    const created = await page.evaluate(() => {
      const hook = window.__blancoTest!;
      const node = hook.snapshot().nodes.at(-1)!;
      const camera = hook.camera();
      return {
        x: node.pose.x * camera.zoom + camera.offsetX,
        y: node.pose.y * camera.zoom + camera.offsetY,
        w: node.pose.w * camera.zoom,
        h: node.pose.h * camera.zoom,
      };
    });
    await page.mouse.click(created.x + created.w / 2, created.y + created.h / 2);
    await page
      .getByRole("toolbar", { name: "Selection style" })
      .getByRole("button", { name: "Details" })
      .click();
    await expect(page.getByRole("complementary", { name: "Inspector" })).toBeVisible();
    await checkWorkspace(page, width, {
      x: created.x - 20,
      y: created.y - 20,
      width: created.w + 40,
      height: created.h + 40,
    });
    if (width === 1100) {
      await page.mouse.click(460, 440);
      await boardActions(page).click();
    }
    await page.screenshot({ path: info.outputPath(`layout-local-${String(width)}.png`) });
  });
}

test("R-28 G-04 G-10 Q-02 Q-04: desktop dock has ordered tools, hints and distinct states", async ({
  page,
}) => {
  await openLocal(page, 1100);
  const buttons = dock(page).getByRole("button");
  await expect(buttons).toHaveCount(9);
  expect(
    await buttons.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label"))),
  ).toEqual([
    "Select",
    "Sticky note",
    "Text",
    "Shapes",
    "Pen",
    "Highlighter",
    "Eraser",
    "Connector",
    "More",
  ]);
  const [select, sticky] = await buttons.all();
  if (!select || !sticky) throw new Error("Select and Sticky are required");
  await sticky.hover();
  await expect(
    page.locator(".blanco-ui-tooltip").filter({ hasText: "Sticky note (N)" }),
  ).toBeVisible();
  const hover = await sticky.evaluate((item) => getComputedStyle(item).backgroundColor);
  expect(hover).not.toBe("rgba(0, 0, 0, 0)");
  await page.mouse.down();
  await expect(sticky).toHaveCSS("box-shadow", /inset/u);
  await page.mouse.move(460, 440);
  await page.mouse.up();
  await expect(sticky).toHaveCSS("box-shadow", "none");
  await page.keyboard.press("Tab");
  await select.focus();
  await expect(page.locator(".blanco-ui-tooltip").filter({ hasText: "Select (V)" })).toBeVisible();
  await expect(select).toBeFocused();
  await expect(select).toHaveAttribute("aria-pressed", "true");
  await expect(select).not.toHaveCSS("outline-style", "none");
  expect(await select.evaluate((item) => getComputedStyle(item).backgroundColor)).toBe(
    await page.evaluate((token) => {
      const element = document.createElement("span");
      element.style.backgroundColor = token;
      return element.style.backgroundColor;
    }, color["surface.primarySubtle"]),
  );
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await undo.hover();
  await expect(undo).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("tooltip")).toContainText(/nothing to undo/i);
  await dock(page).getByRole("button", { name: "More", exact: true }).click();
  const more = page.getByRole("menu", { name: "More tools" });
  await expect(more.getByRole("menuitem", { name: "Hand (H)", exact: true })).toBeVisible();
  await expect(more.getByRole("menuitem", { name: "Section", exact: true })).toBeVisible();
  await expect(more.getByRole("menuitem", { name: "Insert image", exact: true })).toBeVisible();
});

test("R-28 G-03 Q-04: zoom fits the board or selection and returns focus", async ({ page }) => {
  await openLocal(page, 1100);
  const zoom = page.getByRole("toolbar", { name: "Zoom" });
  const fit = zoom.getByRole("button", { name: "Fit", exact: true });
  const selection = page.getByRole("menuitem", { name: "Fit selection", exact: true });
  const camera = () => page.evaluate(() => window.__blancoTest!.camera());
  await fit.click();
  await expect(selection).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expect(fit).toBeFocused();
  await dock(page).getByRole("button", { name: "Sticky note" }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await dock(page).getByRole("button", { name: "Sticky note" }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  const original = await camera();
  await zoom.getByRole("button", { name: "Zoom in" }).click();
  expect((await camera()).zoom).toBeGreaterThan(original.zoom);
  await expect(zoom.getByLabel("Zoom level")).toHaveText("125%");
  await fit.click();
  await page.getByRole("menuitem", { name: "Fit board" }).click();
  await expect(page.getByRole("region", { name: "Whiteboard", exact: true })).toBeFocused();
  const whole = await camera();
  expect(whole).not.toEqual(original);
  await page.evaluate(() => {
    const test = window.__blancoTest!;
    const id = test.snapshot().nodes[0]?.id;
    if (!id) throw new Error("Missing sticky");
    test.execute("core.select.set", { ids: [id] });
  });
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details" })
    .click();
  await fit.click();
  await expect(selection).toBeEnabled();
  await selection.click();
  await expect(page.getByRole("region", { name: "Whiteboard", exact: true })).toBeFocused();
  expect(await camera()).not.toEqual(whole);
  const note = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]?.pose);
  if (!note) throw new Error("Missing fitted sticky");
  const fitted = await camera();
  const right = fitted.offsetX + (note.x + note.w) * fitted.zoom;
  expect(right).toBeLessThan(
    (await bounds(page.getByRole("complementary", { name: "Inspector" }))).x,
  );
});

test("R-28 G-04, hard rule 6: Pen commits one stroke on release and cancels an unfinished stroke", async ({
  page,
}) => {
  await openLocal(page, 1100);
  const pen = dock(page).getByRole("button", { name: "Pen", exact: true });
  await pen.click();
  await expect(pen).toHaveAttribute("aria-pressed", "true");
  const writes = () => page.evaluate(() => window.__blancoTest!.writes());
  const before = await writes();
  await page.mouse.move(380, 234);
  await page.mouse.down();
  await page.mouse.move(480, 275, { steps: 8 });
  expect(await writes()).toBe(before);
  await page.mouse.up();
  await expect.poll(writes).toBe(before + 1);
  const shape = await page.evaluate(() => window.__blancoTest!.snapshot().nodes.at(-1));
  expect(shape?.type).toBe("core.freehand");
  expect(shape?.props["points"]).toEqual(expect.arrayContaining([0, 100, 41]));
  await expect(pen).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(400, 354);
  await page.mouse.down();
  await page.mouse.move(483, 397, { steps: 3 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(dock(page).getByRole("button", { name: "Select" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await writes()).toBe(before + 1);
});

test("R-28 G-01: entering tablet width reduces open panels to the latest one", async ({ page }) => {
  await openLocal(page, 1100);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Search board" });
  await expect(search).toBeVisible();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const files = page.getByRole("group", { name: "Export format" });
  await expect(files).toBeVisible();
  await expect(search).toBeHidden();
  await page.setViewportSize({ width: 800, height: 760 });
  await expect(search).toHaveCount(0);
  await expect(files).toBeVisible();
});

test("R-28 G-01 G-04 Q-02: tablet People roster and one panel at a time", async ({
  browser,
}, info) => {
  test.setTimeout(60_000);
  const service = await launchSharedServer();
  try {
    const { token } = await identity(service.server, "ian");
    const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
      token,
      key: "r28-layout-board",
      body: { title: "Shared workspace" },
    });
    const invite = await request<HttpBodies["createInviteResponse"]>(
      service.server,
      `/boards/${boardId}/invites`,
      {
        token,
        key: "r28-layout-member",
        body: { role: "editor", expiresAt: Date.now() + 60_000 },
      },
    );
    const guest = await identity(service.server, "yuki");
    await request<HttpBodies["redeemInviteResponse"]>(service.server, "/invites/redeem", {
      token: guest.token,
      key: "r28-layout-redeem",
      body: { secret: invite.secret },
    });
    const url = `${service.origin}/?shared=1&room=${encodeURIComponent(boardId)}`;
    const owner = await browser.newPage({ viewport: { width: 800, height: 760 } });
    const peer = await browser.newPage();
    await Promise.all([owner.goto(`${url}&identity=ian`), peer.goto(`${url}&identity=yuki`)]);
    await expect(owner.getByRole("status", { name: "Save state" })).toHaveText("Synced");
    await expect(peer.getByRole("status", { name: "Save state" })).toHaveText("Synced");
    const people = owner.getByRole("button", { name: "People", exact: true });
    expect((await bounds(people)).height).toBe(size["target.min"]);
    await people.click();
    const roster = owner.getByRole("menu", { name: "People" });
    await expect(roster.getByText(/Yuki/)).toBeVisible();
    await owner.screenshot({ path: info.outputPath("layout-tablet-800.png") });
    const outline = owner.getByRole("button", { name: "Board outline" });
    await outline.click();
    const sections = owner.getByRole("dialog", { name: "Board outline" });
    await expect(sections).toBeVisible();
    await expect(roster).toHaveCount(0);
    await owner.getByRole("button", { name: "Search", exact: true }).click();
    const search = owner.getByRole("dialog", { name: "Search board" });
    await expect(search).toBeVisible();
    await expect(sections).toHaveCount(0);
    await expect(search.getByRole("combobox")).toBeFocused();
    await owner.getByRole("button", { name: "Close search" }).click();
    await boardActions(owner).click();
    await owner.getByRole("menuitem", { name: "Versions" }).click();
    const versions = owner.getByRole("dialog", { name: "Versions" });
    await expect(versions).toBeVisible();
    await outline.click();
    await expect(sections).toBeVisible();
    await expect(versions).toHaveCount(0);
    await sections.getByRole("button", { name: "Close", exact: true }).click();
    const comment = dock(owner).getByRole("button", { name: "Comment", exact: true });
    expect(
      await dock(owner)
        .getByRole("button")
        .evaluateAll((items) => items.map((item) => item.getAttribute("aria-label"))),
    ).toEqual([
      "Select",
      "Sticky note",
      "Text",
      "Shapes",
      "Pen",
      "Highlighter",
      "Eraser",
      "Connector",
      "Comment",
      "More",
    ]);
    await comment.hover();
    await expect(
      owner.locator(".blanco-ui-tooltip").filter({ hasText: "Comment (M)" }),
    ).toBeVisible();
    await comment.focus();
    await owner.keyboard.press("m");
    await expect(comment).toHaveAttribute("aria-pressed", "true");
    await owner.getByRole("button", { name: "Cancel", exact: true }).click();
    for (const width of [1100, 1440]) {
      await owner.setViewportSize({ width, height: 760 });
      if (width === 1100) {
        await dock(owner).getByRole("button", { name: "Sticky note" }).click();
        await owner.keyboard.press("Enter");
        await owner.keyboard.press("Escape");
        await expect(owner.getByRole("status", { name: "Save state" })).toHaveText("Synced");
      }
      // The sticky was inserted at the 1100 px view centre (G-17); select it there.
      await owner.mouse.click(550, 380);
      await owner
        .getByRole("toolbar", { name: "Selection style" })
        .getByRole("button", { name: "Details" })
        .click();
      await checkWorkspace(owner, width, { x: 450, y: 280, width: 200, height: 200 });
      if (width === 1100) {
        await owner.mouse.click(460, 440);
        await boardActions(owner).click();
        await expect(owner.getByRole("menu", { name: "Board actions" })).toBeVisible();
      }
      await owner.screenshot({ path: info.outputPath(`layout-shared-${String(width)}.png`) });
      if (width === 1100) await owner.keyboard.press("Escape");
    }
  } finally {
    await service.close();
  }
});
