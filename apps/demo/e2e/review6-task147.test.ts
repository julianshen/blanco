import { readFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { color, size, type as typography } from "@blanco/theme";
import { expect, test } from "@playwright/test";
import { projectNode, waitForCameraSettled } from "./camera-projection.config";
import { phoneViewport, saveState } from "./demo-example.config";

for (const phone of [false, true]) {
  test.describe(phone ? "phone" : "desktop", () => {
    test.use(
      phone
        ? { ...phoneViewport, hasTouch: true, isMobile: true }
        : { viewport: { width: 1440, height: 900 } },
    );

    test("Move to frame reveals an oversized member without shrinking it", async ({
      page,
    }, info) => {
      await page.goto("/");
      await page.getByRole("button", { name: "Blank board" }).click();
      await expect(saveState(page)).toHaveText("Saved locally");
      const { frame, member } = await page.evaluate(() => {
        const board = window.__blancoTest!;
        board.execute("core.node.create", {
          type: "core.section",
          exact: true,
          pose: { x: 2600, y: 1500, w: 500, h: 1800, r: 0 },
          texts: { title: "Destination" },
        });
        const frame = board.selection()[0]!;
        board.execute("core.node.create", {
          type: "core.rect",
          exact: true,
          pose: { x: 90, y: 150, w: 180, h: 1500, r: 0 },
        });
        const member = board.selection()[0]!;
        board.execute("core.view.set", {
          camera: { zoom: 1, offsetX: 0, offsetY: 0 },
          selection: [member],
        });
        return { frame, member };
      });
      if (phone) {
        await page.getByRole("button", { name: "Move to frame", exact: true }).tap();
        await page
          .getByRole("dialog", { name: "Move to frame" })
          .getByRole("button", { name: "Destination" })
          .tap();
      } else {
        await page.getByRole("button", { name: "Selection actions" }).click();
        await page.getByRole("menuitem", { name: "Move to frame…", exact: true }).click();
        await page.getByRole("menuitem", { name: "Destination" }).click();
      }
      await expect
        .poll(() =>
          page.evaluate(
            (id) => window.__blancoTest!.snapshot().nodes.find((n) => n.id === id)?.parentId,
            member,
          ),
        )
        .toBe(frame);
      await expect
        .poll(async () => {
          const b = await projectNode(page, member);
          return b.x >= b.stage.x && b.x + b.width <= b.stage.x + b.stage.width;
        })
        .toBe(true);
      await waitForCameraSettled(page);
      await page.screenshot({ path: info.outputPath("oversized-reveal.png") });
      expect(await page.evaluate(() => window.__blancoTest!.camera().zoom)).toBe(1);
      const box = await projectNode(page, member);
      const header = await page.locator("header.blanco-header").boundingBox();
      expect(box.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1);
      expect(box.y).toBeLessThan(box.stage.height / 2);
    });
  });
}

for (const method of ["Enter", "paste"] as const) {
  test(`Crowded section: ${method} keeps new members inside without growing the frame`, async ({
    page,
    context,
  }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).click();
    await expect(saveState(page)).toHaveText("Saved locally");
    const frame = await page.evaluate(() => {
      const b = window.__blancoTest!;
      b.execute("core.node.create", {
        type: "core.section",
        exact: true,
        pose: { x: 440, y: 230, w: 560, h: 440, r: 0 },
      });
      const id = b.selection()[0]!;
      b.execute("core.node.create", {
        type: "core.rect",
        placement: "point",
        pose: { x: 440, y: 230, w: 560, h: 440, r: 0 },
      });
      b.execute("core.view.set", { camera: { zoom: 1, offsetX: 0, offsetY: 0 }, selection: [] });
      return id;
    });
    const box = await projectNode(page, frame);
    await page.mouse.move(box.centerX, box.centerY);
    if (method === "Enter") {
      await page.keyboard.press("n");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Escape");
    } else {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.evaluate(() => navigator.clipboard.writeText("First\nSecond"));
      await page.keyboard.press("ControlOrMeta+v");
    }
    await expect
      .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes.length))
      .toBe(method === "Enter" ? 3 : 4);
    await waitForCameraSettled(page);
    await page.screenshot({ path: info.outputPath("crowded-section.png") });
    const nodes = await page.evaluate(() => window.__blancoTest!.snapshot().nodes);
    expect(nodes[0]!.pose).toMatchObject({ w: 560, h: 440 });
    for (const member of nodes.slice(2)) {
      expect(member.parentId).toBe(frame);
      expect(member.pose.x).toBeGreaterThanOrEqual(0);
      expect(member.pose.y).toBeGreaterThanOrEqual(0);
      expect(member.pose.x + member.pose.w).toBeLessThanOrEqual(560);
      expect(member.pose.y + member.pose.h).toBeLessThanOrEqual(440);
    }
  });
}

