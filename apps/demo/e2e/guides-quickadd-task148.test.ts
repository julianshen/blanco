import { expect, test, type Page } from "@playwright/test";
import { projectNode } from "./camera-projection.config";
import { saveState } from "./demo-example.config";

test.use({ viewport: { width: 1440, height: 900 } });

async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
}

async function rect(page: Page, x: number, y: number, w = 80, h = 80) {
  return page.evaluate(
    ({ x, y, w, h }) => {
      const board = window.__blancoTest!;
      board.execute("core.node.create", {
        type: "core.rect",
        exact: true,
        pose: { x, y, w, h, r: 0 },
      });
      return board.selection()[0]!;
    },
    { x, y, w, h },
  );
}
const pose = (page: Page, id: string) =>
  page.evaluate((id) => window.__blancoTest!.snapshot().nodes.find((n) => n.id === id)?.pose, id);
async function guidesSwitch(page: Page) {
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await page.getByRole("menuitem", { name: "View", exact: true }).press("ArrowRight");
  return page.getByRole("menuitemcheckbox", { name: "Alignment guides" });
}
async function lineAlpha(page: Page, x: number, y: number) {
  return page
    .locator("[data-blanco-stage] canvas")
    .nth(1)
    .evaluate(
      (c: HTMLCanvasElement, { x, y }) => {
        const b = c.getBoundingClientRect();
        return Math.max(
          ...[x - 1, x, x + 1].map(
            (v) =>
              c
                .getContext("2d")!
                .getImageData(
                  Math.round(((v - b.x) * c.width) / b.width),
                  Math.round(((y - b.y) * c.height) / b.height),
                  1,
                  1,
                ).data[3]!,
          ),
        );
      },
      { x, y },
    );
}
test("X-01: a pointer drag paints a guide, commits once, and Alt or the personal switch bypasses it", async ({
  page,
}, info) => {
  await blank(page);
  const near = await rect(page, 340, 350);
  const id = await rect(page, 200, 495);
  const target = await projectNode(page, near);
  for (const mode of ["guided", "alt", "off"]) {
    if (mode === "off") {
      const toggle = await guidesSwitch(page);
      await page.screenshot({ path: info.outputPath("guides-setting.png") });
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      await toggle.click();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
    }
    const box = await projectNode(page, id);
    if (mode === "alt") await page.keyboard.down("Alt");
    await expect(saveState(page)).toHaveText("Saved locally");
    const writes = await page.evaluate(() => window.__blancoTest!.writes());
    await page.mouse.move(box.centerX, box.centerY);
    await page.mouse.down();
    await page.mouse.move(target.centerX - 4, box.centerY, { steps: 5 });
    if (mode === "guided") await page.screenshot({ path: info.outputPath("guide-drag.png") });
    const alpha = () => lineAlpha(page, target.x, (target.y + target.height + box.y) / 2);
    if (mode === "guided") await expect.poll(alpha).toBeGreaterThan(0);
    else await expect.poll(alpha).toBe(0);
    await page.mouse.up();
    if (mode === "alt") await page.keyboard.up("Alt");
    await expect.poll(async () => (await pose(page, id))?.x).toBe(mode === "guided" ? 340 : 336);
    await expect.poll(alpha).toBe(0);
    await expect.poll(() => page.evaluate(() => window.__blancoTest!.writes())).toBe(writes + 1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await pose(page, id))?.x).toBe(200);
  }
});
test("X-01: resize snaps only the dragged edge and Shift nudge stops at a crossed guide", async ({
  page,
}) => {
  await blank(page);
  await rect(page, 402, 320);
  const id = await rect(page, 318, 456);
  const b = await projectNode(page, id);
  await page.mouse.move(b.x + b.width, b.centerY);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width + 7, b.centerY, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => pose(page, id)).toMatchObject({ x: 318, w: 84 });
  await page.keyboard.press("ControlOrMeta+z");
  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(() => pose(page, id)).toMatchObject({ x: 322, w: 80 });
});
test("X-01: a middle object snaps to two equal gaps", async ({ page }, info) => {
  await blank(page);
  const left = await projectNode(page, await rect(page, 220, 420));
  await rect(page, 540, 420);
  const mid = await rect(page, 360, 565);
  const b = await projectNode(page, mid);
  await page.mouse.move(b.centerX, b.centerY);
  await page.mouse.down();
  await page.mouse.move(b.centerX + 17, b.centerY - 145, { steps: 5 });
  for (const offset of [100, 260]) {
    await expect.poll(() => lineAlpha(page, left.x + offset, left.centerY)).toBeGreaterThan(0);
  }
  await page.screenshot({ path: info.outputPath("equal-gaps.png") });
  await page.mouse.up();
  await expect.poll(() => pose(page, mid)).toMatchObject({ x: 380, y: 420 });
});

