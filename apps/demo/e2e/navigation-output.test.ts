import { expect, test, type Page } from "@playwright/test";
import { size } from "@blanco/theme";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });
async function blank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}
async function rectangle(
  page: Page,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
): Promise<void> {
  await page.evaluate(
    ({ x, y, w, h, label }) => {
      window.__blancoTest!.execute("core.node.create", {
        type: "core.rect",
        pose: { x, y, w, h, r: 0 },
        texts: { label },
      });
    },
    { x, y, w, h, label },
  );
}
for (const via of ["outline", "search"] as const)
  test(`K4: ${via} frames a target in the usable workspace and caps the zoom`, async ({ page }) => {
    await blank(page);
    for (const [label, w, h] of [
      ["Small", 120, 80],
      ["Large", 2050, 1300],
    ] as const) {
      await rectangle(page, 2200, 3000, w, h, label);
      if (via === "outline") {
        await page.getByRole("button", { name: "Board outline", exact: true }).click();
        await page
          .getByRole("dialog", { name: "Board outline" })
          .getByRole("button", { name: new RegExp("^Rectangle: " + label + "$") })
          .press("Enter");
      } else {
        await page.getByRole("button", { name: "Search", exact: true }).click();
        const field = page.getByRole("combobox", { name: "Search board" });
        await field.fill(label);
        await page.getByRole("option", { name: new RegExp(label) }).click();
      }
      await expect
        .poll(() =>
          page.evaluate(
            ({ w, h }) => {
              const c = window.__blancoTest!.camera();
              const top = Math.max(
                ...Array.from(
                  document.querySelectorAll(
                    "header.blanco-header, .blanco-sections-focused, .blanco-search-result",
                  ),
                  (element) => element.getBoundingClientRect().bottom,
                ),
              );
              const bottom = document.querySelector(".blanco-dock")!.getBoundingClientRect().top;
              const left = 2200 * c.zoom + c.offsetX,
                y = 3000 * c.zoom + c.offsetY;
              return (
                c.zoom <= 1 &&
                left >= 0 &&
                y >= top &&
                left + w * c.zoom <= innerWidth &&
                y + h * c.zoom <= bottom &&
                Math.abs(y + (h * c.zoom) / 2 - (top + bottom) / 2) < 45
              );
            },
            { w, h },
          ),
        )
        .toBe(true);
      await page.screenshot({ path: test.info().outputPath(`K4-${via}-${label}.png`) });
      await page
        .getByRole("button", { name: via === "outline" ? "Back to outline" : "Back", exact: true })
        .click();
      await page.keyboard.press("Escape");
    }
  });
