import { expect, test, type Page } from "@playwright/test";
import { projectNode, waitForCameraSettled } from "./camera-projection.config";

test.use({ viewport: { width: 1440, height: 900 } });
const bar = (page: Page) => page.locator("[data-blanco-selection-bar]");
const stage = (page: Page) => page.locator("[data-blanco-stage]");

async function place(page: Page, x: number, y: number, text: string) {
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.mouse.click(x, y);
  const input = page.getByRole("textbox", { name: "Edit text" });
  await input.fill(text);
  await input.press("Escape");
  const id = await page.evaluate(
    (body) => window.__blancoTest!.snapshot().nodes.find((n) => n.texts["body"] === body)?.id,
    text,
  );
  if (!id) throw Error("Sticky was not placed");
  return id;
}

async function select(page: Page, ids: string[]) {
  for (const [index, id] of ids.entries()) {
    const b = await projectNode(page, id);
    if (index) await page.keyboard.down("Shift");
    await page.mouse.click(b.centerX, b.centerY);
    if (index) await page.keyboard.up("Shift");
  }
}

async function clear(page: Page) {
  await expect(bar(page)).toBeVisible();
  await expect
    .poll(() =>
      bar(page).evaluate((el) => {
        const boxes = [
          ...document.querySelectorAll(
            ".blanco-dock,.blanco-history-tools,.blanco-zoom-tools,.blanco-minimap",
          ),
        ]
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width && r.height);
        return [...el.querySelectorAll("button")]
          .filter((b) => b.getClientRects().length)
          .flatMap((button) => {
            const r = button.getBoundingClientRect();
            const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return !button.contains(hit) ||
              boxes.some(
                (b) => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top,
              )
              ? [button.getAttribute("aria-label")]
              : [];
          });
      }),
    )
    .toEqual([]);
}

async function crowd(page: Page, firstId: string, lastId: string) {
  // Surround the four preferred anchor positions, leaving open canvas farther away.
  await page.evaluate(
    ([first, last]) => {
      const hook = window.__blancoTest!;
      const left = hook.snapshot().nodes.find((n) => n.id === first)!.pose;
      const right = hook.snapshot().nodes.find((n) => n.id === last)!.pose;
      const mid = (left.x + right.x) / 2;
      for (const [x, y] of [
        [mid, left.y - 120],
        [mid, left.y + left.h + 12],
        [left.x - 166, left.y - 45],
        [right.x + right.w + 6, left.y - 45],
      ] as const)
        hook.execute(
          "core.node.create",
          {
            type: "core.sticky",
            pose: { x, y, w: 160, h: 160, r: 0 },
            props: { color: "yellow" },
            texts: { body: "Neighbour" },
          },
          "host",
        );
    },
    [firstId, lastId],
  );
}

test("B13: after Align Top every button clears the dock and Selection actions opens", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  const a = await place(page, 410, 550, "First");
  const b = await place(page, 770, 630, "Second");
  await crowd(page, a, b);
  await page.mouse.click(190, 400);
  await select(page, [a, b]);
  await bar(page).getByRole("button", { name: "Align", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Top", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        ([a, b]) => {
          const nodes = window.__blancoTest!.snapshot().nodes;
          return nodes.find((n) => n.id === a)?.pose.y === nodes.find((n) => n.id === b)?.pose.y;
        },
        [a, b],
      ),
    )
    .toBe(true);
  await page.screenshot({ path: info.outputPath("align-dock.png") });
  await clear(page);
  const neighbours = await page.evaluate(() =>
    window
      .__blancoTest!.snapshot()
      .nodes.filter((node) => node.texts["body"] === "Neighbour")
      .map((node) => node.id),
  );
  const boxes = await Promise.all(neighbours.map((id) => projectNode(page, id)));
  await expect
    .poll(async () => {
      const box = await bar(page).boundingBox();
      return (
        box &&
        boxes.every(
          (n) =>
            box.x + box.width <= n.x ||
            n.x + n.width <= box.x ||
            box.y + box.height <= n.y ||
            n.y + n.height <= box.y,
        )
      );
    })
    .toBe(true);
  await bar(page).getByRole("button", { name: "Selection actions" }).click();
  await expect(page.getByRole("menu", { name: "Selection actions" })).toBeVisible();
});

