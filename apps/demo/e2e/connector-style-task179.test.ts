import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { color, size } from "@blanco/theme";
import { projectNode } from "./camera-projection.config";

for (const layout of ["horizontal", "vertical", "diagonal", "elbow", "phone"] as const) {
  const phone = layout === "phone";
  test.describe(layout, () => {
    test.use({
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      hasTouch: phone,
      isMobile: phone,
    });
    test("B08: draw between stickies and style the connector without covering it", async ({
      page,
    }, info) => {
      await page.goto("/");
      await page.getByRole("button", { name: "Blank board" }).click();
      await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Saved locally");
      const ids = await page.evaluate((layout) => {
        const api = window.__blancoTest!,
          c = api.camera();
        const coords =
          layout === "phone"
            ? [
                [70, 240],
                [320, 510],
              ]
            : layout === "vertical"
              ? [
                  [720, 240],
                  [720, 650],
                ]
              : [
                  [330, 340],
                  [1020, layout === "diagonal" || layout === "elbow" ? 590 : 340],
                ];
        for (const [x = 0, y = 0] of coords)
          api.execute("core.node.create", {
            type: "core.sticky",
            exact: true,
            pose: {
              x: (x - c.offsetX) / c.zoom - 30,
              y: (y - c.offsetY) / c.zoom - 30,
              w: 60,
              h: 60,
              r: 0,
            },
          });
        api.execute("core.select.set", { ids: [] });
        return api.snapshot().nodes.map((n) => n.id);
      }, layout);
      const [a, b] = await Promise.all(ids.map((id) => projectNode(page, id)));
      if (!a || !b) throw Error("Missing sticky");
      const ax = a.x + a.width / 2,
        ay = a.y + a.height / 2,
        bx = b.x + b.width / 2,
        by = b.y + b.height / 2;
      const stage = page.locator("[data-blanco-stage]");
      if (phone) {
        await page.getByRole("button", { name: "More", exact: true }).tap();
        await page.getByRole("button", { name: "Connector", exact: true }).tap();
        await page.touchscreen.tap(ax, ay);
        await page.touchscreen.tap(bx, by);
      } else {
        if (layout === "elbow") {
          await page.getByRole("button", { name: "Shapes", exact: true }).click();
          await page.getByText("Elbow arrow", { exact: true }).last().click();
        } else await stage.press("c");
        await page.mouse.move(ax, ay);
        await page.mouse.down();
        await page.mouse.move(bx, by, { steps: 8 });
        await page.mouse.up();
      }
      const edge = () => page.evaluate(() => window.__blancoTest!.snapshot().edges[0]);
      await expect.poll(edge).toMatchObject({
        a: { kind: "bound", target: ids[0] },
        b: { kind: "bound", target: ids[1] },
      });
      if (layout === "elbow") {
        await stage.press("Escape");
        await page.mouse.click(ax + (bx - ax) / 4, ay);
      }
      const bar = page.getByRole("toolbar", { name: phone ? "Object actions" : "Selection style" });
      if (phone) {
        const trigger = bar.getByRole("button", { name: "Line style", exact: true });
        await expect(trigger).toBeVisible();
        await trigger.tap();
      } else await expect(bar.getByRole("button", { name: /^Colour:/ })).toBeVisible();
      const surface = phone ? page.getByRole("dialog", { name: "Line style" }) : bar;
      const choices = [
        ["Colour", "Accent blue"],
        ["Width", "Thick"],
        ["Dash", "Dashed"],
        ["Start arrow", "Arrow"],
        ["End arrow", "None"],
        ["End arrow", "Arrow"],
      ] as const;
      for (const [label, value] of choices) {
        if (phone) {
          const choice = surface.getByLabel(label, { exact: true });
          const rect = await choice.boundingBox();
          expect(rect?.width).toBeGreaterThanOrEqual(size["target.min"]);
          expect(rect?.height).toBeGreaterThanOrEqual(size["target.min"]);
          await choice.selectOption({ label: value });
        } else {
          await surface.getByRole("button", { name: new RegExp("^" + label + ":") }).press("Enter");
          const option = page.getByRole("menuitem", { name: value, exact: true });
          await expect(option).toBeVisible();
          if (label === "Start arrow")
            await page.screenshot({ path: info.outputPath(layout + "-bar-open.png") });
          await option.click();
        }
      }
      if (phone) {
        await page.screenshot({ path: info.outputPath("phone-sheet.png") });
        await surface.getByRole("button", { name: "Done" }).tap();
      } else {
        const box = await bar.boundingBox();
        if (!box) throw Error("Missing bar");
        const current = await edge();
        if (current?.a.kind !== "bound" || current.b.kind !== "bound")
          throw Error("Missing bound endpoints");
        const [start, end] = await page.evaluate(
          ([a, b]) => {
            const c = window.__blancoTest!.camera(),
              r = document.querySelector("[data-blanco-stage]")!.getBoundingClientRect();
            return [a, b].map((p) => ({
              x: r.x + p.x * c.zoom + c.offsetX,
              y: r.y + p.y * c.zoom + c.offsetY,
            }));
          },
          [current.a.fallback, current.b.fallback] as const,
        );
        if (!start || !end) throw Error("Missing projected endpoints");
        expect(
          box.y + box.height <= Math.min(start.y, end.y) ||
            box.y >= Math.max(start.y, end.y) ||
            box.x + box.width <= Math.min(start.x, end.x) ||
            box.x >= Math.max(start.x, end.x),
        ).toBe(true);
        await page.screenshot({ path: info.outputPath(layout + ".png") });
      }
      await expect.poll(edge).toMatchObject({
        props: {
          stroke: "accent.blue",
          strokeWidth: "thick",
          dash: "dashed",
          startArrow: "arrow",
          endArrow: "arrow",
        },
      });
      const exportButton = page.getByRole("button", { name: "Export", exact: true });
      for (const format of layout === "horizontal" ? ["SVG", "PNG"] : ["SVG"]) {
        await exportButton.click();
        const dialog = page.getByRole("dialog", { name: "Export", exact: true });
        await dialog
          .getByRole("group", { name: "Export format" })
          .getByRole("button", { name: format, exact: true })
          .click();
        const [file] = await Promise.all([
          page.waitForEvent("download"),
          dialog.getByRole("button", { name: "Download", exact: true }).click(),
        ]);
        if (format === "PNG") await file.saveAs(info.outputPath("styled-arrow.png"));
        else {
          const svg = await readFile(await file.path(), "utf8");
          expect(svg).toContain('stroke="' + color["accent.blue"] + '"');
          expect(svg).toContain(
            'stroke-width="' + String(size["pen.width.thick"]) + '" stroke-dasharray="12 8"',
          );
          expect(svg).toContain('marker-end="url(#blanco-arrow-');
          expect(svg).toContain("marker-start=");
        }
      }
      await stage.press("Control+z");
      await expect.poll(async () => (await edge())?.props["endArrow"] ?? "none").toBe("none");
      await expect
        .poll(edge)
        .toMatchObject({ props: { startArrow: "arrow", strokeWidth: "thick", dash: "dashed" } });
    });
  });
}

