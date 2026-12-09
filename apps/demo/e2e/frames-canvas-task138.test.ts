import { expect, test, type Page } from "@playwright/test";
import { color } from "@blanco/theme";
import { readFile } from "node:fs/promises";
import { PNG } from "pngjs";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });

async function frame(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.evaluate(() => {
    const board = window.__blancoTest!;
    board.execute("core.node.create", {
      type: "core.section",
      pose: { x: 400, y: 300, w: 480, h: 320, r: 0 },
      texts: { title: "Planning notes" },
    });
    board.execute("core.view.set", { camera: { zoom: 1, offsetX: 0, offsetY: 0 }, selection: [] });
  });
  const stage = await page.locator(".konvajs-content").boundingBox();
  if (!stage) throw new Error("Missing canvas");
  const pose = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.pose);
  return { x: stage.x + pose.x, y: stage.y + pose.y };
}

async function titleInk(page: Page, point: { x: number; y: number }, ink: string) {
  const png = PNG.sync.read(
    await page.screenshot({
      clip: {
        x: point.x,
        y: point.y - 24,
        width: 110,
        height: 18,
      },
    }),
  );
  const rgb = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16));
  let count = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    if (rgb.every((c, channel) => Math.abs(c - png.data[i + channel]!) <= 6)) count++;
  }
  return count;
}

test("P6: a sticky above the frame covers its title", async ({ page }) => {
  const point = await frame(page);
  await expect.poll(() => titleInk(page, point, color["text.secondary"])).toBeGreaterThan(4);
  await page.mouse.click(point.x - 100, point.y);
  await page.keyboard.press("n");
  await page.mouse.click(point.x + 50, point.y - 12);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes.length))
    .toBe(2);
  await page.keyboard.press("Escape");
  await page.mouse.click(point.x - 100, point.y);
  await expect.poll(() => titleInk(page, point, color["text.secondary"])).toBe(0);
  await page.screenshot({ path: test.info().outputPath("title-order.png") });
});

test("P6: hovering the frame title changes its ink until the pointer leaves", async ({ page }) => {
  const point = await frame(page);
  await page.mouse.move(point.x + 12, point.y - 12);
  await expect.poll(() => titleInk(page, point, color["text.primary"])).toBeGreaterThan(4);
  await page.screenshot({ path: test.info().outputPath("title-hover.png") });
  await page.mouse.move(point.x + 120, point.y + 100);
  await expect.poll(() => titleInk(page, point, color["text.primary"])).toBeGreaterThan(4);
  await page.mouse.move(1, 1);
  await expect.poll(() => titleInk(page, point, color["text.secondary"])).toBeGreaterThan(4);
});

test("P6: dragging ten units inside an empty top edge marquees objects and leaves the frame still", async ({
  page,
}) => {
  const point = await frame(page);
  await page.evaluate(() => {
    const board = window.__blancoTest!;
    const base = board.snapshot().nodes[0]!.pose;
    board.execute("core.node.create", {
      type: "core.rect",
      pose: { x: base.x + 90, y: base.y + 70, w: 50, h: 40, r: 0 },
    });
    board.execute("core.select.set", { ids: [] });
  });
  const original = await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.pose);
  await page.mouse.move(point.x + 32, point.y + 10);
  await page.mouse.down();
  await page.mouse.move(point.x + 210, point.y + 150, { steps: 10 });
  await page.screenshot({ path: test.info().outputPath("frame-marquee.png") });
  await page.mouse.up();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const board = window.__blancoTest!;
        return board
          .snapshot()
          .nodes.filter((n) => board.selection().includes(n.id))
          .map((n) => n.type);
      }),
    )
    .toEqual(["core.rect"]);
  expect(await page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]!.pose)).toEqual(
    original,
  );
});

