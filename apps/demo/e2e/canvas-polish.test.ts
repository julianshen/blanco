import { writeNativeFile } from "@blanco/export";
import { color, size } from "@blanco/theme";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

interface Pose {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly r: number;
}

interface Node {
  readonly id: string;
  readonly type: string;
  readonly pose: Pose;
  readonly parentId: string | null;
}

const state = (page: Page) =>
  page.evaluate(() => ({
    scene: window.__blancoTest!.snapshot(),
    camera: window.__blancoTest!.camera(),
    selection: [...window.__blancoTest!.selection()],
  }));

const camera = (page: Page) => page.evaluate(() => window.__blancoTest!.camera());

const node = async (page: Page, type: string): Promise<Node> => {
  const scene = (await state(page)).scene;
  const found = scene.nodes.find((item) => item.type === type);
  if (!found) throw new Error(`Missing ${type}`);
  return found;
};

const toScreen = (
  view: { zoom: number; offsetX: number; offsetY: number },
  p: { readonly x: number; readonly y: number },
): { x: number; y: number } => ({
  x: p.x * view.zoom + view.offsetX,
  y: p.y * view.zoom + view.offsetY,
});

async function blank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

async function setCamera(page: Page, zoom: number, selection: readonly string[]): Promise<void> {
  await page.evaluate(
    ({ zoom, selection }) => {
      window.__blancoTest!.execute(
        "core.view.set",
        { camera: { zoom, offsetX: 0, offsetY: 0 }, selection: [...selection] },
        "host",
      );
    },
    { zoom, selection },
  );
  await expect.poll(async () => (await camera(page)).zoom).toBe(zoom);
}

async function sample(page: Page, layer: number, x: number, y: number): Promise<readonly number[]> {
  return page.evaluate(
    ({ layer, x, y }) => {
      const canvases = [...document.querySelectorAll<HTMLCanvasElement>(".konvajs-content canvas")];
      const canvas = canvases[layer];
      if (!canvas) throw new Error(`Missing canvas ${String(layer)}`);
      const rect = canvas.getBoundingClientRect();
      const dpr = canvas.width / rect.width;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Missing 2d context");
      return [
        ...context.getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data,
      ] as number[];
    },
    { layer, x, y },
  );
}

async function countInk(
  page: Page,
  layer: number,
  rect: { x: number; y: number; w: number; h: number },
): Promise<number> {
  return page.evaluate(
    ({ layer, rect }) => {
      const canvases = [...document.querySelectorAll<HTMLCanvasElement>(".konvajs-content canvas")];
      const canvas = canvases[layer];
      if (!canvas) throw new Error(`Missing canvas ${String(layer)}`);
      const bounds = canvas.getBoundingClientRect();
      const dpr = canvas.width / bounds.width;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Missing 2d context");
      const left = Math.max(0, Math.round(rect.x * dpr));
      const top = Math.max(0, Math.round(rect.y * dpr));
      const data = context.getImageData(
        left,
        top,
        Math.round(rect.w * dpr),
        Math.round(rect.h * dpr),
      ).data;
      let count = 0;
      for (let index = 3; index < data.length; index += 4) if (data[index]! > 40) count++;
      return count;
    },
    { layer, rect },
  );
}

async function countLabelPixels(
  page: Page,
  channel: 0 | 255,
  rect: { x: number; y: number; w: number; h: number },
): Promise<number> {
  return page.evaluate(
    ({ rect, channel }) => {
      const canvas = document.querySelector<HTMLCanvasElement>(".konvajs-content canvas");
      if (!canvas) throw new Error("Missing canvas");
      const bounds = canvas.getBoundingClientRect();
      const dpr = canvas.width / bounds.width;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Missing 2d context");
      const data = context.getImageData(
        Math.max(0, Math.round(rect.x * dpr)),
        Math.max(0, Math.round(rect.y * dpr)),
        Math.round(rect.w * dpr),
        Math.round(rect.h * dpr),
      ).data;
      let count = 0;
      for (let index = 0; index < data.length; index += 4)
        if (
          data[index + 3] === 255 &&
          [0, 1, 2].every((offset) => Math.abs(data[index + offset]! - channel) < 10)
        )
          count++;
      return count;
    },
    { rect, channel },
  );
}