test("K5: rectangle Details shows a named Stroke swatch and edits the stroke", async ({ page }) => {
  await blank(page);
  await rectangle(page, 500, 300, 130, 110, "One");
  await page.mouse.click(550, 350);
  await page.getByRole("button", { name: "Details", exact: true }).click();
  const stroke = page.getByRole("group", { name: "stroke colour", exact: true });
  await expect(stroke.getByRole("button", { name: "Outline grey" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.screenshot({ path: test.info().outputPath(`K5-stroke.png`) });
  await stroke.getByRole("button", { name: "Accent blue" }).click();
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().nodes[0]?.props["stroke"]))
    .toBe("accent.blue");
  await expect(stroke.getByRole("button", { name: "Accent blue" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
test("K6: Connect to distinguishes repeated names and clears the target objects", async ({
  page,
}) => {
  await blank(page);
  await rectangle(page, 640, 430, 150, 100, "Source");
  for (const x of [640, 1100]) await rectangle(page, x, 130, 130, 100, "Idea");
  await page.mouse.click(700, 480);
  await page
    .locator(".blanco-selection-bar")
    .getByRole("button", { name: "Selection actions" })
    .click();
  await page.getByRole("menuitem", { name: "Connect to…" }).click();
  const dialog = page.getByRole("dialog", { name: "Connect to…" });
  const targets = dialog.getByRole("button", { name: /Idea/u });
  await expect(targets).toHaveCount(2);
  expect(new Set(await targets.allTextContents()).size).toBe(2);
  await expect
    .poll(async () => {
      const r = await dialog.boundingBox();
      return (
        r &&
        [640, 1100].every(
          (x) => r.x + r.width <= x || r.x >= x + 130 || r.y + r.height <= 130 || r.y >= 230,
        )
      );
    })
    .toBe(true);
  await page.screenshot({ path: test.info().outputPath(`K6-targets.png`) });
  await targets.nth(1).press("Enter");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest!.snapshot().edges.length))
    .toBe(1);
});
test("K7: reopening a desktop camera on phone fits content when the view falls between objects", async ({
  page,
}) => {
  await blank(page);
  await rectangle(page, 950, 310, 150, 100, "East");
  await rectangle(page, -500, 310, 150, 100, "West");
  await page.mouse.move(700, 450);
  await page.mouse.wheel(16, 0);
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.camera().offsetX)).not.toBe(0);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const t = window.__blancoTest;
        if (!t) return false;
        const c = t.camera();
        return (
          t.snapshot().nodes.length === 2 &&
          t
            .snapshot()
            .nodes.every(
              (n) =>
                n.pose.x * c.zoom + c.offsetX >= 0 &&
                (n.pose.x + n.pose.w) * c.zoom + c.offsetX <= innerWidth,
            )
        );
      }),
    )
    .toBe(true);
  await page.screenshot({ path: test.info().outputPath("K7-reopen.png") });
});
async function downloadPicture(page: Page, format: "SVG" | "PNG"): Promise<Buffer> {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: format, exact: true }).click();
  if (format === "PNG") await page.getByRole("switch", { name: "Transparent background" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const stream = await download.createReadStream();
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) {
    if (!(chunk instanceof Uint8Array)) throw new Error("Missing binary data");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
test("K9: SVG and PNG keep a token of clear space around the painted arrow and export an open chevron", async ({
  page,
}) => {
  await blank(page);
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "Connector", exact: true })
    .click();
  await page.mouse.click(500, 400);
  await page.mouse.click(750, 400);
  const svg = (await downloadPicture(page, "SVG")).toString("utf8");
  const output = await page.evaluate((svg) => {
    const xml = new DOMParser().parseFromString(svg, "image/svg+xml");
    return {
      bounds: xml.documentElement.getAttribute("viewBox")!.split(" ").map(Number),
      marker: xml.querySelector("marker path")?.getAttribute("fill"),
    };
  }, svg);
  const png = await downloadPicture(page, "PNG");
  await test.info().attach("K9-export.png", { body: png, contentType: "image/png" });
  await test.info().attach("K9-export.svg", { body: svg, contentType: "image/svg+xml" });
  const expectedHeight = 2 * (size.space["4"] + size.space["3"] / 2 + 1);
  expect.soft(output.bounds[3]).toBeCloseTo(expectedHeight);
  expect.soft(png.readUInt32BE(20)).toBe(Math.ceil(expectedHeight * 2));
  expect(output.marker).toBe("none");
  const encoded = png.toString("base64");
  await expect
    .poll(() =>
      page.evaluate(
        async ({ encoded, bounds }) => {
          const image = new Image();
          image.src = "data:image/png;base64," + encoded;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext("2d")!;
          ctx.drawImage(image, 0, 0);
          const alpha = (x: number, y: number) =>
            ctx.getImageData(
              Math.floor((x - bounds[0]!) * 2),
              Math.floor((y - bounds[1]!) * 2),
              1,
              1,
            ).data[3] ?? 0;
          return alpha(741.3, 405) > 128 && alpha(741.3, 402.5) < 40;
        },
        { encoded, bounds: output.bounds },
      ),
    )
    .toBe(true);
});
test("K14: the phone Export panel is titled, content-sized and closes with a visible button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blank(page);
  const open = page.getByRole("button", { name: "Export", exact: true });
  await open.click();
  const panel = page.getByRole("dialog", { name: "Export", exact: true });
  await expect(panel.getByRole("heading", { name: "Export", exact: true })).toBeVisible();
  const close = panel.getByRole("button", { name: /Close/u });
  await expect(close).toHaveClass(/blanco-ui-button/u);
  await expect(close).toHaveAttribute("data-variant", "secondary");
  const r = await panel.boundingBox(),
    b = await close.boundingBox();
  expect(r && b && r.y + r.height - b.y - b.height).toBeLessThan(28);
  await page.screenshot({ path: test.info().outputPath(`K14-export.png`) });
  await close.click();
  await expect(panel).toBeHidden();
});