test("Screenshot 133: a frame pasted at the pointer paints its own title above its top edge", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const point = await frame(page);
  await page.mouse.click(point.x + 18, point.y - 12);
  await page.keyboard.press("ControlOrMeta+c");
  await page.mouse.move(point.x + 670, point.y + 180);
  await page.keyboard.press("ControlOrMeta+v");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes.length))
    .toBe(2);
  const copy = await page.evaluate(() => {
    const board = window.__blancoTest!;
    const selected = board.snapshot().nodes.find((n) => board.selection().includes(n.id));
    const stage = document.querySelector(".konvajs-content")!.getBoundingClientRect();
    if (selected?.type !== "core.section") throw new Error("Paste did not select a copied frame");
    const camera = board.camera();
    return {
      title: selected.texts["title"],
      x: stage.x + camera.offsetX + selected.pose.x * camera.zoom,
      y: stage.y + camera.offsetY + selected.pose.y * camera.zoom,
    };
  });
  expect(copy.title).toBe("Planning notes");
  await expect.poll(() => titleInk(page, copy, color["action.primary"])).toBeGreaterThan(4);
  await page.screenshot({ path: test.info().outputPath("pasted-frame.png") });
});

test("P9: downloaded shape label ends at the same ellipsis as the visible canvas label", async ({
  page,
}) => {
  await frame(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 270, y: 250, w: 138, h: 58, r: 0 },
      texts: { label: "Visible words followed by several invisible lines" },
    });
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 510, y: 310, w: 160, h: 160, r: 0 },
      texts: { body: "Growing sticky " + "wraps onto another line ".repeat(12) + "last word" },
    });
  });
  const painted = (prefix: string) =>
    page.evaluate((start) => {
      const k = (
        window as Window & {
          Konva?: { stages: { find(selector: string): { text(): string }[] }[] };
        }
      ).Konva;
      return k?.stages
        .flatMap((s) => s.find("Text"))
        .map((t) => t.text())
        .find((s) => s.startsWith(start));
    }, prefix);
  await expect.poll(() => painted("Visible")).toMatch(/…$/u);
  await page.screenshot({ path: test.info().outputPath("label-crop.png") });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page
    .getByRole("group", { name: "Export format" })
    .getByRole("button", { name: "SVG", exact: true })
    .click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const path = await (await download).path();
  if (!path) throw new Error("Missing SVG download");
  const svg = await readFile(path, "utf8");
  expect(svg).toContain(">" + String(await painted("Visible")) + "<");
  const sticky = await painted("Growing");
  expect(sticky).toMatch(/last word$/u);
  const exported = await page.context().newPage();
  await exported.goto("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
  const lines = exported.locator("text").filter({ hasText: "Growing" }).locator("tspan");
  expect(await lines.allTextContents()).toEqual(sticky?.split("\n"));
  await exported.screenshot({ path: test.info().outputPath("export-crop.png") });
  expect(svg).not.toContain("invisible");
});

test("P13: opening the shape editor keeps the painted label centred in both axes", async ({
  page,
}) => {
  const point = await frame(page);
  await page.evaluate(() => {
    const board = window.__blancoTest!;
    const f = board.snapshot().nodes[0]!;
    board.execute("core.node.create", {
      type: "core.rect",
      pose: { x: f.pose.x + 60, y: f.pose.y + 40, w: 240, h: 144, r: 0 },
      texts: { label: "Centre" },
    });
    board.execute("core.select.set", { ids: [] });
  });
  const box = { x: point.x + 60, y: point.y + 40, width: 240, height: 144 };
  const centreOfInk = async () => {
    const png = PNG.sync.read(await page.screenshot({ clip: box, caret: "hide" }));
    const pixels = [];
    for (let y = 5; y < png.height - 5; y++)
      for (let x = 5; x < png.width - 5; x++) {
        const i = (y * png.width + x) * 4;
        if (png.data[i]! < 70 && png.data[i + 1]! < 70 && png.data[i + 2]! < 80)
          pixels.push({ x, y });
      }
    if (!pixels.length) return null;
    const xs = pixels.map((p) => p.x),
      ys = pixels.map((p) => p.y);
    return {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
    };
  };
  await expect
    .poll(centreOfInk)
    .toMatchObject({ x: expect.closeTo(120, -1), y: expect.closeTo(72, -1) });
  await page.mouse.dblclick(box.x + 120, box.y + 72);
  const field = page.getByRole("textbox", { name: "Edit text" });
  await expect(field).toBeFocused();
  await field.press("End");
  await expect
    .poll(centreOfInk)
    .toMatchObject({ x: expect.closeTo(120, -1), y: expect.closeTo(72, -1) });
  await page.screenshot({ path: test.info().outputPath("shape-label-editor.png") });
});

