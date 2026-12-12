import { expect, test } from "@playwright/test";

import { projectNode, waitForCameraSettled } from "./camera-projection.config";

test.use({ viewport: { width: 1440, height: 900 } });

test.describe("phone pen", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("X-04: Pen style opens width and colour controls beside the preset row", async ({
    page,
  }, info) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).click();
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Pen", exact: true }).tap();
    const row = page.getByRole("toolbar", { name: "Pen tools" });
    await expect(row.getByRole("button", { name: "Pen: preset 3" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("phone-pen-style.png") });
    const style = row.getByRole("button", { name: "Pen style", exact: true });
    await expect(style).toHaveText("Pen style");
    await style.tap();
    await expect(row.getByRole("button", { name: "Thick", exact: true })).toBeVisible();
    await expect(row.getByRole("button", { name: "Red", exact: true })).toBeVisible();
  });
});

for (const phone of [false, true]) {
  test.describe(phone ? "phone links" : "desktop links", () => {
    test.use({
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      hasTouch: phone,
    });
    test("X-09: both linked objects retain separate outside targets at 25% zoom", async ({
      page,
      context,
    }, info) => {
      await page.goto("/");
      await page.getByRole("button", { name: "Blank board" }).click();
      await expect(page.getByRole("region", { name: "Whiteboard" })).toBeVisible();
      const ids = await page.evaluate(() => {
        const b = window.__blancoTest!;
        const ids: string[] = [];
        for (const [type, x, w] of [
          ["core.sticky", 400, 160],
          ["core.rect", 1000, 32],
        ] as const) {
          const props = { link: { kind: "url", href: "https://example.org" } };
          b.execute("core.node.create", {
            type,
            exact: true,
            pose: { x, y: 1000, w, h: w, r: 0 },
            props,
          });
          ids.push(b.selection()[0]!);
        }
        b.execute("core.select.set", { ids: [] });
        b.execute("core.view.zoom", { factor: 0.25 / b.camera().zoom, at: { x: 0, y: 0 } });
        return ids;
      });
      await waitForCameraSettled(page);
      await page.screenshot({ path: info.outputPath("outside-link.png") });
      const pages = context.pages();
      for (const id of ids) {
        const box = await projectNode(page, id);
        const icon = page.locator(`[data-blanco-link-icon="${id}"]`);
        await expect(icon).toBeVisible();
        const hit = (await icon.boundingBox())!;
        expect(hit.width).toBe(phone ? 44 : 24);
        expect(hit.x).toBeGreaterThanOrEqual(box.x + box.width - 0.5);
        expect(hit.y + hit.height).toBeLessThanOrEqual(box.y + 0.5);
        await page.mouse.click(box.centerX, box.centerY);
        await expect
          .poll(() => page.evaluate(() => window.__blancoTest!.selection()))
          .toEqual([id]);
        expect(context.pages()).toEqual(pages);
      }
    });
  });
}

test("X-07: a second board and its reload inherit the personal Mouse choice", async ({ page }) => {
  const mouse = page.getByRole("menuitemradio", { name: "Mouse", exact: true });
  const settings = async () => {
    await page.getByRole("button", { name: "Fit", exact: true }).click();
    await page.getByRole("menuitem", { name: "View", exact: true }).press("ArrowRight");
  };
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await settings();
  await mouse.click();
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await settings();
  await expect(mouse).toBeChecked();
  await page.reload();
  await settings();
  await expect(mouse).toBeChecked();
});

test("X-02: Fab placement has one palette option with the host tool identity", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: /Fab layout/i })
    .first()
    .click();
  await page.locator("[data-blanco-stage]").press("Control+k");
  await page.getByRole("combobox").fill("fab");
  const option = page.getByRole("option", { name: "Fab placement", exact: true });
  await expect(option).toHaveCount(1);
  await expect(option).toHaveAttribute("data-command-id", "blanco.fab.placement");
  await option.click();
  await expect(page.getByRole("combobox")).toHaveCount(0);
});

test("X-02: a desktop host exposes a phone plugin tool without an insert entry", async ({
  page,
}) => {
  await page.goto("/e2e/fab.html?host-tools");
  const stage = page.locator("[data-blanco-board] [data-blanco-stage]").first();
  const activeTool = () => page.evaluate(() => window.__fab?.activeTool?.());
  await stage.press("h");
  await expect.poll(activeTool).toBe("blanco.chrome.pan");
  await stage.press("Control+k");
  await page.getByRole("combobox").fill("Host placement");
  await page.getByRole("option", { name: "Host placement", exact: true }).click();
  await expect.poll(activeTool).toBe("blanco.fab.placement");
  await expect(page.getByRole("combobox")).toHaveCount(0);
});

