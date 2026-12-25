import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { HttpBodies, Pose } from "@blanco/model";
import { readNativeFile } from "@blanco/export";
import { color, size } from "@blanco/theme";
import { PNG } from "pngjs";
import type {} from "../src/index";
import { phoneViewport } from "./demo-example.config";
import { launchSharedServer } from "./shared-server-process.test";
import { identity, rawSubmit, request } from "./shared-server-wire.test";

async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

async function create(
  page: Page,
  type: string,
  x: number,
  y: number,
  colour: string,
  label: string,
) {
  return page.evaluate(
    ({ type, pose, colour, label }) => {
      const hook = window.__blancoTest;
      if (!hook) throw new Error("Missing test board");
      hook.execute("core.node.create", {
        type,
        pose,
        props: type === "core.sticky" ? { color: colour } : { fill: colour },
        texts: type === "core.sticky" ? { body: label } : { label },
      });
      const id = hook.selection()[0];
      if (!id) throw new Error("Missing created node");
      return id;
    },
    { type, pose: { x, y, w: 160, h: 160, r: 0 } satisfies Pose, colour, label },
  );
}

const bar = (page: Page) => page.getByRole("toolbar", { name: "Selection style" });
const fill = (page: Page) => bar(page).getByRole("button", { name: "Fill", exact: true });
const saved = (page: Page) =>
  expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
const colors = (page: Page) =>
  page.evaluate(() => window.__blancoTest?.snapshot().nodes.map((node) => node.props["color"]));
const writes = (page: Page) => page.evaluate(() => window.__blancoTest?.writes() ?? 0);