test("B13: a low selection clears resizing controls after edits, history and navigation", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  const ids = [];
  for (const [x, y, label] of [
    [260, 640, "One"],
    [450, 725, "Two"],
    [710, 680, "Three"],
  ] as const)
    ids.push(await place(page, x, y, label));
  await page.mouse.click(190, 400);
  await crowd(page, ids[0]!, ids[2]!);
  await select(page, ids);
  const arrange = async (label: string) => {
    await bar(page).getByRole("button", { name: "Align", exact: true }).press("Enter");
    await page.getByRole("menuitem", { name: label, exact: true }).click();
    if (label === "Top") await expect(bar(page)).toHaveRole("dialog");
    await clear(page);
  };
  const poses = () => page.evaluate(() => window.__blancoTest!.snapshot().nodes.map((n) => n.pose));
  const camera = () => page.evaluate(() => window.__blancoTest!.camera());
  const initial = await poses();
  await arrange("Top");
  await expect.poll(poses).not.toEqual(initial);
  const aligned = await poses();
  await arrange("Distribute horizontally");
  await expect.poll(poses).not.toEqual(aligned);
  const distributed = await poses();
  await stage(page).press("ArrowDown");
  await expect.poll(poses).not.toEqual(distributed);
  const nudged = await poses();
  await clear(page);
  await stage(page).press("Control+z");
  await expect.poll(poses).toEqual(distributed);
  await clear(page);
  await stage(page).press("Control+Shift+z");
  await expect.poll(poses).toEqual(nudged);
  await clear(page);
  await stage(page).press("Shift+m");
  await expect(page.getByRole("application", { name: "Minimap" })).toBeVisible();
  await clear(page);
  const beforePan = await camera();
  await page.mouse.move(700, 440);
  await page.keyboard.down("Space");
  await page.mouse.down();
  await page.mouse.move(680, 490, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up("Space");
  await expect.poll(camera).not.toEqual(beforePan);
  await clear(page);
  const beforeZoom = await camera();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -80);
  await page.keyboard.up("Control");
  await expect.poll(async () => (await camera()).zoom).not.toBe(beforeZoom.zoom);
  await waitForCameraSettled(page);
  await clear(page);
  const beforeFit = await camera();
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await page.getByRole("menuitem", { name: "Fit board", exact: true }).click();
  await expect.poll(camera).not.toEqual(beforeFit);
  await waitForCameraSettled(page);
  await clear(page);
  await page.setViewportSize({ width: 1200, height: 730 });
  await clear(page);
  await page.getByRole("button", { name: "Pen", exact: true }).click();
  const pen = page.getByRole("button", { name: "Pen settings" });
  await expect(pen).toBeVisible();
  await clear(page);
  await pen.click();
  await clear(page);
  await pen.click();
  await clear(page);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await clear(page);
});

test("B13: a crowded sheet keeps its buttons clickable even when the dock fills the workspace", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await place(page, 410, 550, "Selected");
  await page.addStyleTag({ content: ".blanco-root .blanco-dock { inset:0; transform:none; }" });
  const sheet = page.getByRole("dialog", { name: "Selection style" });
  await expect(sheet).toBeVisible();
  await expect
    .poll(() =>
      sheet.evaluate((el) =>
        [...el.querySelectorAll("button")].every((b) => {
          const r = b.getBoundingClientRect();
          return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }),
      ),
    )
    .toBe(true);
  await sheet.getByRole("button", { name: "Selection actions" }).click();
  await expect(page.getByRole("dialog", { name: "Selection actions" })).toBeVisible();
});

test("B13: resizing across a placement flip preserves the focused control and open Align menu", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  const a = await place(page, 440, 480, "A");
  const b = await place(page, 760, 580, "B");
  await page.mouse.click(150, 350);
  await select(page, [a, b]);
  await page.addStyleTag({
    content:
      "@media (max-width: 1300px) { .blanco-root .blanco-dock { inset:0; transform:none; } }",
  });
  const align = bar(page).getByRole("button", { name: "Align", exact: true });
  await align.focus();
  const original = await align.elementHandle();
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect(bar(page)).toHaveRole("dialog");
  await expect.poll(() => original.evaluate((el) => el === document.activeElement)).toBe(true);
  await align.press("Enter");
  const top = page.getByRole("menuitem", { name: "Top", exact: true });
  await top.focus();
  const focusedItem = await top.elementHandle();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(bar(page)).toHaveRole("toolbar");
  await expect(align).toHaveAttribute("aria-expanded", "true");
  await expect(top).toBeVisible();
  await expect.poll(() => focusedItem.evaluate((el) => el === document.activeElement)).toBe(true);
});

test("B13: a host occupied panel leaves the fallback sheet clickable", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await place(page, 410, 550, "Selected");
  await bar(page).evaluate((el) => {
    const panel = document.createElement("aside");
    panel.setAttribute("data-blanco-occupied", "");
    panel.style.cssText = "position:absolute;inset:0;z-index:12";
    const layer = document.createElement("div");
    layer.style.cssText = "position:absolute;inset:0;z-index:5";
    layer.append(panel);
    el.closest("[data-blanco-board]")!.append(layer);
  });
  await expect(bar(page)).toHaveRole("dialog");
  await clear(page);
  await bar(page).getByRole("button", { name: "Selection actions" }).click();
  await expect(page.getByRole("dialog", { name: "Selection actions" })).toBeVisible();
});

test("B13 Q-04: Tab from canvas content reaches the first selection action before the inspector", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  const id = await place(page, 410, 450, "Focus order");
  await select(page, [id]);
  await bar(page).getByRole("button", { name: "Details", exact: true }).click();
  await expect(page.getByRole("button", { name: "Position and size" })).toBeVisible();
  await select(page, [id]);
  await expect(stage(page)).toBeFocused();
  // The four quick-add buttons are part of canvas content and precede its selection toolbar.
  const dots = page.getByRole("button", { name: /^Add sticky/ });
  for (const dot of await dots.all()) {
    await page.keyboard.press("Tab");
    await expect(dot).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(bar(page).getByRole("button").first()).toBeFocused();
  await expect(page.getByRole("main").locator("[data-blanco-selection-bar]")).toHaveCount(1);
});