test("P15: Connect to lists targets at the start and leaves room for a visible arrow between touching notes", async ({
  page,
}) => {
  const point = await frame(page);
  await page.evaluate(() => {
    const board = window.__blancoTest!,
      base = board.snapshot().nodes[0]!.pose;
    for (const [index, body] of ["Source", "Destination"].entries()) {
      board.execute("core.node.create", {
        type: "core.sticky",
        pose: { x: base.x + index * 160, y: base.y + 40, w: 160, h: 160, r: 0 },
        texts: { body },
      });
    }
    board.execute("core.select.set", { ids: [] });
  });
  await page.mouse.click(point.x + 75, point.y + 100);
  await page.getByRole("button", { name: "Selection actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Connect to…" }).click();
  const target = page
    .getByRole("dialog", { name: "Connect to…" })
    .getByRole("button", { name: /Destination/u });
  await expect.soft
    .poll(() =>
      target.evaluate((button) => {
        const range = document.createRange();
        range.selectNodeContents(button);
        const expected =
          button.getBoundingClientRect().left +
          button.clientLeft +
          parseFloat(getComputedStyle(button).paddingLeft);
        return Math.abs(range.getBoundingClientRect().left - expected);
      }),
    )
    .toBeLessThan(2);
  await target.click();
  const length = () =>
    page.evaluate(() => {
      const e = window.__blancoTest!.snapshot().edges[0];
      if (e?.a.kind !== "bound" || e.b.kind !== "bound") return 0;
      return (
        Math.hypot(e.a.fallback.x - e.b.fallback.x, e.a.fallback.y - e.b.fallback.y) *
        window.__blancoTest!.camera().zoom
      );
    });
  await expect.poll(length).toBeGreaterThanOrEqual(24);
  await page.screenshot({ path: test.info().outputPath("touching-connector.png") });
});

test.describe("390px phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("M10: fallback Fit keeps a shape label and sticky body at the same readable detail", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).tap();
    await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
    await page.evaluate(() => {
      const board = window.__blancoTest!;
      board.execute("core.node.create", {
        type: "core.sticky",
        pose: { x: 2000, y: 300, w: 180, h: 100, r: 0 },
        texts: { body: "Sticky readable" },
      });
      board.execute("core.node.create", {
        type: "core.rect",
        pose: { x: 2920, y: 300, w: 160, h: 100, r: 0 },
        texts: { label: "Shape readable" },
      });
    });
    await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
    await page.reload();
    const scale = () => page.evaluate(() => window.__blancoTest?.camera().zoom);
    await expect.poll(scale).toBeLessThan(0.4);
    await expect.poll(scale).toBeGreaterThanOrEqual(0.25);
    const drawn = () =>
      page.evaluate(() => {
        const k = (
          window as Window & {
            Konva?: { stages: { find(selector: string): { text(): string }[] }[] };
          }
        ).Konva;
        return k?.stages.flatMap((s) => s.find("Text")).map((n) => n.text());
      });
    await expect.poll(drawn).toContain("Sticky readable");
    await page.screenshot({ path: test.info().outputPath("phone-fit.png") });
    await expect.poll(drawn).toContain("Shape readable");
  });
});