test("X-14: Move to frame opens just the destinations from the palette and selection menu", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.locator("[data-blanco-stage]")).toBeVisible();
  await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", {
      type: "core.section",
      texts: { title: "Destination" },
      pose: { x: 600, y: 250, w: 300, h: 250 },
    });
    b.execute("core.node.create", { type: "core.rect", pose: { x: 250, y: 250, w: 100, h: 100 } });
  });
  await page.locator("[data-blanco-stage]").press("Control+k");
  await page.getByRole("combobox").fill("Move to frame");
  await page.getByRole("option", { name: "Move to frame…", exact: true }).click();
  await page.screenshot({ path: info.outputPath("frame-picker.png") });
  const picker = page.getByRole("menu", { name: "Move to frame" });
  await expect(picker.getByRole("menuitem", { name: "Destination" })).toBeVisible();
  await expect(picker.getByRole("menuitem", { name: "Duplicate" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Selection actions" }).click();
  const actions = page.getByRole("menu", { name: "Selection actions" });
  await expect(actions.getByRole("menuitem", { name: "Duplicate" })).toBeVisible();
  await expect(actions.getByRole("menuitem", { name: "Destination" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Move to frame…", exact: true }).click();
  await picker.getByRole("menuitem", { name: "Destination" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__blancoTest!.snapshot().nodes.find((n) => n.type === "core.rect")?.parentId,
      ),
    )
    .toBeTruthy();
});

test("X-03: a low selection on the left keeps its bar below beside an open minimap", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  const stage = page.locator("[data-blanco-stage]");
  await stage.press("Shift+m");
  const map = page.getByRole("application", { name: "Minimap" });
  await expect(map).toBeVisible();
  const id = await page.evaluate(() => {
    const b = window.__blancoTest!,
      s = document.querySelector("[data-blanco-stage]")!.getBoundingClientRect();
    const map = document.querySelector(".blanco-minimap")!.getBoundingClientRect();
    const cam = b.camera();
    const x = (350 - cam.offsetX) / cam.zoom,
      y = (map.top - s.y - cam.offsetY) / cam.zoom;
    for (const [dy, h] of [
      [-120, 114],
      [0, 40],
    ] as const) {
      b.execute("core.node.create", {
        type: "core.rect",
        exact: true,
        pose: { x, y: y + dy, w: 100, h, r: 0 },
      });
    }
    return b.selection()[0]!;
  });
  const box = await projectNode(page, id);
  await page.mouse.click(box.centerX, box.centerY);
  const bar = page.getByRole("toolbar", { name: "Selection style" });
  await expect(bar).toBeVisible();
  await page.screenshot({ path: info.outputPath("minimap-beside-selection.png") });
  await expect
    .poll(async () => (await bar.boundingBox())!.y)
    .toBeGreaterThanOrEqual(box.y + box.height);
  const mb = (await map.boundingBox())!;
  const bb = (await bar.boundingBox())!;
  expect(bb.x + bb.width).toBeLessThan(mb.x);
});

for (const [type, key] of [
  ["section", "f"],
  ["text box", "t"],
] as const) {
  test("X-10: drag-creating a " + type + " displays its live dimensions", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).click();
    await page.locator("[data-blanco-stage]").press(key);
    const zoom = await page.evaluate(() => window.__blancoTest!.camera().zoom);
    await page.mouse.move(400, 300);
    await page.mouse.down();
    await page.mouse.move(640, 420, { steps: 8 });
    await expect(page.locator("[data-blanco-dimensions]")).toHaveText(
      String(Math.round(240 / zoom)) + " × " + String(Math.round(120 / zoom)),
    );
    await page.mouse.up();
    await expect(page.locator("[data-blanco-dimensions]")).toHaveCount(0);
  });
}

test("X-14: deleting the selected object closes its actions for the next selection", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  const trigger = page.getByRole("button", { name: "Selection actions" });
  await expect(page.locator("[data-blanco-stage]")).toBeVisible();
  const other = await page.evaluate(() => {
    const board = window.__blancoTest!;
    board.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 180, y: 200, w: 80, h: 80 },
    });
    const id = board.selection()[0]!;
    board.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 420, y: 280, w: 80, h: 80 },
    });
    return id;
  });
  await trigger.click();
  const menu = page.getByRole("menu", { name: "Selection actions" });
  await expect(menu).toBeVisible();
  await page.evaluate(() => {
    const board = window.__blancoTest!;
    board.execute("core.node.delete", { ids: [...board.selection()] });
  });
  await expect(trigger).toHaveCount(0);
  await page.evaluate((id) => {
    window.__blancoTest!.execute("core.select.set", { ids: [id] });
  }, other);
  await expect(trigger).toBeVisible();
  await expect(menu).toHaveCount(0);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
});
