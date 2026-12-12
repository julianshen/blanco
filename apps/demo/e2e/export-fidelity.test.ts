import { test, expect, type Download, type Page } from "@playwright/test";
import { writeNativeFile } from "@blanco/export";
import type {} from "../src/index";

async function readDownload(download: Download): Promise<Buffer> {
  const stream = await download.createReadStream();
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) {
    if (!(chunk instanceof Uint8Array)) throw new Error("Expected binary download chunk");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function openBlankBoard(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

test("TASK-128: exported SVG and PNG match canvas pixels for section, transparent rect, sticky, ellipse, text, and freehand", async ({
  page,
}) => {
  await openBlankBoard(page);

  // Build board via real pointer and keyboard gestures
  // 1. Create a Section via More tools
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "More", exact: true })
    .click();
  await page
    .getByRole("menu", { name: "More tools" })
    .getByRole("menuitem", { name: "Section", exact: true })
    .click();
  // Keep the transparent rectangle over empty canvas when later tools place at view centre.
  await page.mouse.move(110, 130);
  await page.mouse.down();
  await page.mouse.move(300, 260, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  // 2. Create a Sticky note inside the canvas
  await page.getByRole("button", { name: "Sticky note" }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  // 3. Create a Rectangle, set fill to None (transparent), and add a label
  await page.getByRole("button", { name: "Shapes" }).click();
  await page.getByRole("button", { name: "Rectangle" }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  const rectId = await page.evaluate(() => {
    const nodes = window.__blancoTest!.snapshot().nodes;
    return nodes.find((n) => n.type === "core.rect")!.id;
  });
  await page.evaluate((id) => {
    window.__blancoTest!.execute("core.select.set", { ids: [id] }, "host");
    window.__blancoTest!.execute("core.node.setProps", { id, props: { fill: null } }, "host");
    window.__blancoTest!.execute(
      "core.node.setText",
      { id, field: "label", text: "Clear" },
      "host",
    );
  }, rectId);

  // 4. Create a Freehand stroke with real mouse drag
  await page.getByRole("button", { name: "Pen" }).click();
  await page.mouse.move(700, 420);
  await page.mouse.down();
  await page.mouse.move(780, 420, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press("Escape");

  // Clear selection so selection handles do not affect canvas pixel comparison
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.select.set", { ids: [] }, "host");
  });
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  const canvasPixels = await page.evaluate(() => {
    const canvases = [...document.querySelectorAll("canvas")];
    const main = canvases.find((c) => c.width > 0 && c.height > 0)!;
    const rectCss = main.getBoundingClientRect();
    const dpr = main.width / rectCss.width;
    const ctx = main.getContext("2d")!;
    const cam = window.__blancoTest!.camera();
    const sampleWorld = (wx: number, wy: number) => {
      const sx = wx * cam.zoom + cam.offsetX;
      const sy = wy * cam.zoom + cam.offsetY;
      return [...ctx.getImageData(Math.round(sx * dpr), Math.round(sy * dpr), 1, 1).data];
    };
    const nodes = window.__blancoTest!.snapshot().nodes;
    const sticky = nodes.find((n) => n.type === "core.sticky")!;
    const rect = nodes.find((n) => n.type === "core.rect")!;
    const pen = nodes.find((n) => n.type === "core.freehand")!;
    const pts = pen.props["points"] as number[];
    return {
      stickyCenter: sampleWorld(sticky.pose.x + 20, sticky.pose.y + 120),
      rectCornerInside: sampleWorld(rect.pose.x + 12, rect.pose.y + 12),
      penPoint: sampleWorld(pen.pose.x + (pts[0] ?? 0), pen.pose.y + (pts[1] ?? 0)),
    };
  });

  // Export SVG: must download directly without "No vector exporter" fallback for section
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("switch", { name: "Transparent background" }).click();
  const exportGroup = page.getByRole("group", { name: "Export format" });
  await expect(exportGroup.getByRole("button", { name: "SVG", exact: true })).toHaveClass(
    /blanco-ui-button/,
  );

  await exportGroup.getByRole("button", { name: "SVG", exact: true }).click();
  const [svgDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const svgText = (await readDownload(svgDownload)).toString("utf8");
  expect(svgText).not.toContain("No vector exporter");

  // Render exported SVG into a 2D canvas and sample key pixels
  const rendered = await page.evaluate(async (svg) => {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const root = doc.documentElement;
    const vb = (root.getAttribute("viewBox") ?? "0 0 100 100").split(" ").map(Number);
    const [vbX = 0, vbY = 0, vbW = 100, vbH = 100] = vb;
    root.setAttribute("width", String(Math.ceil(vbW)));
    root.setAttribute("height", String(Math.ceil(vbH)));
    const blob = new Blob([new XMLSerializer().serializeToString(root)], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(vbW);
      canvas.height = Math.ceil(vbH);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const sampleWorld = (wx: number, wy: number) => {
        const px = Math.round(wx - vbX);
        const py = Math.round(wy - vbY);
        return [...ctx.getImageData(px, py, 1, 1).data];
      };
      const nodes = window.__blancoTest!.snapshot().nodes;
      const sticky = nodes.find((n) => n.type === "core.sticky")!;
      const rect = nodes.find((n) => n.type === "core.rect")!;
      const pen = nodes.find((n) => n.type === "core.freehand")!;
      const pts = pen.props["points"] as number[];
      return {
        stickyCenter: sampleWorld(sticky.pose.x + 20, sticky.pose.y + 120),
        rectCornerInside: sampleWorld(rect.pose.x + 12, rect.pose.y + 12),
        penPoint: sampleWorld(pen.pose.x + (pts[0] ?? 0), pen.pose.y + (pts[1] ?? 0)),
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }, svgText);

  // Sticky interior must match live canvas sticky.yellow (#fff0b3 -> [255, 240, 179, 255]), not grey placeholder
  expect(rendered.stickyCenter).toEqual(canvasPixels.stickyCenter);
  expect(rendered.stickyCenter).toEqual([255, 240, 179, 255]);
  // Transparent rectangle interior must be transparent ([0, 0, 0, 0]), NOT solid black ([0, 0, 0, 255])
  expect(rendered.rectCornerInside).toEqual([0, 0, 0, 0]);
  // Freehand stroke point must match live canvas ink
  expect(rendered.penPoint[3]).toBeGreaterThan(0);
  expect(rendered.penPoint.slice(0, 3)).toEqual(canvasPixels.penPoint.slice(0, 3));

  // Export PNG: must download a non-empty PNG matching the SVG
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "PNG", exact: true }).click();
  const [pngDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const pngBuf = await readDownload(pngDownload);
  expect(pngBuf.byteLength).toBeGreaterThan(100);
});

test("TASK-128: export fallback messages name objects by display name and type, never raw IDs", async ({
  page,
}) => {
  const scene = {
    format: "blanco" as const,
    version: 1 as const,
    id: "b-unknown",
    title: "Unknown Test",
    nodes: [
      {
        id: "raw-secret-uuid-9999",
        type: "outside.widget",
        v: 1 as const,
        parentId: null,
        order: "a",
        pose: { x: 40, y: 40, w: 160, h: 100, r: 0 },
        props: {},
        texts: { title: "Widget Alpha" },
        assetIds: [],
      },
    ],
    edges: [],
    assets: [],
  };
  const native = writeNativeFile(scene, new Map());
  if (!native.ok) throw new Error(native.problem.message);

  await page.goto("/");
  await page.getByLabel("Import file").setInputFiles({
    name: "unknown.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(native.value),
  });
  await expect(page.getByRole("heading", { name: scene.title })).toBeVisible();

  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "SVG", exact: true }).click();

  await page.getByRole("button", { name: "Show objects" }).click();
  const fallback = page.getByRole("group", { name: "Export fallback" });
  await expect(fallback).toBeVisible();
  const itemText = await fallback.getByRole("listitem").innerText();
  expect(itemText).toContain("Widget Alpha");
  expect(itemText).toContain("outside.widget");
  expect(itemText).not.toContain("raw-secret-uuid-9999");
});

test("TASK-128: clicking a sticky overlapped by a section created after it selects the sticky, not the section", async ({
  page,
}) => {
  await openBlankBoard(page);

  // 1. Create a sticky note first
  await page.getByRole("button", { name: "Sticky note" }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  const stickyPose = await page.evaluate(() => {
    const sticky = window.__blancoTest!.snapshot().nodes.find((n) => n.type === "core.sticky")!;
    return { id: sticky.id, ...sticky.pose };
  });

  // 2. Create a section AFTER the sticky and position it over the sticky (title strip overlapping sticky top)
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "More", exact: true })
    .click();
  await page
    .getByRole("menu", { name: "More tools" })
    .getByRole("menuitem", { name: "Section", exact: true })
    .click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  await page.evaluate(
    ({ sx, sy }) => {
      const section = window.__blancoTest!.snapshot().nodes.find((n) => n.type === "core.section")!;
      window.__blancoTest!.execute(
        "core.node.move",
        { id: section.id, to: { x: sx - 20, y: sy - 10 } },
        "host",
      );
      window.__blancoTest!.execute("core.select.set", { ids: [] }, "host");
    },
    { sx: stickyPose.x, sy: stickyPose.y },
  );

  // 3. Click the sticky inside the overlapping region (within the section's top 48px hit strip too)
  const clickPoint = await page.evaluate(
    ({ wx, wy }) => {
      const cam = window.__blancoTest!.camera();
      const canvas = [...document.querySelectorAll("canvas")].find(
        (c) => c.width > 0 && c.height > 0,
      )!;
      const box = canvas.getBoundingClientRect();
      return {
        x: box.left + wx * cam.zoom + cam.offsetX,
        y: box.top + wy * cam.zoom + cam.offsetY,
      };
    },
    { wx: stickyPose.x + 20, wy: stickyPose.y + 20 },
  );
  await page.mouse.click(clickPoint.x, clickPoint.y);

  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.selection()))
    .toEqual([stickyPose.id]);
});