test("X-01: Alignment guides default on and persist for this board independently of grid snap", async ({
  page,
}, info) => {
  await blank(page);
  let toggle = await guidesSwitch(page);
  await page.screenshot({ path: info.outputPath("guides-settings.png") });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await page.reload();
  await expect(saveState(page)).toHaveText("Saved locally");
  toggle = await guidesSwitch(page);
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("menuitemcheckbox", { name: "Snap to grid" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
});

for (const dir of ["right", "left", "above", "below"]) {
  test(
    "X-11: quick-add " + dir + " copies style, opens an empty editor and keeps the source section",
    async ({ page }, info) => {
      await blank(page);
      const id = await page.evaluate(() => {
        const b = window.__blancoTest!;
        b.execute("core.node.create", {
          type: "core.section",
          exact: true,
          pose: { x: 200, y: 160, w: 940, h: 620, r: 0 },
        });
        b.execute("core.node.create", {
          type: "core.rect",
          placement: "point",
          pose: { x: 600, y: 400, w: 100, h: 80, r: 0 },
          props: { fill: "accent.blue" },
          texts: { label: "Source" },
        });
        return b.selection()[0]!;
      });
      const box = await projectNode(page, id);
      await page.mouse.click(box.centerX, box.centerY);
      await page.screenshot({ path: info.outputPath("quick-add-dots.png") });
      const button = page.getByRole("button", {
        name: "Add rectangle " + (dir === "left" || dir === "right" ? "to the " : "") + dir,
        exact: true,
      });
      await button.hover();
      await expect(page.locator(".blanco-quick-add-ghost")).toBeVisible();
      await page.screenshot({ path: info.outputPath("quick-add-ghost.png") });
      await button.click();
      await expect(page.getByRole("textbox", { name: "Edit text" })).toBeFocused();
      const pair = await page.evaluate(() =>
        window.__blancoTest!.snapshot().nodes.filter((n) => n.type === "core.rect"),
      );
      const [a, b] = pair;
      if (!a || !b) throw Error("Missing rectangle");
      expect(b.parentId).toBeTruthy();
      expect(b.parentId).toBe(a.parentId);
      expect(b.props).toEqual(a.props);
      expect(b.texts["label"]).toBeFalsy();
      expect(b.pose.x - a.pose.x).toBe(dir === "right" ? 116 : dir === "left" ? -116 : 0);
      expect(b.pose.y - a.pose.y).toBe(dir === "below" ? 96 : dir === "above" ? -96 : 0);
      await expect(button).toHaveCount(0);
    },
  );
}
test("X-11: Tab and Enter add beyond an occupied spot", async ({ page }) => {
  await blank(page);
  await rect(page, 396, 400);
  const id = await rect(page, 300, 400);
  const box = await projectNode(page, id);
  await page.mouse.click(box.centerX, box.centerY);
  const stage = page.locator("[data-blanco-stage]");
  await stage.focus();
  const right = page.getByRole("button", { name: "Add rectangle to the right" });
  for (
    let i = 0;
    i < 5 &&
    !(await right.evaluateAll((els) => els.includes(document.activeElement as HTMLElement)));
    i++
  ) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => window.__blancoTest!.selection())).toEqual([id]);
  }
  await expect(right).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Edit text" })).toBeFocused();
  expect(await page.evaluate(() => window.__blancoTest!.snapshot().nodes.at(-1)?.pose.x)).toBe(492);
});
test.describe("phone quick-add", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("X-11: the four sticky dots have 44 px targets and open the new sticky", async ({
    page,
  }, info) => {
    await blank(page);
    const id = await page.evaluate(() => {
      const b = window.__blancoTest!;
      b.execute("core.node.create", {
        type: "core.sticky",
        pose: { x: 100, y: 250 },
        props: { color: "green" },
        texts: { body: "Original" },
      });
      return b.selection()[0]!;
    });
    const box = await projectNode(page, id);
    await page.touchscreen.tap(box.centerX, box.centerY);
    await page.screenshot({ path: info.outputPath("phone-quick-add.png") });
    const dots = page.getByRole("button", { name: /^Add sticky (to the |above|below)/ });
    await expect(dots).toHaveCount(4);
    for (const dot of await dots.all()) {
      const b = await dot.boundingBox();
      expect(b?.width).toBeGreaterThanOrEqual(44);
      expect(b?.height).toBeGreaterThanOrEqual(44);
    }
    await page.getByRole("button", { name: "Add sticky below" }).tap();
    await expect(page.getByRole("textbox").filter({ visible: true }).last()).toBeFocused();
    expect(
      await page.evaluate(() => window.__blancoTest!.snapshot().nodes.at(-1)?.props["color"]),
    ).toBe("green");
  });
});