test("Connector target: direct Delete removes only the edge and Escape returns focus to the stage", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  const source = await page.evaluate(() => {
    const board = window.__blancoTest!;
    for (const [i, body] of ["Source", "Destination"].entries())
      board.execute("core.node.create", {
        type: "core.sticky",
        pose: { x: 240 + i * 360, y: 260 },
        texts: { body },
      });
    board.execute("core.select.set", { ids: [] });
    return board.snapshot().nodes[0]!.id;
  });
  for (const key of ["Delete", "Escape"]) {
    const box = await projectNode(page, source);
    await page.mouse.click(box.centerX, box.centerY);
    await page.getByRole("button", { name: "Selection actions" }).click();
    await page.getByRole("menuitem", { name: "Connect to…" }).click();
    await page
      .getByRole("dialog", { name: "Connect to…" })
      .getByRole("button", { name: /Sticky note: Destination/ })
      .click();
    const confirmation = page.getByRole("img", { name: /Connector from Sticky note: Source/ });
    await expect(confirmation).toBeFocused();
    await page.keyboard.press(key);
    await page.screenshot({ path: info.outputPath(`connector-${key}.png`) });
    await expect(confirmation).toHaveCount(0);
    expect(await page.evaluate(() => window.__blancoTest!.snapshot().nodes.length)).toBe(2);
    expect(await page.evaluate(() => window.__blancoTest!.snapshot().edges.length)).toBe(
      key === "Delete" ? 0 : 1,
    );

    await expect(page.locator("[data-blanco-stage]")).toBeFocused();
  }
});

for (const shape of ["ellipse", "diamond"]) {
  test(`R5: editing the ${shape} label preserves its painted silhouette`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).click();
    await expect(saveState(page)).toHaveText("Saved locally");
    const id = await page.evaluate(
      ({ shape, fill }) => {
        const b = window.__blancoTest!;
        b.execute("core.node.create", {
          type: "core." + shape,
          pose: { x: 400, y: 240, w: 240, h: 160, r: 0 },
          props: { fill },
          texts: { label: "Plan" },
        });
        const id = b.selection()[0]!;
        b.execute("core.select.set", { ids: [] });
        return id;
      },
      { shape, fill: color["action.primary"] },
    );
    const b = await projectNode(page, id);
    const sample = async () => {
      const png = PNG.sync.read(
        await page.screenshot({ clip: { x: b.x, y: b.y, width: b.width, height: b.height } }),
      );
      const rgb = (x: number, y: number) =>
        png.data.subarray(4 * (y * png.width + x), 4 * (y * png.width + x) + 3).toString("hex");
      return [rgb(12, 12), rgb(120, 40)];
    };
    const before = [color["surface.canvas"], color["action.primary"]].map((value) =>
      value.slice(1),
    );
    await expect.poll(sample).toEqual(before);
    await page.mouse.dblclick(b.centerX, b.centerY);
    const field = page.getByRole("textbox", { name: "Edit text" });
    await expect(field).toBeFocused();
    await page.keyboard.insertText(" update");
    const lightInk = color["text.onPrimary"];
    const channels = [1, 3, 5].map((i) => parseInt(lightInk.slice(i, i + 2), 16));
    await expect(field).toHaveCSS("color", "rgb(" + channels.join(", ") + ")");
    await page.screenshot({ path: info.outputPath("shape-edit.png") });
    await expect.poll(sample).toEqual(before);
  });
}

