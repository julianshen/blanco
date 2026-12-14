import { readFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { expect, test, type Page } from "@playwright/test";
import { color, size } from "@blanco/theme";
import { projectNode } from "./camera-projection.config";
import { saveState } from "./demo-example.config";
test.use({ viewport: { width: 1440, height: 900 } });
async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
}
async function line(page: Page, x: number, y: number, endX: number, endY: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(endX, endY, { steps: 10 });
  await page.mouse.up();
}
async function pixel(page: Page, x: number, y: number) {
  return page.evaluate(
    ({ x, y }) => {
      const result = document.createElement("canvas");
      result.width = 1;
      result.height = 1;
      const ctx = result.getContext("2d")!;
      for (const canvas of document.querySelectorAll<HTMLCanvasElement>(
        "[data-blanco-stage] canvas",
      )) {
        const r = canvas.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        ctx.drawImage(
          canvas,
          Math.floor(((x - r.left) * canvas.width) / r.width),
          Math.floor(((y - r.top) * canvas.height) / r.height),
          1,
          1,
          0,
          0,
          1,
          1,
        );
      }
      return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
    },
    { x, y },
  );
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
test("X-04 R7: presets paint red and blue strokes and restore a personal edit after reload", async ({
  page,
}, info) => {
  await blank(page);
  const pen = page.getByRole("button", { name: "Pen", exact: true });
  await pen.click();
  const options = page.getByRole("region", { name: "Pen options" });
  await options.getByRole("button", { name: "Pen style" }).click();
  await page.screenshot({ path: info.outputPath("pen-options.png") });
  await options.getByRole("button", { name: "Red", exact: true }).click();
  await line(page, 300, 360.5, 600, 360.5);
  await expect.poll(() => pixel(page, 450, 360)).toEqual(rgb(color["pen.red"]));
  await options.getByRole("button", { name: "Pen: preset 3", exact: true }).click();
  await line(page, 300, 460, 600, 460);
  await expect.poll(() => pixel(page, 450, 461)).toEqual(rgb(color["pen.blue"]));
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes.at(-1)?.props["width"]))
    .toBe(size["pen.width.thick"]);
  await page.screenshot({ path: info.outputPath("red-blue.png") });
  await page.reload();
  await pen.click();
  await options.getByRole("button", { name: "Pen: preset 1", exact: true }).click();
  await expect(options.getByRole("button", { name: "Pen style" })).toHaveAttribute("title", /Red/);
});
test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("X-04: phone pen presets use touch targets", async ({ page }, info) => {
    await blank(page);
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Pen", exact: true }).tap();
    const pen = page.getByRole("toolbar", { name: "Pen tools" });
    await page.screenshot({ path: info.outputPath("phone-presets.png") });
    for (const i of [1, 2, 3]) {
      const chip = pen.getByRole("button", { name: "Pen: preset " + String(i) });
      await chip.tap();
      await expect(chip).toHaveAttribute("aria-pressed", "true");
      const b = await chip.boundingBox();
      expect(b?.height).toBeGreaterThanOrEqual(size["target.min"]);
      expect(b?.width).toBeGreaterThanOrEqual(size["target.min"]);
    }
  });
});
test("X-04: a single highlighter loop blends with the sticky once and exports to PNG", async ({
  page,
}, info) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      exact: true,
      pose: { x: 250, y: 200, w: 350, h: 340, r: 0 },
      props: { color: "pink" },
    });
    window.__blancoTest!.execute("core.select.set", { ids: [] });
  });
  const stage = page.locator("[data-blanco-stage]");
  await stage.press("Shift+d");
  const group = page.getByRole("group", { name: "Highlighter colour" });
  await group.getByRole("button", { name: "Blue" }).click();
  const toolBox = await page
    .getByRole("button", { name: "Highlighter", exact: true })
    .boundingBox();
  const groupBox = await group.boundingBox();
  if (!toolBox || !groupBox) throw Error("Missing marker tools");
  expect(groupBox.y + groupBox.height).toBeLessThanOrEqual(toolBox.y);
  expect(Math.abs(toolBox.x + toolBox.width / 2 - (groupBox.x + groupBox.width / 2))).toBeLessThan(
    1,
  );
  const id = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.id);
  const b = await projectNode(page, id);
  const x = b.centerX,
    y = b.centerY;
  const bg = rgb(color["sticky.pink"]);
  const marker = rgb(color["marker.blue"]);
  const expected = marker.map((v, i) =>
    Math.round(v * size["marker.opacity"] + bg[i]! * (1 - size["marker.opacity"])),
  );
  await expect.poll(() => pixel(page, x - 40, y)).toEqual(bg);
  await page.mouse.move(x - 80, y);
  await page.mouse.down();
  for (const [dx, dy] of [
    [80, 0],
    [0, 0],
  ])
    await page.mouse.move(x + dx!, y + dy!, { steps: 12 });
  await page.mouse.up();
  for (const dx of [-40, 40])
    await expect
      .poll(async () =>
        Math.max(...(await pixel(page, x + dx, y)).map((v, i) => Math.abs(v - expected[i]!))),
      )
      .toBeLessThanOrEqual(2);
  await page.screenshot({ path: info.outputPath("highlighter.png") });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page
    .getByRole("group", { name: "Export format" })
    .getByRole("button", { name: "PNG", exact: true })
    .click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const path = info.outputPath("highlighter-export.png");
  await (await downloading).saveAs(path);
  const png = PNG.sync.read(await readFile(path));
  // The sticky determines the export bounds. The stroke crosses its centre.
  const index = (Math.floor(png.height / 2) * png.width + Math.floor(png.width / 2)) * 4;
  expect(png.data[index + 3]).toBe(255);
  for (const [i, channel] of expected.entries())
    expect(Math.abs(png.data[index + i]! - channel)).toBeLessThanOrEqual(2);
});
test("X-04: erasing fades crossed ink, can cancel, and deletes both strokes in one undo", async ({
  page,
}, info) => {
  await blank(page);
  const stage = page.locator("[data-blanco-stage]");
  await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 400, y: 320, w: 100, h: 70 },
      exact: true,
    });
    b.execute("core.node.create", {
      type: "core.freehand",
      pose: { x: 350, y: 335 },
      props: { points: [0, 0, 200, 0], width: 4, stroke: "pen.green" },
      exact: true,
    });
    b.execute("core.lock.set", { ids: [...b.selection()], locked: true });
  });
  const protectedIds = await page.evaluate(() =>
    window.__blancoTest!.snapshot().nodes.map((n) => n.id),
  );
  const sticky = await projectNode(page, protectedIds[0]!);
  const locked = await projectNode(page, protectedIds[1]!);
  const x = sticky.centerX;
  const zoom = await page.evaluate(() => window.__blancoTest!.camera().zoom);
  // The locked stroke runs horizontally from its origin for 200 world units.
  expect(x).toBeGreaterThan(locked.x);
  expect(x).toBeLessThan(locked.x + 200 * zoom);
  const penY = Math.min(sticky.centerY, locked.y) - 45;
  const markerY = Math.max(sticky.centerY, locked.y) + 45;
  await stage.press("d");
  await line(page, x - 80, penY, x + 80, penY);
  await stage.press("Shift+d");
  await line(page, x - 80, markerY, x + 80, markerY);
  const ids = () => page.evaluate(() => window.__blancoTest!.snapshot().nodes.map((n) => n.id));
  await expect.poll(ids).toHaveLength(4);
  const original = await ids();
  await stage.press("e");
  await page.mouse.move(x, penY - 20);
  await page.mouse.down();
  await page.mouse.move(x, markerY + 20, { steps: 10 });
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.preview()?.fadedInk?.length))
    .toBe(2);
  await page.screenshot({ path: info.outputPath("eraser-preview.png") });
  expect(await ids()).toEqual(original);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect(await ids()).toEqual(original);
  await stage.press("e");
  await line(page, x, penY - 20, x, markerY + 20);
  await expect.poll(ids).toEqual(protectedIds);
  await stage.press("Control+z");
  await expect.poll(ids).toEqual(expect.arrayContaining(original));
  await stage.press("v");
  await page.mouse.click(x + 25, penY);
  await page.keyboard.press("Delete");
  await expect
    .poll(async () => (await ids()).sort())
    .toEqual(original.filter((id) => id !== original[2]).sort());
});
test.describe("phone eraser", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("X-04: tap erases ink from More", async ({ page }, info) => {
    await blank(page);
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Pen", exact: true }).tap();
    await page.touchscreen.tap(180, 280);
    const count = () => page.evaluate(() => window.__blancoTest!.snapshot().nodes.length);
    await expect.poll(count).toBe(1);
    await page.getByRole("button", { name: "Done", exact: true }).tap();
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.screenshot({ path: info.outputPath("phone-eraser.png") });
    await page.getByRole("button", { name: "Eraser", exact: true }).tap();
    await page.touchscreen.tap(180, 280);
    await expect.poll(count).toBe(0);
  });
});
test("X-15: placement colours remember chip and inspector choices, while quick-add copies its source", async ({
  page,
}, info) => {
  await blank(page);
  const stage = page.locator("[data-blanco-stage]");
  const arm = () => stage.press("n");
  const radio = (name: string) =>
    page
      .getByRole("radiogroup", { name: "Placement colour" })
      .getByRole("radio", { name, exact: true });
  await arm();
  await expect(radio("Yellow")).toBeChecked();
  await radio("Pink").click();
  await page.screenshot({ path: info.outputPath("sticky-colours.png") });
  await page.mouse.click(420, 340);
  const nodes = () => page.evaluate(() => window.__blancoTest!.snapshot().nodes);
  await expect.poll(async () => (await nodes())[0]?.props["color"]).toBe("pink");
  await arm();
  await expect(radio("Pink")).toBeChecked();
  await stage.press("Escape");
  await page.mouse.click(420, 340);
  await page.getByRole("button", { name: "Details", exact: true }).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Green", exact: true }).click();
  await arm();
  await expect(radio("Green")).toBeChecked();
  await radio("Pink").click();
  await stage.press("Escape");
  await page.mouse.click(420, 340);
  await page.getByRole("button", { name: /Add sticky.*to the right/i }).click();
  await expect
    .poll(async () => (await nodes()).map((n) => n.props["color"]))
    .toEqual(["green", "green"]);
});
test.describe("phone placement", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("X-15: phone places a pink sticky with touch-sized colour chips", async ({ page }, info) => {
    await blank(page);
    await page.getByRole("button", { name: "Sticky", exact: true }).tap();
    const chip = page.getByRole("radio", { name: "Pink", exact: true });
    await chip.tap();
    await expect(chip).toBeChecked();
    const bounds = await chip.boundingBox();
    expect(bounds?.width).toBeGreaterThanOrEqual(size["target.min"]);
    expect(bounds?.height).toBeGreaterThanOrEqual(size["target.min"]);
    const hint = await page.getByRole("region", { name: "Placement options" }).boundingBox();
    const fit = await page.getByRole("button", { name: "Fit", exact: true }).boundingBox();
    if (!hint || !fit) throw Error("Missing placement or Fit controls");
    expect(hint.x + hint.width).toBeLessThanOrEqual(fit.x);
    await page.screenshot({ path: info.outputPath("phone-placement.png") });
    await page.touchscreen.tap(200, 260);
    await expect
      .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]?.props["color"]))
      .toBe("pink");
  });
});
test("X-15: shape drag and quick keyboard placement use the selected fill", async ({ page }) => {
  await blank(page);
  const stage = page.locator("[data-blanco-stage]");
  const pink = page.getByRole("radio", { name: "Pink", exact: true });
  await stage.press("r");
  await pink.click();
  await pink.press("ArrowRight");
  const selected = page.getByRole("radio", { checked: true });
  const name = await selected.getAttribute("aria-label");
  expect(name).toBeTruthy();
  await line(page, 510, 350, 650, 440);
  await stage.press("r");
  await expect(page.getByRole("radio", { name: name!, exact: true })).toBeChecked();
  await stage.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(() => window.__blancoTest!.snapshot().nodes.map((n) => n.props["fill"])),
    )
    .toEqual(Array(2).fill("sticky." + name!.toLowerCase()));
});