for (const occupied of [false, true]) {
  test(
    "X-12: next sticky " +
      (occupied ? "falls below an occupied right spot" : "opens to the right") +
      " after committing text",
    async ({ page }, info) => {
      await blank(page);
      if (occupied) await rect(page, 476, 360);
      const id = await page.evaluate(() => {
        const b = window.__blancoTest!;
        b.execute("core.node.create", {
          type: "core.sticky",
          pose: { x: 300, y: 350, w: 160, h: 140, r: 0 },
          texts: { body: "Seed" },
          props: { color: "green" },
        });
        return b.selection()[0]!;
      });
      const box = await projectNode(page, id);
      await page.mouse.dblclick(box.centerX, box.centerY);
      const input = page.getByRole("textbox", { name: "Edit text" });
      await expect(input).toBeFocused();
      await input.fill("First");
      await input.press("Enter");
      await input.press("A");
      await expect(input).toHaveValue("First\nA");
      const notes = () =>
        page.evaluate(() =>
          window.__blancoTest!.snapshot().nodes.filter((n) => n.type === "core.sticky"),
        );
      await input.dispatchEvent("compositionstart");
      await input.press("ControlOrMeta+Enter");
      expect(await notes()).toHaveLength(1);
      await expect(input).toBeFocused();
      await input.evaluate((el) =>
        el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "" })),
      );
      await input.press("ControlOrMeta+Enter");
      await expect(input).toBeFocused();
      await expect(input).toHaveValue("");
      await page.screenshot({ path: info.outputPath("next-sticky.png") });
      const [source, added] = await notes();
      if (!source || !added) throw Error("Missing adjacent sticky");
      expect(source.texts["body"]).toBe("First\nA");
      expect(added.pose.x - source.pose.x).toBe(occupied ? 0 : source.pose.w + 16);
      expect(added.pose.y - source.pose.y).toBe(occupied ? source.pose.h + 16 : 0);
      expect(added.props["color"]).toBe(source.props["color"]);
      await input.press("Escape");
      await page.keyboard.press("ControlOrMeta+z");
      await expect
        .poll(async () => (await notes()).map((n) => n.texts["body"]))
        .toEqual(["First\nA"]);
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(async () => (await notes())[0]?.texts["body"]).toBe("Seed");
    },
  );
}

test("X-13: gap handles distribute in one undo, centre handles reorder, and Spacing works without a drag", async ({
  page,
}, info) => {
  await blank(page);
  const ids = [await rect(page, 280, 420), await rect(page, 400, 420), await rect(page, 550, 420)];
  await page.keyboard.press("ControlOrMeta+a");
  const gap = page.getByRole("button", { name: "Adjust gap 1", exact: true });
  const centre = page.getByRole("button", { name: "Reorder object 1", exact: true });
  await page.screenshot({ path: info.outputPath("tidy-handles.png") });
  const box = await gap.boundingBox();
  if (!box) throw Error("Missing gap bar");
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 15, y, { steps: 4 });
  await page.mouse.up();
  const positions = () =>
    page.evaluate(
      (ids) =>
        ids.map((id) => window.__blancoTest!.snapshot().nodes.find((n) => n.id === id)?.pose.x),
      ids,
    );
  await expect.poll(positions).toEqual([280, 415, 550]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(positions).toEqual([280, 400, 550]);
  await page.keyboard.press("ControlOrMeta+a");
  const dot = await centre.boundingBox();
  if (!dot) throw Error("Missing reorder handle");
  await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await page.mouse.down();
  await page.mouse.move(dot.x + dot.width / 2 + 300, dot.y + dot.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(positions).toEqual([550, 280, 415]);
  await page.getByRole("button", { name: "Details", exact: true }).click();
  const field = page.getByRole("spinbutton", { name: "Spacing", exact: true });
  await field.fill("24");
  await field.press("Enter");
  await expect.poll(positions).toEqual([488, 280, 384]);
});

test("X-13: centre dots leave small objects clear and double-click opens the selected object's editor", async ({
  page,
}, info) => {
  await blank(page);
  await rect(page, 260, 400);
  await rect(page, 450, 400);
  await page.keyboard.press("ControlOrMeta+a");
  const dot = page.getByRole("button", { name: "Reorder object 1" });
  const box = await dot.boundingBox();
  expect(box?.width).toBeLessThan(24);
  await page.screenshot({ path: info.outputPath("tidy-centre-targets.png") });
  await dot.dblclick();
  await expect(page.getByRole("textbox", { name: "Edit text" })).toBeFocused();
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+a");
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.view.set", {
      camera: { zoom: 0.2, offsetX: 250, offsetY: 200 },
      selection: [...window.__blancoTest!.selection()],
    });
  });
  await expect(dot).toHaveCount(0);
});