test("R14: sticky edit surface covers the note and keeps its creator footer clear", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  const id = await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 420, y: 240 },
      texts: { body: "Ideas" },
      props: { color: "green" },
    });
    return b.selection()[0]!;
  });
  const b = await projectNode(page, id);
  await page.mouse.dblclick(b.centerX, b.centerY);
  const input = page.getByRole("textbox", { name: "Edit text" });
  await expect(input).toBeFocused();
  await page.screenshot({ path: info.outputPath("sticky-editor.png") });
  const editor = await input.boundingBox();
  expect(editor?.height).toBe(b.height);
  const footer = typography.metadata.size * typography.metadata.lineHeight;
  await expect(input).toHaveCSS("padding-bottom", String(size["sticky.padding"] + footer) + "px");
  const cleanStrip = async () => {
    const png = PNG.sync.read(
      await page.screenshot({
        clip: { x: b.x + 8, y: b.y + b.height - footer - 1, width: b.width - 16, height: 2 },
      }),
    );
    const ink = color["focus.ring"].slice(1);
    let count = 0;
    for (let i = 0; i < png.data.length; i += 4)
      if (png.data.subarray(i, i + 3).toString("hex") === ink) count++;
    return count;
  };
  await expect.poll(cleanStrip).toBe(0);
});

test.describe("phone section title", () => {
  test.use({ ...phoneViewport, hasTouch: true, isMobile: true });
  test("R8: typing immediately after placement replaces the entire section title", async ({
    page,
  }, info) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).tap();
    await expect(saveState(page)).toHaveText("Saved locally");
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Section", exact: true }).tap();
    await page.touchscreen.tap(195, 360);
    const field = page.getByRole("textbox", { name: "title", exact: true });
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("Untitled section");
    await page.screenshot({ path: info.outputPath("section-title.png") });
    await page.keyboard.type("Agenda");
    await page.getByRole("button", { name: "Done", exact: true }).tap();
    await expect
      .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]?.texts["title"]))
      .toBe("Agenda");
  });
});

test("R11: each armed desktop insert has a placement hint and crosshair, and Text paints a transient ghost", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  const stage = page.locator("[data-blanco-stage]");
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 100, y: 160, w: 100, h: 80, r: 0 },
    });
  });
  await stage.click({ position: { x: 380, y: 300 } });
  for (const key of ["t", "n", "r", "section"]) {
    if (key === "section") {
      await page
        .getByRole("toolbar", { name: "Board tools" })
        .getByRole("button", { name: "More", exact: true })
        .click();
      await page.getByRole("menuitem", { name: "Section", exact: true }).click();
    } else await page.keyboard.press(key);
    await page.mouse.move(300, 300);
    const clip = { x: 580, y: 378, width: 240, height: 44 };
    const pixels = async () => PNG.sync.read(await page.screenshot({ clip })).data;
    let empty: Buffer | undefined;
    if (key === "t")
      await expect
        .poll(async () => {
          empty = await pixels();
          return empty.length;
        })
        .toBe(clip.width * clip.height * 4);
    await page.mouse.move(700, 400);
    await page.screenshot({ path: info.outputPath("armed-" + key + ".png") });
    await expect.soft(page.getByText("Click or drag to place", { exact: true })).toBeVisible();
    await expect.soft(stage).toHaveCSS("cursor", "crosshair");
    if (empty)
      await expect.soft.poll(async () => Buffer.compare(await pixels(), empty!)).not.toBe(0);
    await page.keyboard.press("Escape");
    await expect(stage).not.toHaveCSS("cursor", "crosshair");
  }
  expect(await page.evaluate(() => window.__blancoTest!.snapshot().nodes.length)).toBe(1);
});
test.describe("phone insert feedback", () => {
  test.use({ ...phoneViewport, isMobile: true, hasTouch: true });
  test("R11: a tool armed from More presses its dock tile", async ({ page }, info) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).tap();
    await expect(saveState(page)).toHaveText("Saved locally");
    const more = page.getByRole("button", { name: "More", exact: true });
    for (const tool of ["Text", "Section"]) {
      await more.tap();
      await page
        .getByRole("dialog", { name: "More tools" })
        .getByRole("button", { name: tool, exact: true })
        .tap();
      await page.screenshot({ path: info.outputPath("phone-armed-" + tool + ".png") });
      await expect(more).toHaveAttribute("aria-pressed", "true");
    }
    await page.getByRole("button", { name: "Select", exact: true }).tap();
    await expect(more).toHaveAttribute("aria-pressed", "false");
  });
});