test("guideline v2 §3.3: a frame is a panel with its title outside the frame", async ({ page }) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute(
      "core.node.create",
      {
        type: "core.section",
        pose: { x: 220, y: 240, w: 400, h: 300, r: 0 },
        texts: { title: "Outside" },
      },
      "host",
    );
  });
  const section = await node(page, "core.section");
  await setCamera(page, 1, []);

  await expect
    .poll(async () => (await sample(page, 0, section.pose.x + 60, section.pose.y + 120))[3])
    .toBe(255);
  await expect
    .poll(async () =>
      (await sample(page, 0, section.pose.x + 60, section.pose.y + 120)).slice(0, 3),
    )
    .toEqual([255, 255, 255]);

  await expect
    .poll(() =>
      countInk(page, 1, {
        x: section.pose.x,
        y: section.pose.y - 24,
        w: section.pose.w,
        h: 18,
      }),
    )
    .toBeGreaterThan(40);
  await expect
    .poll(() =>
      countInk(page, 1, {
        x: section.pose.x,
        y: section.pose.y,
        w: section.pose.w,
        h: 32,
      }),
    )
    .toBe(0);
});

test("guideline v2 §3.3: the frame title editor opens outside at 13/18", async ({ page }) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute(
      "core.node.create",
      {
        type: "core.section",
        pose: { x: 220, y: 240, w: 400, h: 300, r: 0 },
        texts: { title: "Ideas" },
      },
      "host",
    );
  });
  const section = await node(page, "core.section");
  await setCamera(page, 1, [section.id]);
  await page.mouse.dblclick(section.pose.x + 80, section.pose.y + 12);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeFocused();
  const box = await editor.boundingBox();
  if (!box) throw new Error("Missing editor");
  expect(Math.abs(box.y - (section.pose.y - 24))).toBeLessThanOrEqual(1);
  expect(Math.abs(box.height - 18)).toBeLessThanOrEqual(1);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Renamed");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await state(page)).scene.nodes[0]!.texts["title"]).toBe("Renamed");
});

test("guideline v2 §3.1: a yellow sticky has a resting shadow and no edge stroke", async ({
  page,
}) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute(
      "core.node.create",
      { type: "core.sticky", pose: { x: 320, y: 220, w: 160, h: 160 }, texts: { body: "Paper" } },
      "host",
    );
  });
  const sticky = await node(page, "core.sticky");
  await setCamera(page, 1, []);

  await expect
    .poll(
      async () => (await sample(page, 0, sticky.pose.x + 80, sticky.pose.y + sticky.pose.h + 2))[3],
    )
    .toBeGreaterThan(5);
  await expect
    .poll(async () => (await sample(page, 0, sticky.pose.x + 3, sticky.pose.y + 80)).slice(0, 3))
    .toEqual([255, 240, 179]);
  await expect
    .poll(async () => (await sample(page, 0, sticky.pose.x, sticky.pose.y + 80))[2])
    .toBeLessThan(220);
});

test("guideline v2 §3.3: selection draws purple flanks with white halos at 50/100/200%", async ({
  page,
}) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute(
      "core.node.create",
      { type: "core.rect", pose: { x: 300, y: 220, w: 200, h: 120, r: 0 } },
      "host",
    );
  });
  const rect = await node(page, "core.rect");
  for (const zoom of [0.5, 1, 2]) {
    await setCamera(page, zoom, [rect.id]);
    const at = toScreen(
      { zoom, offsetX: 0, offsetY: 0 },
      { x: rect.pose.x + rect.pose.w / 4, y: rect.pose.y },
    );
    await expect.poll(async () => (await sample(page, 1, at.x, at.y - 2))[2]).toBeGreaterThan(150);
    await expect.poll(async () => (await sample(page, 1, at.x, at.y - 2))[0]).toBeGreaterThan(80);
    await expect.poll(async () => (await sample(page, 1, at.x, at.y - 2))[1]).toBeLessThan(130);
    await expect.poll(() => sample(page, 1, at.x, at.y - 4)).toEqual([255, 255, 255, 255]);
  }
});