for (const multi of [false, true])
  test(
    "X-01: " +
      (multi ? "tidy" : "quick-add") +
      " handles disappear during the live move and return on release",
    async ({ page }, info) => {
      await blank(page);
      await rect(page, 260, 380);
      const id = await rect(page, 500, 380);
      if (multi) await page.keyboard.press("ControlOrMeta+a");
      const handles = page.getByRole("button", {
        name: multi ? "Reorder object 1" : "Add rectangle to the right",
      });
      await expect(handles).toBeVisible();
      const b = await projectNode(page, id);
      await page.mouse.move(b.x + b.width / 4, b.centerY);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 4 + 35, b.centerY + 50, { steps: 5 });
      await expect
        .poll(() => page.evaluate(() => window.__blancoTest!.preview()?.nodes.length))
        .toBe(multi ? 2 : 1);
      await expect(handles).toHaveCount(0);
      await page.screenshot({ path: info.outputPath("moving-selection.png") });
      await page.mouse.up();
      await expect(handles).toBeVisible();
    },
  );

test("X-11: small rectangle corners keep their resize target clear of quick-add", async ({
  page,
}, info) => {
  await blank(page);
  const id = await rect(page, 420, 380);
  await page.evaluate((id) => {
    window.__blancoTest!.execute("core.view.set", {
      camera: { zoom: 0.5, offsetX: 240, offsetY: 180 },
      selection: [id],
    });
  }, id);
  const b = await projectNode(page, id);
  const buttons = page.getByRole("button", { name: /^Add rectangle / });
  await expect(buttons).toHaveCount(4);
  await page.mouse.click(b.centerX, b.centerY);
  await page.locator("[data-blanco-stage]").focus();
  for (const suffix of ["to the right", "to the left", "above", "below"]) {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Add rectangle " + suffix })).toBeFocused();
    expect(await page.evaluate(() => window.__blancoTest!.selection())).toEqual([id]);
  }
  await page.screenshot({ path: info.outputPath("half-zoom-keyboard.png") });
  for (const suffix of ["to the right", "to the left", "above", "below"]) {
    await page.getByRole("button", { name: "Add rectangle " + suffix }).click();
    await expect(page.getByRole("textbox", { name: "Edit text" })).toBeFocused();
    expect(await page.evaluate(() => window.__blancoTest!.snapshot().nodes.length)).toBe(2);
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+z");
    await page.mouse.click(b.centerX, b.centerY);
    await expect(buttons).toHaveCount(4);
  }
  await page.screenshot({ path: info.outputPath("clear-resize-corners.png") });
  await page.mouse.move(b.x + b.width - 5, b.y + 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width + 18, b.y - 20, { steps: 4 });
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.preview()?.nodes[0]?.pose.w ?? 0))
    .toBeGreaterThan(80);
  await page.screenshot({ path: info.outputPath("half-zoom-corner-resize.png") });
  await page.mouse.up();
  await expect.poll(async () => (await pose(page, id))?.w ?? 0).toBeGreaterThan(80);
  expect(await page.evaluate(() => window.__blancoTest!.snapshot().nodes.length)).toBe(1);
});