test.describe("phone Text touch slop", () => {
  test.use({ ...phoneViewport, isMobile: true, hasTouch: true });
  test("R17: twenty taps just outside a sticky place text; an inside tap edits the sticky", async ({
    page,
  }, info) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).tap();
    await expect(saveState(page)).toHaveText("Saved locally");
    const sticky = await page.evaluate(() => {
      const b = window.__blancoTest!;
      b.execute("core.node.create", {
        type: "core.sticky",
        pose: { x: 100, y: 230 },
        texts: { body: "Existing sticky" },
      });
      return b.selection()[0]!;
    });
    const results: string[] = [];
    for (let i = 0; i <= 20; i++) {
      await page.evaluate((id) => {
        const b = window.__blancoTest!;
        const extras = b.snapshot().nodes.filter((n) => n.id !== id);
        if (extras.length) b.execute("core.node.delete", { ids: extras.map((n) => n.id) });
        b.execute("core.view.set", { camera: { zoom: 1, offsetX: 0, offsetY: 0 }, selection: [] });
      }, sticky);
      await page.getByRole("button", { name: "More", exact: true }).tap();
      await page.getByRole("button", { name: "Text", exact: true }).tap();
      const box = await projectNode(page, sticky);
      const d = 1 + (i % 8);
      const positions = [
        [box.centerX, box.y + box.height + d],
        [box.x - d, box.centerY],
        [box.x + box.width + d, box.centerY],
        [box.centerX, box.y - d],
      ];
      const [x, y] = i === 20 ? [box.centerX, box.centerY] : positions[i % 4]!;
      await page.touchscreen.tap(x!, y!);
      const done = page.getByRole("button", { name: "Done", exact: true });
      await expect(done).toBeVisible();
      const selected = await page.evaluate(() => {
        const b = window.__blancoTest!;
        return b.snapshot().nodes.find((n) => n.id === b.selection()[0])?.type;
      });
      results.push(selected ?? "missing");
      if (i === 0) await page.screenshot({ path: info.outputPath("edge-tap.png") });
      await done.tap();
    }
    expect(results).toEqual([...Array<string>(20).fill("core.text"), "core.sticky"]);
  });
});

test("R6: Pen options occupy the dock until expanded and finished strokes stay unselected", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  const dock = page.getByRole("toolbar", { name: "Board tools" });
  const pen = dock.getByRole("button", { name: "Pen", exact: true });
  await pen.click();
  await page.mouse.move(340, 340);
  await page.mouse.down();
  await page.mouse.move(900, 460, { steps: 12 });
  await page.mouse.up();
  await page.screenshot({ path: info.outputPath("pen-docked.png") });
  await expect.soft.poll(() => page.evaluate(() => window.__blancoTest!.selection())).toEqual([]);
  await expect(pen).toHaveAttribute("aria-pressed", "true");
  const bar = await dock.boundingBox();
  const options = page.getByRole("region", { name: "Pen options" });
  const compact = await options.boundingBox();
  expect.soft(compact!.y).toBeGreaterThanOrEqual(bar!.y);
  expect.soft(compact!.y + compact!.height).toBeLessThanOrEqual(bar!.y + bar!.height);
  const expand = options.getByRole("button", { name: "Pen settings" });
  await expand.click();
  await options.getByRole("button", { name: "Thick" }).click();
  const thick = options.getByRole("button", { name: "Thick", exact: true });
  const medium = options.getByRole("button", { name: "Medium", exact: true });
  await expect(thick).toHaveAttribute("aria-pressed", "true");
  await expect(medium).toHaveAttribute("aria-pressed", "false");
  await expect(expand).toContainText("Thick");
  await page.mouse.move(340, 340);
  const channels = [1, 3, 5].map((i) => parseInt(color["action.primary"].slice(i, i + 2), 16));
  await expect(thick).toHaveCSS("background-color", "rgb(" + channels.join(", ") + ")");
  await expect(medium).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.screenshot({ path: info.outputPath("pen-expanded.png") });
  await options.getByRole("button", { name: "Blue" }).click();
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await page.mouse.click(450, 450);
  expect(
    await page.evaluate(() => window.__blancoTest!.snapshot().nodes.at(-1)?.props),
  ).toMatchObject({ width: 4, stroke: "pen.blue" });
  expect(await page.evaluate(() => window.__blancoTest!.selection())).toEqual([]);
});