test("guideline v2 §3.5: a sticky exposes corners and rotate, not edge handles", async ({
  page,
}) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute(
      "core.node.create",
      { type: "core.sticky", pose: { x: 300, y: 220, w: 160, h: 160 }, texts: { body: "Handles" } },
      "host",
    );
  });
  const sticky = await node(page, "core.sticky");
  await setCamera(page, 1, [sticky.id]);
  await page.mouse.move(sticky.pose.x + sticky.pose.w, sticky.pose.y + sticky.pose.h / 2);
  await page.mouse.down();
  await page.mouse.move(sticky.pose.x + sticky.pose.w + 60, sticky.pose.y + sticky.pose.h / 2, {
    steps: 4,
  });
  await page.mouse.up();
  const after = await node(page, "core.sticky");
  expect(after.pose.w).toBe(sticky.pose.w);
  expect(after.pose.x).toBeGreaterThan(sticky.pose.x);
});

test("guideline v2 §3.5: a sub-24 px selection only offers the bottom-right handle", async ({
  page,
}) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute(
      "core.node.create",
      { type: "core.rect", pose: { x: 400, y: 300, w: 20, h: 20, r: 0 } },
      "host",
    );
  });
  const rect = await node(page, "core.rect");
  await setCamera(page, 1, [rect.id]);
  await page.mouse.move(rect.pose.x, rect.pose.y);
  await page.mouse.down();
  await page.mouse.move(rect.pose.x - 60, rect.pose.y - 60, { steps: 4 });
  await page.mouse.up();
  const after = await node(page, "core.rect");
  expect(after.pose.w).toBe(rect.pose.w);
  expect(after.pose.h).toBe(rect.pose.h);
});

test("TASK-131: sections cannot rotate and a loaded rotated frame still renders", async ({
  page,
}) => {
  const file = writeNativeFile(
    {
      format: "blanco",
      version: 1,
      id: "legacy",
      title: "Legacy frame",
      edges: [],
      assets: [],
      nodes: [
        {
          id: "section",
          type: "core.section",
          v: 1,
          parentId: null,
          order: "a",
          pose: { x: 200, y: 220, w: 400, h: 300, r: 0.5 },
          props: {},
          texts: { title: "Fixed" },
          assetIds: [],
        },
      ],
    },
    new Map(),
  );
  if (!file.ok) throw new Error(file.problem.message);
  await page.goto("/");
  await page.getByLabel("Import file").setInputFiles({
    name: "legacy.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(file.value),
  });
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const section = await node(page, "core.section");
  await setCamera(page, 1, [section.id]);
  const writes = await page.evaluate(() => window.__blancoTest!.writes());
  const { x, y, w, h, r } = section.pose;
  const centre = { x: x + w / 2, y: y + h / 2 };
  await expect.poll(async () => (await sample(page, 0, centre.x, centre.y))[3]).toBe(255);
  const belowCentre = (offset: number) => ({
    x: centre.x - Math.sin(r) * (h / 2 + offset),
    y: centre.y + Math.cos(r) * (h / 2 + offset),
  });
  const bottom = belowCentre(0);
  await expect.poll(async () => (await sample(page, 1, bottom.x, bottom.y))[3]).toBe(255);
  const rotate = belowCentre(size["handle.rotateGap"]);
  await expect.poll(async () => (await sample(page, 1, rotate.x, rotate.y))[3]).toBe(0);
  // Start on the far half of the hypothetical handle, outside the frame border hit band.
  const dragStart = belowCentre(size["handle.rotateGap"] + size["selection.handle"] / 2);
  await page.mouse.move(dragStart.x, dragStart.y);
  await page.mouse.down();
  await page.mouse.move(centre.x + 200, centre.y, { steps: 6 });
  await page.mouse.up();
  const unchanged = await node(page, "core.section");
  expect(unchanged.pose.r).toBe(0.5);
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.writes())).toBe(writes);
});