test("Owner request G-18: custom colour, keyboard, mixed Undo and private recents", async ({
  page,
}, info) => {
  await blank(page);
  const first = await create(page, "core.sticky", 215, 270, "yellow", "Choose an idea");
  const second = await create(page, "core.sticky", 430, 270, "purple", "Write a question");
  await page.evaluate(
    (ids) => {
      window.__blancoTest?.execute("core.select.set", { ids });
    },
    [first, second],
  );
  await saved(page);
  await fill(page).focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Fill" });
  await expect(menu.getByText("Mixed", { exact: true })).toBeVisible();
  const yellow = menu.getByRole("menuitem", { name: "Yellow", exact: true });
  await expect(yellow).toHaveAttribute("title", "Yellow");
  await expect(menu.getByRole("menuitem", { name: "Orange", exact: true })).toBeVisible();
  await yellow.focus();
  await page.keyboard.press("ArrowRight");
  await expect(menu.getByRole("menuitem", { name: "Purple", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(fill(page)).toBeFocused();
  await fill(page).click();
  await menu.getByRole("menuitem", { name: "Custom", exact: true }).click();
  const custom = page.getByRole("dialog", { name: "Custom colour" });
  const input = custom.getByRole("textbox", { name: "Hex colour" });
  await input.fill("#abc");
  await expect(custom).toHaveAttribute("data-blanco-pending-text", "true");
  await custom.getByRole("button", { name: "Apply colour" }).click();
  await expect(custom.getByRole("alert")).toBeVisible();
  await expect(input).toHaveValue("#abc");
  await input.fill("#152237");
  await page.screenshot({
    path: info.outputPath("color-custom-desktop.png"),
    animations: "disabled",
  });
  const before = await writes(page);
  await input.press("Enter");
  await expect.poll(() => colors(page)).toEqual(["#152237", "#152237"]);
  await expect.poll(() => writes(page)).toBe(before + 1);
  await expect(fill(page)).toBeFocused();
  await saved(page);
  await page.screenshot({ path: info.outputPath("color-sticky-dark.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const vector = page.waitForEvent("download");
  await page.getByRole("button", { name: "SVG", exact: true }).click();
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const svg = await readFile(await (await vector).path(), "utf8");
  expect(svg).toContain('class="blanco-sticky" fill="#152237"');
  expect(svg).toContain(`style="fill:${color["text.onPrimary"]}"`);
  await page
    .getByRole("toolbar", { name: "History" })
    .getByRole("button", { name: "Undo" })
    .click();
  await expect.poll(() => colors(page)).toEqual(["yellow", "purple"]);
  await saved(page);
  await page.reload();
  await saved(page);
  await page.evaluate((id) => {
    window.__blancoTest?.execute("core.select.set", { ids: [id] });
  }, first);
  await fill(page).click();
  await expect(menu.getByRole("menuitem", { name: "#152237", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Editable file (.blanco)" }).click();
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const native = readNativeFile(await readFile(await (await download).path()));
  if (!native.ok) throw new Error(native.problem.message);
  expect(JSON.stringify(native.value.scene)).not.toContain("#152237");
});

test("Owner request G-18: solid and hatch rendering and one shape property per choice", async ({
  page,
}, info) => {
  await blank(page);
  const first = await create(page, "core.rect", 210, 260, "#a1b2c3", "Solid");
  const second = await create(page, "core.ellipse", 420, 260, "#a1b2c3", "Hatch");
  const third = await create(page, "core.diamond", 630, 260, "#a1b2c3", "Hatch · 50%");
  for (const id of [second, third]) {
    await page.evaluate((nodeId) => {
      window.__blancoTest?.execute("core.select.set", { ids: [nodeId] });
    }, id);
    await fill(page).click();
    await page.getByRole("menuitem", { name: "Hatch", exact: true }).click();
  }
  await fill(page).click();
  await page.getByRole("menuitem", { name: "50%", exact: true }).click();
  await saved(page);
  const props = await page.evaluate(() =>
    window.__blancoTest?.snapshot().nodes.map((node) => [node.id, node.props]),
  );
  expect(props).toEqual([
    [first, expect.objectContaining({ fill: "#a1b2c3" })],
    [second, expect.objectContaining({ fillPattern: "hatch" })],
    [third, expect.objectContaining({ fillPattern: "hatch", fillOpacity: 50 })],
  ]);
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.select.clear", {});
  });
  await page.screenshot({ path: info.outputPath("fill-patterns.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "SVG", exact: true }).click();
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const svg = await readFile(await (await download).path(), "utf8");
  expect(svg).toContain('patternUnits="userSpaceOnUse"');
  expect(svg).toContain('fill-opacity="0.5"');
  expect(svg).not.toContain('stroke-opacity="0.5"');
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("switch", { name: "Transparent background" }).click();
  const raster = page.waitForEvent("download");
  await page.getByRole("button", { name: "PNG", exact: true }).click();
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const png = PNG.sync.read(await readFile(await (await raster).path()));
  const at = (x: number, y: number) => png.data[(y * png.width + x) * 4 + 3];
  const [vbX, vbY] = /viewBox="([^"]+)"/u.exec(svg)![1]!.split(/\s+/u).map(Number) as [
    number,
    number,
    number,
    number,
  ];
  const onPng = (x: number, y: number): readonly [number, number] => [
    Math.round((x - vbX) * 2),
    Math.round((y - vbY) * 2),
  ];
  // The diamond's right interior lies outside the 4 cu label patch and away from its outline.
  const hatch = onPng(630 + 150, 260 + 80);
  expect(at(...hatch)).toBeGreaterThanOrEqual(127);
  expect(at(...hatch)).toBeLessThanOrEqual(128);
  const patch = onPng(630 + 80, 260 + 80);
  expect(at(...patch)).toBe(255);
});

test("Owner request G-18 Q-02: touch colour samples and Custom in the phone sheet", async ({
  browser,
  baseURL,
}, info) => {
  if (!baseURL) throw new Error("Missing demo base URL");
  const page = await browser.newPage({ ...phoneViewport, baseURL });
  try {
    await blank(page);
    await create(page, "core.sticky", 100, 170, "yellow", "Idea");
    await page.touchscreen.tap(165, 225);
    await page.getByRole("button", { name: "Edit", exact: true }).tap();
    const group = page.getByRole("dialog").getByRole("group", { name: "Colour", exact: true });
    const yellow = group.getByRole("button", { name: "Yellow", exact: true });
    const rect = await yellow.boundingBox();
    expect(rect?.width).toBeGreaterThanOrEqual(size["target.min"]);
    expect(rect?.height).toBeGreaterThanOrEqual(size["target.min"]);
    await group.getByRole("button", { name: "Custom", exact: true }).tap();
    await group.getByRole("textbox", { name: "Hex colour" }).fill("#152237");
    await page.screenshot({
      path: info.outputPath("color-custom-phone.png"),
      animations: "disabled",
    });
    await group.getByRole("button", { name: "Apply colour" }).tap();
    await expect.poll(() => colors(page)).toEqual(["#152237"]);
  } finally {
    await page.close();
  }
});

test("Owner request G-18 hard rule 10: server rejects an invalid raw colour field.set", async () => {
  const service = await launchSharedServer();
  try {
    const { token } = await identity(service.server, "ian");
    const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
      token,
      key: "color-board",
      body: { title: "Style validation" },
    });
    const initial = await rawSubmit(service.server, token, boardId, "create", [
      {
        op: "node.add",
        node: {
          id: "note",
          type: "core.sticky",
          v: 1,
          parentId: null,
          order: "h",
          props: { color: "yellow" },
          texts: {},
          assetIds: [],
          pose: { x: 0, y: 0, w: 160, h: 160, r: 0 },
        },
      },
    ]);
    expect(initial).toContainEqual(expect.objectContaining({ t: "ack" }));
    const rejected = await rawSubmit(service.server, token, boardId, "bad-fill", [
      {
        op: "field.set",
        target: "node",
        id: "note",
        path: ["color"],
        value: "#abc",
      },
    ]);
    expect(rejected).toContainEqual(
      expect.objectContaining({
        t: "reject",
        problem: expect.objectContaining({ code: "VALIDATION" }),
      }),
    );
  } finally {
    await service.close();
  }
});