test("R9: one inspector shows and edits shared fields of a mixed selection in one undo", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  const ids = await page.evaluate(() => {
    const b = window.__blancoTest!;
    for (const [i, colour] of ["green", "purple"].entries())
      b.execute("core.node.create", {
        type: "core.sticky",
        pose: { x: 180 + i * 350, y: 300 },
        props: { color: colour },
      });
    return b.snapshot().nodes.map((n) => n.id);
  });
  const first = await projectNode(page, ids[0]!);
  await page.mouse.click(first.centerX, first.centerY);
  await page.getByRole("button", { name: "Details", exact: true }).click();
  const inspector = page.locator(".blanco-desktop-inspector");
  const second = await projectNode(page, ids[1]!);
  await page.keyboard.down("Shift");
  await page.mouse.click(second.centerX, second.centerY);
  await page.keyboard.up("Shift");
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.selection().length)).toBe(2);
  await page.screenshot({ path: info.outputPath("mixed-inspector.png") });
  await expect(inspector.getByRole("button", { name: "Close inspector" })).toHaveCount(1);
  await expect(inspector.getByText("Colour", { exact: true })).toBeVisible();
  await expect(inspector.getByText("Lock", { exact: true })).toBeVisible();
  await expect(inspector.getByText(/^(Body|FillOpacity)$/)).toHaveCount(0);
  await expect(inspector.getByText("Mixed", { exact: true }).first()).toBeVisible();
  await inspector.getByRole("button", { name: "Yellow", exact: true }).click();
  const colours = () =>
    page.evaluate(() => window.__blancoTest!.snapshot().nodes.map((n) => n.props["color"]));
  await expect.poll(colours).toEqual(["yellow", "yellow"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(colours).toEqual(["green", "purple"]);
});

test("P14: Stroke None is visibly distinct from White and inspector field labels share a style", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 220, y: 240, w: 240, h: 160, r: 0 },
      texts: { label: "Review" },
    });
  });
  await page.getByRole("button", { name: "Details", exact: true }).click();
  const inspector = page.locator(".blanco-desktop-inspector");
  const stroke = inspector.getByRole("group", { name: "stroke colour" });
  const none = stroke.getByRole("button", { name: "None", exact: true });
  await none.click();
  await page.screenshot({ path: info.outputPath("stroke-none.png") });
  await expect
    .soft(none.locator(".blanco-color-circle"))
    .toHaveCSS("background-image", /linear-gradient/);
  await expect(
    stroke.getByRole("button", { name: "White", exact: true }).locator(".blanco-color-circle"),
  ).toHaveCSS("background-image", "none");
  const styles = await Promise.all(
    ["Label", "Fill", "Stroke", "Pattern", "Opacity", "Other colours"].map((label) =>
      inspector
        .getByText(label, { exact: true })
        .first()
        .evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.fontSize, s.fontWeight, s.lineHeight, s.color].join(" ");
        }),
    ),
  );
  expect(new Set(styles).size).toBe(1);
});

for (const phone of [false, true]) {
  test.describe(phone ? "phone outline" : "desktop outline", () => {
    test.use(
      phone
        ? { ...phoneViewport, isMobile: true, hasTouch: true }
        : { viewport: { width: 1440, height: 900 } },
    );
    test("P17: Move to frame is discoverable on the outline row", async ({ page }, info) => {
      await page.goto("/");
      await page.getByRole("button", { name: "Blank board" }).click();
      await expect(saveState(page)).toHaveText("Saved locally");
      await page.evaluate(() => {
        const b = window.__blancoTest!;
        b.execute("core.node.create", {
          type: "core.section",
          exact: true,
          pose: { x: 400, y: 200, w: 300, h: 200, r: 0 },
          texts: { title: "Actions" },
        });
        b.execute("core.node.create", {
          type: "core.rect",
          pose: { x: 60, y: 240, w: 80, h: 80, r: 0 },
        });
      });
      await page.getByRole("button", { name: "Board outline", exact: true }).click();
      const move = page.getByRole("button", { name: "Move Rectangle to frame" });
      if (phone) {
        await page.screenshot({ path: info.outputPath("outline-move.png") });
        await expect(move.getByText("Move to frame", { exact: true })).toBeVisible();
        await move.tap();
      } else {
        await move.hover();
        await expect.soft(page.getByRole("tooltip", { name: "Move to frame" })).toBeVisible();
        await page.screenshot({ path: info.outputPath("outline-move.png") });
        await expect(move).not.toHaveAttribute("title", /.+/);
        await move.click();
      }
      await page.getByRole("menuitem", { name: /Actions/ }).click();
      await expect
        .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes[1]?.parentId))
        .toBe(await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]?.id));
    });
  });
}