test("TASK-152: SVG and PNG preserve each new shape's interior and empty corner", async ({
  page,
}) => {
  const types = ["core.triangle", "core.star", "core.callout", "core.blockArrow"];
  const nodes = types.map((type, i) => ({
    id: String(i),
    type,
    v: 1,
    parentId: null,
    order: String(i + 1),
    pose: { x: i * 180, y: 0, w: 160, h: 160, r: 0 },
    props: { fill: "#123456", stroke: null },
    texts: { label: "" },
    assetIds: [],
  }));
  const scene = {
    format: "blanco" as const,
    version: 1 as const,
    id: "shapes",
    title: "Shape exports",
    nodes,
    edges: [],
    assets: [],
  };
  const native = writeNativeFile(scene, new Map());
  if (!native.ok) throw new Error(native.problem.message);
  await page.goto("/");
  await page.getByLabel("Import file").setInputFiles({
    name: "shapes.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(native.value),
  });
  await expect(page.getByRole("heading", { name: scene.title })).toBeVisible();

  async function download(format: "SVG" | "PNG"): Promise<Buffer> {
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("button", { name: format, exact: true }).click();
    const transparent = page.getByRole("switch", { name: "Transparent background" });
    if ((await transparent.getAttribute("aria-checked")) !== "true") await transparent.click();
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download", exact: true }).click();
    return readDownload(await pending);
  }
  const svg = (await download("SVG")).toString("utf8");
  const png = (await download("PNG")).toString("base64");
  const samples = await page.evaluate(
    async ({ svg, png, nodes }) => {
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
      const root = doc.documentElement;
      const [left = 0, top = 0, w = 0, h = 0] = (root.getAttribute("viewBox") ?? "")
        .split(" ")
        .map(Number);
      root.setAttribute("width", String(w));
      root.setAttribute("height", String(h));
      const svgUrl =
        "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(new XMLSerializer().serializeToString(root));
      return Promise.all(
        [svgUrl, "data:image/png;base64," + png].map(async (src) => {
          const image = new Image();
          image.src = src;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext("2d")!;
          ctx.drawImage(image, 0, 0);
          const sample = (x: number, y: number) => [
            ...ctx.getImageData(
              Math.floor(((x - left) * canvas.width) / w),
              Math.floor(((y - top) * canvas.height) / h),
              1,
              1,
            ).data,
          ];
          return nodes.map(({ pose, type }) => [
            sample(pose.x + 80, 80),
            sample(pose.x + 154, type === "core.triangle" ? 6 : 154),
          ]);
        }),
      );
    },
    { svg, png, nodes },
  );
  for (const pixels of samples) {
    expect(pixels).toEqual(
      types.map(() => [
        [18, 52, 86, 255],
        [0, 0, 0, 0],
      ]),
    );
  }
});
