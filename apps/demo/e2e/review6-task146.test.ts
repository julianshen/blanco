import { expect, test, type Page } from "@playwright/test";
import { writeNativeFile } from "@blanco/export";
import { projectNode } from "./camera-projection.config";
import { phoneViewport, saveState } from "./demo-example.config";

async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
}
async function agenda(page: Page) {
  return page.evaluate(() => {
    const board = window.__blancoTest!;
    board.execute("core.node.create", {
      type: "core.section",
      exact: true,
      pose: { x: 90, y: 170, w: 1040, h: 540, r: 0 },
      texts: { title: "Agenda" },
    });
    board.execute("core.view.set", { camera: { zoom: 1, offsetX: 0, offsetY: 0 }, selection: [] });
    return board.snapshot().nodes[0]!.id;
  });
}
test.use({ viewport: { width: 1440, height: 900 } });
test("R2 E-06: placed children travel with the frame and appear in its export", async ({
  page,
}, info) => {
  await blank(page);
  const frame = await agenda(page);
  const box = await projectNode(page, frame);
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.mouse.click(box.x + 160, box.y + 160);
  await page.keyboard.type("Agenda member");
  await page.keyboard.press("Escape");
  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("r");
  await page.mouse.move(box.x + 320, box.y + 140);
  await page.mouse.down();
  await page.mouse.move(box.x + 480, box.y + 260, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("t");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Minutes");
  await page.keyboard.press("Escape");
  const children = await page.evaluate(() => window.__blancoTest!.snapshot().nodes.slice(1));
  await page.screenshot({ path: info.outputPath("r2-placement.png") });
  expect(children.map((n) => n.type)).toEqual(["core.sticky", "core.rect", "core.text"]);
  expect(children.map((n) => n.parentId)).toEqual([frame, frame, frame]);
  const before = await projectNode(page, children[0]!.id);
  await page.mouse.move(box.x + 30, box.y - 12);
  await page.mouse.down();
  await page.mouse.move(box.x + 110, box.y + 18, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => (await projectNode(page, children[0]!.id)).x)
    .toBeCloseTo(before.x + 80, 0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect
    .poll(async () => (await projectNode(page, children[0]!.id)).x)
    .toBeCloseTo(before.x, 0);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Export", exact: true });
  const preview = dialog.getByRole("img", { name: "Export preview" });
  await expect(preview).toBeVisible();
  const original = await preview.getAttribute("src");
  await dialog.getByRole("button", { name: "Section", exact: true }).click();
  if (!original) throw new Error("Missing whole-board preview");
  await expect(preview).not.toHaveAttribute("src", original);
  const svg = await preview.evaluate(async (image) =>
    (await fetch((image as HTMLImageElement).src)).text(),
  );
  for (const child of children) expect(svg).toContain(child.id);
  await page.keyboard.press("Escape");
  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 250, box.y + 300);
  await page.keyboard.press("Escape");
  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes.map((n) => n.id)))
    .toEqual([frame, ...children.map((n) => n.id)]);
});
test.describe("phone", () => {
  test.use({ ...phoneViewport, hasTouch: true, isMobile: true });
  test("R2 E-06: a tap places a member inside the frame", async ({ page }, info) => {
    await blank(page);
    const frame = await agenda(page);
    await page.getByRole("button", { name: "Sticky", exact: true }).tap();
    await page.touchscreen.tap(195, 360);
    await page.screenshot({ path: info.outputPath("r2-phone.png") });
    await expect
      .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes[1]?.parentId))
      .toBe(frame);
  });
});

test.describe("phone shape sheet", () => {
  test.use({ ...phoneViewport, hasTouch: true, isMobile: true });
  for (const entry of ["place", "edit"] as const)
    test(`R1: ${entry} reveals the rectangle above the sheet without zooming`, async ({
      page,
    }, info) => {
      await blank(page);
      const zoom = await page.evaluate(() => window.__blancoTest!.camera().zoom);
      if (entry === "place") {
        await page.getByRole("button", { name: "More", exact: true }).tap();
        await page.getByText("Shape", { exact: true }).tap();
        await page.getByRole("button", { name: "Rectangle", exact: true }).tap();
        await page.touchscreen.tap(190, 360);
      } else {
        await page.evaluate(() => {
          const b = window.__blancoTest!;
          b.execute("core.node.create", {
            type: "core.rect",
            pose: { x: 110, y: 300, w: 160, h: 120, r: 0 },
          });
          b.execute("core.select.set", { ids: [] });
        });
        const id = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.id);
        const box = await projectNode(page, id);
        await page.touchscreen.tap(box.centerX, box.centerY);
        await page.getByRole("button", { name: "Edit", exact: true }).tap();
      }
      const sheet = page
        .locator(".blanco-phone-sheet")
        .filter({ has: page.getByRole("button", { name: "Done", exact: true }) });
      await expect(sheet).toBeVisible();
      const id = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.id);
      await page.screenshot({ path: info.outputPath("r1-" + entry + ".png") });
      await expect.poll(() => page.evaluate(() => window.__blancoTest!.camera().zoom)).toBe(zoom);
      await expect
        .poll(async () => {
          const shape = await projectNode(page, id);
          const panel = await sheet.boundingBox();
          const header = await page.locator("header.blanco-header").boundingBox();
          return (
            !!panel && !!header && shape.y >= header.y + header.height - 1 && shape.y < panel.y
          );
        })
        .toBe(true);
      await sheet.getByRole("button", { name: "Done", exact: true }).tap();
      expect(await page.evaluate(() => window.__blancoTest!.camera().zoom)).toBe(zoom);
    });
});