test("P9: narrow seed-39 shapes export the same bare initials the canvas paints", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  await page.evaluate(() => {
    ["board layout", "canvas review", "diagram frame", "object layout"].forEach((label, i) => {
      window.__blancoTest!.execute("core.node.create", {
        type: "core.rect",
        exact: true,
        pose: { x: 240 + i * 75, y: 280, w: 46, h: 58, r: 0 },
        texts: { label },
      });
    });
  });
  await page.keyboard.press("Escape");
  const painted = () =>
    page.evaluate(() => {
      const konva = (
        window as Window & {
          Konva?: { stages: { find(selector: string): { textArr: { text: string }[] }[] }[] };
        }
      ).Konva;
      return konva?.stages
        .flatMap((s) => s.find("Text"))
        .flatMap((t) => t.textArr.map((line) => line.text));
    });
  await expect.poll(painted).toEqual(expect.arrayContaining(["b", "c", "d", "o"]));
  await page.screenshot({ path: info.outputPath("seed-39-initials.png") });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "SVG", exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const path = await (await downloaded).path();
  if (!path) throw new Error("Missing SVG download");
  const svg = await readFile(path, "utf8");
  for (const initial of ["b", "c", "d", "o"]) expect(svg).toContain(">" + initial + "</text>");
});

test("R12: Export remembers choices across scopes for this editor and closes on download", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", {
      type: "core.section",
      pose: { x: 120, y: 160, w: 260, h: 220, r: 0 },
      texts: { title: "Ideas" },
    });
  });
  const open = () => page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Export" });
  const background = dialog.getByRole("switch", { name: "Transparent background" });
  for (const scope of ["Selection", "Section", "Whole board"]) {
    await open();
    if (scope === "Selection") {
      await page.screenshot({ path: info.outputPath("export-choices.png") });
      await expect.soft(background).not.toBeChecked();
      if (!(await background.isChecked())) await background.click();
      await dialog.getByRole("button", { name: "1×", exact: true }).click();
    } else {
      await expect.soft(background).toBeChecked();
      await expect
        .soft(dialog.getByRole("button", { name: "1×", exact: true }))
        .toHaveAttribute("aria-pressed", "true");
    }
    await dialog.getByRole("button", { name: scope, exact: true }).click();
    const started = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Download", exact: true }).click();
    await started;
    await expect(dialog).toHaveCount(0);
  }
  await page.reload();
  await open();
  await expect(background).not.toBeChecked();
  await expect(dialog.getByRole("button", { name: "2×", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test.describe("phone R15", () => {
  test.use({ ...phoneViewport, hasTouch: true, isMobile: true });
  test("R15: phone More Fit clears the header after dismissing its sheet", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).tap();
    await expect(saveState(page)).toHaveText("Saved locally");
    const id = await page.evaluate(() => {
      const b = window.__blancoTest!;
      b.execute("core.node.create", {
        type: "core.section",
        exact: true,
        pose: { x: 60, y: 160, w: 220, h: 800, r: 0 },
        texts: { title: "Workshop agenda" },
      });
      return b.selection()[0]!;
    });
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Fit board", exact: true }).tap();
    await waitForCameraSettled(page);
    const header = (await page.locator("header.blanco-header").boundingBox())!;
    const titleHeight =
      size["frame.titleGap"] + typography.frameTitle.size * typography.frameTitle.lineHeight;
    await expect
      .poll(async () => (await projectNode(page, id)).y - titleHeight - header.y - header.height)
      .toBeGreaterThanOrEqual(size.space["4"]);
    await page.evaluate((sectionId) => {
      const board = window.__blancoTest!;
      board.execute("core.node.delete", { ids: [sectionId] });
      // The node is valid, but centring it at 400% exceeds the camera's coordinate range.
      board.execute("core.node.create", {
        type: "core.rect",
        exact: true,
        pose: { x: 500_000_000_000, y: 0, w: 40, h: 40, r: 0 },
      });
    }, id);
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Fit board", exact: true }).tap();
    await expect(page.getByLabel("Phone board feedback")).toContainText(
      "Fit exceeds the camera domain",
    );
  });
});

test("R15: section title stays clear of its selection bar and Fit leaves both below the header", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  const id = await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", {
      type: "core.section",
      exact: true,
      pose: { x: 360, y: 260, w: 360, h: 490, r: 0 },
      texts: { title: "Workshop agenda" },
    });
    const id = b.selection()[0]!;
    b.execute("core.view.set", { selection: [], camera: { offsetX: 0, offsetY: 0, zoom: 1 } });
    return id;
  });
  const box = await projectNode(page, id);
  await page.mouse.click(box.x + 20, box.y - 12);
  const bar = page.getByRole("toolbar", { name: "Selection style" });
  await expect(bar).toBeVisible();
  const titleHeight =
    size["frame.titleGap"] + typography.frameTitle.size * typography.frameTitle.lineHeight;
  const separated = async () => {
    const frame = await projectNode(page, id),
      b = await bar.boundingBox();
    return b !== null && (b.y + b.height <= frame.y - titleHeight || b.y >= frame.y + frame.height);
  };
  await page.screenshot({ path: info.outputPath("section-selection.png") });
  await expect.soft.poll(separated).toBe(true);
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await page.getByRole("menuitem", { name: "Fit board" }).click();
  await waitForCameraSettled(page);
  const header = (await page.locator("header.blanco-header").boundingBox())!;
  await page.screenshot({ path: info.outputPath("section-fit.png") });
  await expect
    .poll(async () => (await projectNode(page, id)).y - titleHeight - header.y - header.height)
    .toBeGreaterThanOrEqual(size.space["4"]);
  await expect.poll(separated).toBe(true);
});