test("B08: mixed connector width changes atomically and palette toggles both start arrows", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Saved locally");
  await page.evaluate(() => {
    const api = window.__blancoTest!;
    for (const [i, strokeWidth] of ["thin", "medium"].entries())
      api.execute("core.edge.connect", {
        a: { kind: "point", x: -160, y: i * 45 },
        b: { kind: "point", x: 160, y: i * 45 },
        props: { strokeWidth },
      });
    api.execute("core.select.set", { ids: api.snapshot().edges.map((edge) => edge.id) });
  });
  const view = () => page.evaluate(() => window.__blancoTest!.snapshot().edges.map((e) => e.props));
  const mixedWidth = page.getByRole("button", { name: "Width: Mixed", exact: true });
  await expect(mixedWidth).toBeVisible();
  await mixedWidth.press("Enter");
  await page.getByRole("menuitem", { name: "Thick", exact: true }).press("Enter");
  await expect.poll(view).toMatchObject([{ strokeWidth: "thick" }, { strokeWidth: "thick" }]);
  const stage = page.locator("[data-blanco-stage]");
  await stage.press("Control+z");
  await expect.poll(view).toMatchObject([{ strokeWidth: "thin" }, { strokeWidth: "medium" }]);
  await stage.press("Control+k");
  await page.getByRole("combobox", { name: "Command palette" }).fill("Toggle start arrow");
  await page.getByRole("combobox", { name: "Command palette" }).press("Enter");
  await expect.poll(view).toMatchObject([{ startArrow: "arrow" }, { startArrow: "arrow" }]);
});
