import { expect, test, type Page } from "@playwright/test";
import { projectNode } from "./camera-projection.config";
import { phoneViewport, saveState } from "./demo-example.config";

const shapes = [
  ["Triangle", "core.triangle"],
  ["Star", "core.star"],
  ["Callout", "core.callout"],
  ["Block arrow", "core.blockArrow"],
] as const;
const stage = (page: Page) => page.locator("[data-blanco-stage]");
const scene = (page: Page) => page.evaluate(() => window.__blancoTest!.snapshot());
async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
}
async function choose(page: Page, name: string) {
  await page.getByRole("button", { name: "Shapes", exact: true }).click();
  await page.getByText(name, { exact: true }).last().click();
}
async function drag(page: Page, x: number, y: number, toX: number, toY: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(toX, toY, { steps: 8 });
  await page.mouse.up();
}
test.use({ viewport: { width: 1440, height: 900 } });
test("X-08: click and drag all four shapes, edit labels, hit the triangle and attach to the star tip", async ({
  page,
}, info) => {
  await blank(page);
  for (const [i, [name, type]] of shapes.entries()) {
    const x = 235 + i * 300;
    await choose(page, name);
    await page.mouse.click(x, 270);
    await expect.poll(async () => (await scene(page)).nodes.at(-1)?.type).toBe(type);
    await page.mouse.dblclick(x, 270);
    const edit = page.getByRole("textbox", { name: "Edit text" });
    await edit.fill(name);
    await edit.press("Control+Enter");
    await expect.poll(async () => (await scene(page)).nodes.at(-1)?.texts["label"]).toBe(name);
    await choose(page, name);
    await drag(page, x - 80, 480, x + 80, 610);
    await expect
      .poll(async () => (await scene(page)).nodes.at(-1))
      .toMatchObject({ type, pose: { w: 160, h: 130 } });
    await page.keyboard.press("Escape");
  }
  await page.mouse.click(100, 720);
  await page.screenshot({ path: info.outputPath("shapes.png") });
  const nodes = (await scene(page)).nodes;
  const triangle = await projectNode(page, nodes[0]!.id);
  await page.mouse.click(triangle.x + 3, triangle.y + 3);
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.selection())).toEqual([]);
  const star = nodes.find((n) => n.type === "core.star")!;
  const target = await projectNode(page, star.id);
  await stage(page).press("c");
  await drag(page, target.centerX, 130, target.centerX, target.y + 1);
  await expect
    .poll(async () => (await scene(page)).edges.at(-1)?.b)
    .toMatchObject({ kind: "bound", target: star.id, portId: "n" });
});
test.describe("phone shapes", () => {
  test.use(phoneViewport);
  test("X-08: four touch-sized shapes can be placed from More", async ({ page }, info) => {
    await blank(page);
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByText("Shape", { exact: true }).tap();
    for (const [name] of shapes) {
      const b = await page.getByRole("button", { name, exact: true }).boundingBox();
      expect(b?.height).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: info.outputPath("phone-shapes.png") });
    await page.getByRole("button", { name: "Star", exact: true }).tap();
    await page.touchscreen.tap(190, 310);
    await expect.poll(async () => (await scene(page)).nodes.at(-1)?.type).toBe("core.star");
  });
});

test("X-08: line presets draw bound and free connectors and stay armed", async ({ page }, info) => {
  await blank(page);
  for (const x of [320, 790]) {
    await choose(page, "Rectangle");
    await page.mouse.click(x, 250);
    await page.keyboard.press("Escape");
  }
  const [left, right] = (await scene(page)).nodes;
  await page.getByRole("button", { name: "Shapes", exact: true }).click();
  await page.screenshot({ path: info.outputPath("shapes-menu.png") });
  await page.keyboard.press("Escape");
  for (const [i, [name, route, endArrow]] of (
    [
      ["Line", "straight", "none"],
      ["Arrow", "straight", "arrow"],
      ["Elbow arrow", "elbow", "arrow"],
    ] as const
  ).entries()) {
    await choose(page, name);
    await drag(page, 320, 250, 790, 250);
    await expect
      .poll(async () => (await scene(page)).edges.at(-1))
      .toMatchObject({
        a: { kind: "bound", target: left!.id },
        b: { kind: "bound", target: right!.id },
        props: { route, startArrow: "none", endArrow },
      });
    await drag(page, 330, 395 + i * 100, 700, 425 + i * 100);
    await expect
      .poll(async () => (await scene(page)).edges.at(-1))
      .toMatchObject({
        a: { kind: "point" },
        b: { kind: "point" },
        props: { route, startArrow: "none", endArrow },
      });
    await stage(page).press("Escape");
  }
  await expect.poll(async () => (await scene(page)).edges.length).toBe(6);
  await page.screenshot({ path: info.outputPath("lines.png") });
});