test("TASK-131: dragging an object over a section shows a themed drop target and clears it", async ({
  page,
}) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute(
      "core.node.create",
      {
        type: "core.section",
        pose: { x: 420, y: 260, w: 420, h: 300, r: 0 },
        texts: { title: "Drop" },
      },
      "host",
    );
    window.__blancoTest!.execute(
      "core.node.create",
      {
        type: "core.sticky",
        pose: { x: 110, y: 300, w: 140, h: 140, r: 0 },
        texts: { body: "Move" },
      },
      "host",
    );
  });
  const section = await node(page, "core.section");
  const sticky = await node(page, "core.sticky");
  await setCamera(page, 1, []);
  const inside = { x: section.pose.x + 330, y: section.pose.y + 230 };
  const outside = { x: section.pose.x - 80, y: section.pose.y + 230 };
  const probe = { x: section.pose.x + 40, y: section.pose.y + 40 };
  await expect.poll(async () => (await sample(page, 1, probe.x, probe.y))[3]).toBe(0);
  await page.mouse.move(sticky.pose.x + sticky.pose.w / 2, sticky.pose.y + sticky.pose.h / 2);
  await page.mouse.down();
  await page.mouse.move(inside.x, inside.y, { steps: 8 });
  await expect.poll(async () => (await sample(page, 1, probe.x, probe.y))[3]).toBeGreaterThan(20);
  await expect
    .poll(async () => {
      const [red = 0, , blue = 0] = await sample(page, 1, probe.x, probe.y);
      return red > 200 && blue > red;
    })
    .toBe(true);
  await page.mouse.move(outside.x, outside.y, { steps: 6 });
  await expect.poll(async () => (await sample(page, 1, probe.x, probe.y))[3]).toBe(0);
  await page.mouse.move(inside.x, inside.y, { steps: 6 });
  await expect.poll(async () => (await sample(page, 1, probe.x, probe.y))[3]).toBeGreaterThan(20);
  await page.mouse.up();
  await expect.poll(async () => (await node(page, "core.sticky")).parentId).toBe(section.id);
  await expect.poll(async () => (await sample(page, 1, probe.x, probe.y))[3]).toBe(0);
});

test("TASK-131: a solid grey sticky keeps black ink without a white contrast patch", async ({
  page,
}) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute(
      "core.node.create",
      {
        type: "core.sticky",
        pose: { x: 320, y: 220, w: 180, h: 180, r: 0 },
        props: { color: "#8a8a8a" },
        texts: { body: "Custom ink" },
      },
      "host",
    );
  });
  const sticky = await node(page, "core.sticky");
  await setCamera(page, 1, []);
  await expect
    .poll(() =>
      countLabelPixels(page, 255, {
        x: sticky.pose.x + 12,
        y: sticky.pose.y + 12,
        w: sticky.pose.w - 24,
        h: sticky.pose.h - 24,
      }),
    )
    .toBe(0);
  await expect
    .poll(() =>
      countLabelPixels(page, 0, {
        x: sticky.pose.x + 20,
        y: sticky.pose.y + 20,
        w: sticky.pose.w - 40,
        h: 60,
      }),
    )
    .toBeGreaterThan(0);
  const svg = await exportSvg(page);
  const paper = await page.evaluate(
    ({ svg, id }) => {
      const group = new DOMParser()
        .parseFromString(svg, "image/svg+xml")
        .querySelector(`[data-id="${CSS.escape(id)}"]`);
      return {
        rectangles: group?.querySelectorAll("rect").length,
        ink: group?.querySelector("text")?.getAttribute("style"),
      };
    },
    { svg, id: sticky.id },
  );
  expect(paper).toEqual({ rectangles: 1, ink: "fill:#000000" });
});

async function exportSvg(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Export", exact: true });
  await dialog
    .getByRole("group", { name: "Export format" })
    .getByRole("button", { name: "SVG", exact: true })
    .click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const path = await download.path();
  if (!path) throw new Error("Missing download");
  return (await readFile(path)).toString("utf8");
}