test.describe("R16", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).click();
    await expect(saveState(page)).toHaveText("Saved locally");
  });
  test("modified zero resets zoom and the shortcut sheet marks the scrollable edge", async ({
    page,
  }, info) => {
    const stage = page.locator("[data-blanco-stage]");
    await stage.click({ position: { x: 330, y: 290 } });
    for (const key of ["Control+0", "Meta+0"]) {
      await page.keyboard.press("+");
      await page.keyboard.press(key);
      await expect.soft.poll(() => page.evaluate(() => window.__blancoTest!.camera().zoom)).toBe(1);
    }
    await page.keyboard.press("?");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    const scroll = dialog;
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: info.outputPath("shortcut-scroll.png") });
    await expect.soft(dialog.getByText(/Ctrl\/Cmd\+0/u)).toBeVisible();
    await expect.soft(scroll).toHaveCSS("mask-image", /linear-gradient/);
    const top = await scroll.evaluate((el) => getComputedStyle(el).maskImage);
    await scroll.hover();
    await page.mouse.wheel(0, 3000);
    await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await expect(scroll).not.toHaveCSS("mask-image", top);
  });
  test("Duplicate offsets the copy diagonally and Cancel is separated from connector targets", async ({
    page,
  }, info) => {
    const id = await page.evaluate(() => {
      const b = window.__blancoTest!;
      b.execute("core.node.create", {
        type: "core.rect",
        exact: true,
        pose: { x: 350, y: 280, w: 120, h: 100, r: 0 },
      });
      return b.selection()[0]!;
    });
    const box = await projectNode(page, id);
    await page.mouse.click(box.centerX, box.centerY);
    await page.keyboard.press("ControlOrMeta+d");
    const poses = await page.evaluate(() =>
      window.__blancoTest!.snapshot().nodes.map((n) => n.pose),
    );
    expect(poses).toHaveLength(2);
    expect.soft(poses[1]).toMatchObject({ x: poses[0]!.x + 16, y: poses[0]!.y + 16 });
    await page.getByRole("button", { name: "Selection actions" }).click();
    await page.getByRole("menuitem", { name: "Connect to…" }).click();
    const d = page.getByRole("dialog", { name: "Connect to…" });
    const cancel = d.getByRole("button", { name: "Cancel" }),
      target = d.locator("[data-blanco-connect-target]").last();
    const t = (await target.boundingBox())!,
      c = (await cancel.boundingBox())!;
    await page.screenshot({ path: info.outputPath("connector-cancel.png") });
    expect.soft(c.y - (t.y + t.height)).toBeGreaterThanOrEqual(size.space["2"]);
    await expect(cancel).toHaveAttribute("data-variant", "secondary");
    await cancel.click();
    await expect(d).toBeHidden();
    expect(await page.evaluate(() => window.__blancoTest!.snapshot().edges)).toHaveLength(0);
  });
});
