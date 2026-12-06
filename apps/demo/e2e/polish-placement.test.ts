import { expect, test, type Page, type Locator } from "@playwright/test";
import { writeNativeFile } from "@blanco/export";
import type { SceneNode } from "@blanco/model";
import { canvas } from "./frames-panels-fixture.config";

test.use({ viewport: { width: 1440, height: 900 } });

function note(id: string, x: number, y: number, order: string): SceneNode {
  return {
    id,
    type: "core.sticky",
    v: 1,
    parentId: null,
    order,
    pose: { x, y, w: 160, h: 160, r: 0 },
    props: { color: "yellow" },
    texts: { body: id },
    assetIds: [],
  };
}

async function openScene(page: Page) {
  const file = writeNativeFile(
    {
      id: "placement",
      title: "Placement",
      format: "blanco",
      version: 1,
      assets: [],
      nodes: [note("Selected", 560, 390, "a"), note("Neighbour", 560, 218, "b")],
      edges: [
        {
          id: "Edge",
          type: "core.connector",
          v: 1,
          order: "c",
          a: { kind: "point", x: 280, y: 680 },
          b: { kind: "point", x: 1080, y: 680 },
          props: {},
          texts: {},
        },
      ],
    },
    new Map(),
  );
  if (!file.ok) throw Error(file.problem.message);
  await page.goto("/");
  await page.getByLabel("Import file").setInputFiles({
    name: "placement.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(file.value),
  });
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

async function box(item: Locator) {
  const b = await item.boundingBox();
  if (!b) throw Error("Missing surface");
  return b;
}
async function point(page: Page, x: number, y: number) {
  const b = await box(canvas(page));
  const camera = await page.evaluate(() => window.__blancoTest!.camera());
  return { x: b.x + x * camera.zoom + camera.offsetX, y: b.y + y * camera.zoom + camera.offsetY };
}
async function clickAt(page: Page, x: number, y: number) {
  const p = await point(page, x, y);
  await page.mouse.click(p.x, p.y);
}
const bar = (page: Page) => page.getByRole("toolbar", { name: "Selection style" });
const actions = (page: Page) =>
  bar(page).getByRole("button", { name: "Selection actions", exact: true });

test("R-29: the bar flips clear of its neighbour and actions clear the selected sticky", async ({
  page,
}, info) => {
  await openScene(page);
  await clickAt(page, 640, 470);
  await expect(bar(page)).toBeVisible();
  await page.screenshot({ path: info.outputPath("neighbour.png") });
  const bottom = await point(page, 720, 550);
  await expect.poll(async () => (await box(bar(page))).y).toBeGreaterThanOrEqual(bottom.y + 7);
  await expect(actions(page)).toBeVisible();
  await actions(page).click();
  const menu = page.getByRole("menu", { name: "Selection actions" });
  const m = await box(menu);
  const tl = await point(page, 560, 390);
  expect(
    m.x + m.width <= tl.x - 7 ||
      m.y + m.height <= tl.y - 7 ||
      m.x >= bottom.x + 7 ||
      m.y >= bottom.y + 7,
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(actions(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(canvas(page)).toBeFocused();

  // On the upper sticky the bar fits above. Opening downwards would cover the object.
  await clickAt(page, 640, 298);
  await actions(page).click();
  const upper = await box(menu);
  const topLeft = await point(page, 560, 218);
  const lowerRight = await point(page, 720, 378);
  expect(
    upper.x + upper.width <= topLeft.x - 7 ||
      upper.y + upper.height <= topLeft.y - 7 ||
      upper.x >= lowerRight.x + 7 ||
      upper.y >= lowerRight.y + 7,
  ).toBe(true);
  await page.screenshot({ path: info.outputPath("selection-actions.png") });
});

test("R-29: a connector toolbar anchors at the arrowhead", async ({ page }, info) => {
  await openScene(page);
  await clickAt(page, 800, 680);
  await expect(bar(page)).toBeVisible();
  await page.screenshot({ path: info.outputPath("connector.png") });
  const b = await box(bar(page));
  const head = await point(page, 1080, 680);
  expect(Math.abs(b.x + b.width / 2 - head.x)).toBeLessThan(2);
});

test("R-29: Fit stays inset; crowding promotes its scrollable menu to a single dialog", async ({
  page,
}, info) => {
  await openScene(page);
  const fit = page
    .getByRole("toolbar", { name: "Zoom" })
    .getByRole("button", { name: "Fit", exact: true });
  await fit.click();
  const menu = page.getByRole("menu", { name: "Fit", exact: true });
  await expect(menu).toBeVisible();
  await page.screenshot({ path: info.outputPath("fit-menu.png") });
  const m = await box(menu);
  expect(m.x + m.width).toBeLessThanOrEqual(1429);
  await page.keyboard.press("Escape");
  await expect(fit).toBeFocused();
  await page.evaluate(() => {
    const host = document.createElement("aside");
    host.setAttribute("data-blanco-occupied", "");
    Object.assign(host.style, { position: "absolute", inset: "0", pointerEvents: "none" });
    document.querySelector("[data-blanco-board]")!.append(host);
  });
  await fit.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Fit", exact: true });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("Fit board", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(fit).toBeFocused();
  await expect(sheet).toHaveCount(0);
});

test("R-29: new selection commands edit pose, stacking and text", async ({ page }) => {
  await openScene(page);
  await clickAt(page, 640, 470);
  const order = () =>
    page.evaluate(() =>
      window
        .__blancoTest!.snapshot()
        .nodes.slice()
        .sort((a, b) => a.order.localeCompare(b.order))
        .map((n) => n.id),
    );
  await actions(page).click();
  await page.getByRole("menuitem", { name: "Bring forward" }).click();
  await expect.poll(order).toEqual(["Neighbour", "Selected"]);
  await actions(page).click();
  await page.getByRole("menuitem", { name: "Send backward" }).click();
  await expect.poll(order).toEqual(["Selected", "Neighbour"]);
  await actions(page).click();
  await page.getByRole("menuitem", { name: "Position and size…" }).click();
  const dialog = page.getByRole("dialog", { name: "Position and size" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("X", { exact: true }).fill("580");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__blancoTest!.snapshot().nodes.find((n) => n.id === "Selected")?.pose.x,
      ),
    )
    .toBe(580);
  await bar(page).getByRole("button", { name: "Edit selected text" }).click();
  await expect(page.getByLabel("Edit text", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await actions(page).click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  await expect(canvas(page)).toBeFocused();
});

test("R-29: inverse toast clears the dock and moves above its popup", async ({ page }, info) => {
  await openScene(page);
  await clickAt(page, 640, 470);
  await bar(page)
    .getByRole("button", { name: /^(More|Selection actions)$/ })
    .click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  const toast = page.locator(".blanco-notification");
  await expect(toast).toBeVisible();
  const dock = page.locator(".blanco-dock");
  const t = await box(toast),
    d = await box(dock);
  await page.screenshot({ path: info.outputPath("toast.png") });
  expect(Math.round(d.y - t.y - t.height)).toBe(12);
  await expect(toast).toHaveCSS("background-color", "rgb(41, 39, 53)");
  await dock.getByRole("button", { name: "More", exact: true }).click();
  await expect.poll(async () => (await box(toast)).y).toBeLessThan(100);
});

test("R-29: phone selection actions and dock menu remain reachable", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openScene(page);
  await page
    .getByRole("toolbar", { name: "Phone tools" })
    .getByRole("button", { name: "More", exact: true })
    .click();
  await page.screenshot({ path: info.outputPath("phone-placement.png") });
  await expect(page.getByRole("button", { name: "Fit board", exact: true })).toBeVisible();
});

test("R-29: opening an inspector pans the selection just enough and preserves zoom", async ({
  page,
}, info) => {
  await openScene(page);
  // The note crosses the inspector’s left edge near its vertical centre, so a horizontal pan is shortest.
  const before = { zoom: 1, offsetX: 455, offsetY: -210 };
  await page.evaluate((camera) => {
    window.__blancoTest!.execute("core.view.set", { camera, selection: [] });
  }, before);
  await clickAt(page, 640, 470);
  await bar(page).getByRole("button", { name: "Details", exact: true }).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector).toBeVisible();
  const i = await box(inspector);
  await page.screenshot({ path: info.outputPath("inspector-reveal.png") });
  await expect
    .poll(async () => Math.round((await point(page, 720, 550)).x))
    .toBe(Math.round(i.x - 8));
  const after = await page.evaluate(() => window.__blancoTest!.camera());
  expect(after.zoom).toBe(before.zoom);
  expect(after.offsetY).toBe(before.offsetY);
});

test("R-29: crowding switches the selection toolbar to a dismissible sheet", async ({ page }) => {
  await openScene(page);
  await clickAt(page, 640, 470);
  await expect(bar(page)).toBeVisible();
  await page.evaluate(() => {
    const wall = document.createElement("div");
    wall.setAttribute("data-blanco-occupied", "");
    Object.assign(wall.style, { position: "absolute", inset: 0, pointerEvents: "none" });
    document.querySelector("[data-blanco-board]")!.append(wall);
  });
  const sheet = page.getByRole("dialog", { name: "Selection style" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Selection actions" }).focus();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("Alt+Enter");
  await expect(sheet.getByRole("button", { name: "Fill" })).toBeFocused();
});

test("R-29: opening Outline keeps a selected note below the panel at its existing camera", async ({
  page,
}) => {
  await openScene(page);
  const camera = { zoom: 1, offsetX: -520, offsetY: 260 };
  await page.evaluate((value) => {
    window.__blancoTest!.execute("core.view.set", { camera: value, selection: [] });
  }, camera);
  await clickAt(page, 640, 470);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.selection()))
    .toEqual(["Selected"]);
  await page.getByRole("button", { name: "Board outline", exact: true }).click();
  const outline = page.getByRole("dialog", { name: "Board outline" });
  await expect(outline).toBeVisible();
  const o = await box(outline);
  const top = await point(page, 560, 390);
  expect(top.y).toBeGreaterThan(o.y + o.height);
  expect(await page.evaluate(() => window.__blancoTest!.camera())).toEqual(camera);
});

test("R-29: a phone toast moves above the creation sheet on More", async ({ page }, info) => {
  await openScene(page);
  await clickAt(page, 640, 470);
  await bar(page)
    .getByRole("button", { name: /^(More|Selection actions)$/ })
    .click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  const toast = page.locator(".blanco-notification");
  await expect(toast).toBeVisible();
  await canvas(page).click({ position: { x: 50, y: 200 } });
  await page.setViewportSize({ width: 390, height: 844 });
  const tools = page.getByRole("toolbar", { name: "Phone tools" });
  await expect(tools).toBeVisible();
  await page.screenshot({ path: info.outputPath("phone-toast.png") });
  await tools.getByRole("button", { name: "More", exact: true }).click();
  await expect(page.getByRole("button", { name: "Fit board", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("phone-toast-above-sheet.png") });
  await expect(toast).toHaveCSS("background-color", "rgb(41, 39, 53)");
  const notice = await box(toast),
    panel = await box(page.getByRole("dialog", { name: "More tools" }));
  expect(notice.y + notice.height + 7).toBeLessThanOrEqual(panel.y);
});

test("R-29: desktop host panels yield to Search and closing Search restores the card inspector", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Kanban task board/ }).click();
  await page.getByRole("button", { name: "TR-46 Walking time", exact: true }).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector).toBeVisible();
  await page.getByRole("button", { name: "Board actions" }).click();
  await page.getByRole("menuitem", { name: "Import .blanco" }).click();
  const files = page.getByRole("button", { name: "Close board files" });
  await expect(files).toBeVisible();
  await expect(inspector).toBeHidden();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(files).toBeHidden();
  await expect(page.getByRole("button", { name: "Close search" })).toBeVisible();
  await expect(inspector).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(inspector).toBeVisible();
});
