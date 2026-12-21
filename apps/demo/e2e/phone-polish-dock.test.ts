import { expect, test, type Locator, type Page } from "@playwright/test";
import { color, size, type } from "@blanco/theme";
import type {} from "../src/index";
import { phoneViewport } from "./demo-example.config";

test.use(phoneViewport);
const dock = (page: Page) => page.getByRole("toolbar", { name: "Phone tools" });
const more = (page: Page) => dock(page).getByRole("button", { name: "More", exact: true });
const actions = (page: Page) => page.getByRole("toolbar", { name: "Object actions" });
const gap = size.space["2"];
function rgb(hex: string) {
  return (
    "rgb(" +
    [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)).join(", ") +
    ")"
  );
}
async function bounds(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Missing control " + locator.toString());
  return box;
}
async function open(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await expect(dock(page)).toBeVisible();
}
async function createSticky(page: Page) {
  await dock(page).getByRole("button", { name: "Sticky", exact: true }).tap();
  await page.touchscreen.tap(170, 210);
  await page.getByRole("textbox", { name: "body", exact: true }).fill("Review");
  await page.getByRole("button", { name: "Done", exact: true }).tap();
}
async function selectSticky(page: Page) {
  const position = await page.evaluate(() => {
    const board = window.__blancoTest!;
    const node = board.snapshot().nodes[0]!;
    const camera = board.camera();
    const bounds = document.querySelector("[data-blanco-stage]")!.getBoundingClientRect();
    return {
      x: bounds.x + (node.pose.x + node.pose.w / 2) * camera.zoom + camera.offsetX,
      y: bounds.y + (node.pose.y + node.pose.h / 2) * camera.zoom + camera.offsetY,
    };
  });
  await page.touchscreen.tap(position.x, position.y);
  await expect(actions(page)).toBeVisible();
}

for (const width of [320, 390, 430]) {
  test(`R-29 §5 phone dock, selected underline and Fit at ${String(width)} px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    await dock(page).getByRole("button", { name: "Sticky", exact: true }).tap();
    if (width === 390) await page.screenshot({ path: info.outputPath("phone-dock.png") });
    const bar = await bounds(dock(page));
    expect([bar.x, width - bar.x - bar.width, 844 - bar.y - bar.height, bar.height]).toEqual([
      gap,
      gap,
      gap,
      size["dock.heightPhone"],
    ]);
    const controls = dock(page).getByRole("button");
    await expect(controls).toHaveText(["Select", "Sticky", "More", "Undo", "Redo"]);
    for (const cell of await controls.all()) {
      const box = await bounds(cell);
      expect(box.width).toBeGreaterThanOrEqual(size["target.min"]);
      expect(box.height).toBeGreaterThanOrEqual(size["dock.heightTouch"]);
      await expect(cell).toHaveCSS("border-top-width", "0px");
    }
    const sticky = dock(page).getByRole("button", { name: "Sticky", exact: true });
    await expect(sticky).toHaveCSS("background-color", rgb(color["surface.primarySubtle"]));
    await expect(sticky.locator("svg")).toHaveCSS("color", rgb(color["action.primary"]));
    await expect(sticky).toHaveCSS("height", "2px", { pseudo: "after" });
    await expect(sticky).toHaveCSS("background-color", rgb(color["action.primary"]), {
      pseudo: "after",
    });
    const fit = await bounds(page.getByRole("button", { name: "Fit", exact: true }));
    expect([width - fit.x - fit.width, bar.y - fit.y - fit.height]).toEqual([gap, gap]);
    if (width === 390) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setSafeAreaInsetsOverride", {
        insets: { bottom: 16, left: 9, right: 11 },
      });
      await expect
        .poll(async () => {
          const safe = await bounds(dock(page));
          return [safe.x, width - safe.x - safe.width, 844 - safe.y - safe.height];
        })
        .toEqual([9 + gap, 11 + gap, 16 + gap]);
      const normal = dock(page).getByRole("button", { name: "Select", exact: true });
      await normal.tap();
      await expect(sticky).toHaveCSS("content", "none", { pseudo: "after" });
      await expect(normal).toHaveCSS("height", "2px", { pseudo: "after" });
    }
  });
}

for (const width of [320, 360, 390, 430]) {
  test(`R-29 §5: selection and its inverse toast sit eight pixels above their controls at ${String(width)} px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    await createSticky(page);
    await selectSticky(page);
    await actions(page).getByRole("button", { name: "More selection actions" }).tap();
    await page.getByRole("dialog").getByRole("button", { name: "Duplicate", exact: true }).tap();
    const toast = page.locator(".blanco-notification");
    await expect(toast).toBeVisible();
    await page.screenshot({ path: info.outputPath("phone-selection-toast.png") });
    const bar = await bounds(dock(page)),
      selected = await bounds(actions(page)),
      notification = await bounds(toast);
    expect([
      selected.height,
      bar.y - selected.y - selected.height,
      selected.y - notification.y - notification.height,
    ]).toEqual([size["dock.heightTouch"], gap, gap]);
    await expect(toast).toHaveCSS("background-color", rgb(color["surface.inverse"]));

    const fit = page.getByRole("button", { name: "Fit", exact: true });
    const fitBox = await bounds(fit);
    expect(fitBox.x - selected.x - selected.width).toBeGreaterThanOrEqual(gap);
    expect(width - fitBox.x - fitBox.width).toBe(gap);
    expect(bar.y - fitBox.y - fitBox.height).toBe(gap);
    for (const control of [...(await actions(page).getByRole("button").all()), fit]) {
      const box = await bounds(control);
      expect(box.width).toBeGreaterThanOrEqual(size["target.min"]);
      expect(box.height).toBeGreaterThanOrEqual(size["target.min"]);
      const text = await control.evaluate((button) => {
        const range = document.createRange();
        const node = [...button.childNodes].find(
          (child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
        );
        if (!node) throw Error("Missing visible action label");
        range.selectNodeContents(node);
        const runs = Array.from(range.getClientRects());
        const inside = button.getBoundingClientRect();
        return {
          label: node.textContent,
          lines: new Set(runs.map((r) => r.top)).size,
          fits: runs.every((r) => r.left >= inside.left && r.right <= inside.right),
        };
      });
      expect(text.lines, text.label ?? "").toBe(1);
      expect(text.fits, text.label ?? "").toBe(true);
      if (control !== fit) {
        expect(box.x).toBeGreaterThanOrEqual(selected.x);
        expect(box.x + box.width).toBeLessThanOrEqual(selected.x + selected.width);
      }
    }
    const camera = await page.evaluate(() => window.__blancoTest!.camera());
    await fit.tap();
    await expect.poll(() => page.evaluate(() => window.__blancoTest!.camera())).not.toEqual(camera);
  });
}