test("guideline v2 §3.2: a Pen gesture exports one spline path, not a polyline", async ({
  page,
}) => {
  await blank(page);
  await page.getByRole("button", { name: "Pen" }).click();
  await page.mouse.move(700, 420);
  await page.mouse.down();
  await page.mouse.move(750, 380, { steps: 3 });
  await page.mouse.move(800, 450, { steps: 3 });
  await page.mouse.move(860, 390, { steps: 3 });
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await expect
    .poll(async () => (await state(page)).scene.nodes.some(({ type }) => type === "core.freehand"))
    .toBe(true);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.select.set", { ids: [] }, "host");
  });
  const pen = await node(page, "core.freehand");
  const svg = await exportSvg(page);
  const freehand = new RegExp(`data-id="${pen.id}"[\\s\\S]*?</g>`, "u").exec(svg)?.[0] ?? svg;
  expect(freehand).toContain("<path");
  expect(freehand).toMatch(/ Q /u);
  expect(freehand).not.toContain("<polyline");
});

test("R-29 §3.5: Shift selection outlines the union and keeps the locked member's badge", async ({
  page,
}) => {
  await blank(page);
  await page.evaluate(() => {
    for (const x of [320, 600]) {
      window.__blancoTest!.execute(
        "core.node.create",
        { type: "core.rect", pose: { x, y: 300, w: 120, h: 80, r: 0 } },
        "host",
      );
    }
    const id = window.__blancoTest!.snapshot().nodes.find((n) => n.pose.x === 320)!.id;
    window.__blancoTest!.execute("core.lock.set", { ids: [id], locked: true }, "host");
  });
  await setCamera(page, 1, []);
  await page.mouse.click(380, 340);
  await page.keyboard.down("Shift");
  await page.mouse.click(660, 340);
  await page.keyboard.up("Shift");
  await expect.poll(async () => (await state(page)).selection.length).toBe(2);
  // These coordinates are in the empty space between members, the second member's left
  // outline, and the filled body of the lock at the first member's top-right corner.
  const rgb = (hex: string) =>
    [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  await expect
    .poll(async () => (await sample(page, 1, 520, 298)).slice(0, 3))
    .toEqual(rgb(color["action.primary"]));
  await expect
    .poll(async () => (await sample(page, 1, 599, 340)).slice(0, 3))
    .toEqual(rgb(color["action.primary"]));
  await expect
    .poll(async () => (await sample(page, 1, 440, 301)).slice(0, 3))
    .toEqual(rgb(color["text.secondary"]));
});

test("R-29 §3.5: dragging sixteen pixels inside the corner moves a 100 by 60 rectangle", async ({
  page,
}) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 320, y: 300, w: 100, h: 60, r: 0 },
    });
  });
  const rect = await node(page, "core.rect");
  await setCamera(page, 1, [rect.id]);
  await page.mouse.move(336, 316);
  await page.mouse.down();
  await page.mouse.move(376, 356, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => (await node(page, "core.rect")).pose)
    .toEqual({ x: 360, y: 340, w: 100, h: 60, r: 0 });
});

test("R-29 §3.5: sticky selection draws the rotate stem without a bottom resize handle", async ({
  page,
}) => {
  await blank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 320, y: 300, w: 160, h: 160, r: 0 },
    });
  });
  await setCamera(page, 1, []);
  await page.mouse.click(400, 380);
  await expect.poll(async () => (await state(page)).selection.length).toBe(1);
  await expect.poll(async () => (await sample(page, 1, 400, 472))[3]).toBeGreaterThan(80);
  await expect.poll(async () => (await sample(page, 1, 403, 464))[3]).toBe(0);
});

test("R-29 §3.5: the selection marquee paints the theme opacity", async ({ page }) => {
  await blank(page);
  await setCamera(page, 1, []);
  await page.mouse.move(600, 450);
  await page.mouse.down();
  try {
    await page.mouse.move(680, 510, { steps: 4 });
    const expected = Math.round(255 * size["selection.marqueeOpacity"]);
    await expect.poll(async () => (await sample(page, 1, 640, 480))[3]).toBe(expected);
  } finally {
    await page.mouse.up();
  }
});