for (const key of ["Delete", "Backspace"])
  test(`R3 G-21: ${key} removes the full selection after Connect to and Undo restores the IDs`, async ({
    page,
  }, info) => {
    await blank(page);
    const ids = await page.evaluate(() => {
      const b = window.__blancoTest!;
      for (const [i, title] of ["A", "B"].entries())
        b.execute("core.node.create", {
          type: "core.sticky",
          pose: { x: 240 + i * 360, y: 260 },
          texts: { body: title },
        });
      b.execute("core.select.set", { ids: [] });
      return b.snapshot().nodes.map((n) => n.id);
    });
    const box = await projectNode(page, ids[0]!);
    await page.mouse.click(box.centerX, box.centerY);
    await page.getByRole("button", { name: "Selection actions", exact: true }).click();
    await page.getByRole("menuitem", { name: "Connect to…" }).click();
    await page
      .getByRole("dialog", { name: "Connect to…" })
      .getByRole("button", { name: /Sticky note: B/ })
      .click();
    await expect(
      page.getByRole("img", { name: "Connector from Sticky note: A to Sticky note: B" }),
    ).toBeFocused();
    const edge = await page.evaluate(() => window.__blancoTest!.snapshot().edges[0]!.id);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.mouse.click(940, 560);
    await page.keyboard.press("ControlOrMeta+a");
    await expect.poll(() => page.evaluate(() => window.__blancoTest!.selection().length)).toBe(3);
    await page.keyboard.press(key);
    await page.screenshot({ path: info.outputPath("r3-delete.png") });
    const objects = () =>
      page.evaluate(() => {
        const s = window.__blancoTest!.snapshot();
        return [...s.nodes, ...s.edges].map((n) => n.id).sort();
      });
    await expect.poll(objects).toEqual([]);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(objects).toEqual([...ids, edge].sort());
  });

test("R2: Keep placing resolves section membership on each click", async ({ page }) => {
  await blank(page);
  const frame = await agenda(page);
  const box = await projectNode(page, frame);
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.getByRole("switch", { name: "Keep placing" }).click();
  await page.mouse.click(box.x + 170, box.y + 200);
  await page.mouse.click(box.x + box.width + 120, box.y + 200);
  await page.mouse.click(box.x + 630, box.y + 200);
  await expect
    .poll(() =>
      page.evaluate(() =>
        window
          .__blancoTest!.snapshot()
          .nodes.filter((n) => n.type === "core.sticky")
          .map((n) => n.parentId),
      ),
    )
    .toEqual([frame, null, frame]);
});

for (const entry of ["blank", "home link", "import", "direct URL"] as const) {
  test(`R4 Q-04: opening via ${entry} accepts Sticky without a canvas click`, async ({
    page,
  }, info) => {
    if (entry === "import") {
      const archive = writeNativeFile(
        {
          format: "blanco",
          version: 1,
          id: "import-focus",
          title: "Imported focus",
          nodes: [],
          edges: [],
          assets: [],
        },
        new Map(),
      );
      if (!archive.ok) throw Error(archive.problem.message);
      await page.goto("/");
      await page.getByLabel("Import file").setInputFiles({
        name: "focus.blanco",
        mimeType: "application/zip",
        buffer: Buffer.from(archive.value),
      });
    } else {
      await blank(page);
      if (entry === "home link") {
        await page.getByRole("link", { name: "Your boards" }).click();
        await page.getByRole("link", { name: "Untitled board", exact: true }).click();
      } else if (entry === "direct URL") {
        const url = page.url();
        await page.goto("about:blank");
        await page.goto(url);
      }
    }
    await expect(saveState(page)).toHaveText("Saved locally");
    await page.keyboard.press("n");
    if (entry === "blank")
      await page.screenshot({ path: info.outputPath("r4-first-shortcut.png") });
    await expect(page.getByRole("button", { name: "Sticky note", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator("[data-blanco-stage]")).toBeFocused();
  });
}