test("R-29 §5: More groups four Create tiles and keeps history beside View controls", async ({
  page,
}, info) => {
  await open(page);
  await createSticky(page);
  await more(page).tap();
  const sheet = page.getByRole("dialog", { name: "More tools" });
  await page.screenshot({ path: info.outputPath("phone-more.png") });
  const scrollport = sheet.locator(".blanco-phone-body");
  const viewport = await scrollport.evaluate((el) => {
    const top = el.getBoundingClientRect().top + el.clientTop;
    return { top, bottom: top + el.clientHeight, scroll: el.scrollTop };
  });
  const modal = await bounds(sheet);
  const dockBounds = await bounds(page.locator(".blanco-phone-dock"));
  const history = await Promise.all(
    ["Undo", "Redo"].map(async (name) => {
      const control = await bounds(sheet.getByRole("button", { name: new RegExp(name) }));
      return { name, top: control.y, bottom: control.y + control.height };
    }),
  );
  await info.attach("More tools opening geometry", {
    body: JSON.stringify({ modal, viewport, dockBounds, history }, null, 2),
    contentType: "application/json",
  });
  expect(viewport.scroll).toBe(0);
  expect(modal.y + modal.height).toBeLessThanOrEqual(dockBounds.y);
  for (const row of history) {
    expect(row.top, row.name).toBeGreaterThanOrEqual(viewport.top);
    expect(row.bottom, row.name).toBeLessThanOrEqual(viewport.bottom);
  }
  const create = sheet.getByRole("region", { name: "Create", exact: true });
  await expect(create.getByRole("heading", { name: "Create" })).toBeVisible();
  const text = create.getByRole("button", { name: "Text", exact: true });
  const shape = create.locator("summary");
  const ordered = [
    text,
    shape,
    ...["Connector", "Pen", "Eraser", "Highlighter", "Hand", "Section"].map((name) =>
      create.getByRole("button", { name, exact: true }),
    ),
  ];
  const positions = await Promise.all(ordered.map(bounds));
  for (const [i, cell] of ordered.entries()) {
    expect(positions[i]!.height).toBe(size["sheet.createTile"]);
    expect(positions[i]!.y).toBe(positions[i < 4 ? 0 : 4]!.y);
    expect(positions[i]!.x).toBe(positions[i % 4]!.x);
    await expect(cell).toHaveCSS("border-top-width", "0px");
    await expect(cell).toHaveCSS("background-color", rgb(color["surface.sunken"]));
    await expect(cell).toHaveCSS("border-radius", String(size.radius.lg) + "px");
    await expect(cell.locator("svg")).toHaveCSS("width", String(size["icon.sizeLarge"]) + "px");
    await expect(cell.locator(".blanco-phone-tool-label")).toHaveCSS(
      "font-size",
      String(type.dockLabel.size) + "px",
    );
  }
  expect(positions[4]!.y).toBeGreaterThan(positions[0]!.y);
  const view = sheet.getByRole("region", { name: "View", exact: true });
  const segments = view.getByRole("group", { name: "Grid" }).getByRole("button");
  await expect(segments).toHaveText(["Dots", "Lines", "None"]);
  for (const item of await segments.all())
    expect((await bounds(item)).height).toBe(size["target.min"]);
  await view.getByRole("button", { name: "Lines", exact: true }).tap();
  await expect(view.getByRole("button", { name: "Lines", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const snap = view.getByRole("switch", { name: "Snap to grid" });
  const checked = await snap.getAttribute("aria-checked");
  await snap.tap();
  await expect(snap).toHaveAttribute("aria-checked", checked === "true" ? "false" : "true");
  await expect(view.getByRole("button", { name: /Redo/ })).toBeVisible();
  await view.getByRole("button", { name: "Undo", exact: true }).tap();
  await expect(sheet).toHaveCount(0);
});
