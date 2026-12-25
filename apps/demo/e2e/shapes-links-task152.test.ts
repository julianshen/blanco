import { expect, test, type Page } from "@playwright/test";
import { size } from "@blanco/theme";
import { projectNode, waitForCameraSettled } from "./camera-projection.config";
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
  const east = { x: target.x + target.width, y: target.y + target.height * 0.382 };
  await drag(page, east.x + 80, east.y, east.x - 1, east.y);
  await expect
    .poll(async () => (await scene(page)).edges.at(-1)?.b)
    .toMatchObject({ kind: "bound", target: star.id, portId: "e" });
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
      expect(b?.width).toBeGreaterThanOrEqual(44);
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

async function placeSticky(page: Page) {
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.mouse.click(450, 320);
  await page.keyboard.press("Escape");
  await page.mouse.click(450, 320);
  return (await scene(page)).nodes.find((n) => n.type === "core.sticky")!.id;
}
const editLink = (page: Page) => stage(page).press("Control+Alt+k");
const getLink = (page: Page, id: string) =>
  scene(page).then((s) => s.nodes.find((n) => n.id === id)?.props["link"]);
test("X-09: URL links validate, open safely, export in SVG, and undo in one step", async ({
  page,
  context,
}, info) => {
  await blank(page);
  const id = await placeSticky(page);
  const destination = new URL("/linked-reference?board=1&note=2", page.url()).href;
  await editLink(page);
  const url = page.getByRole("textbox", { name: "URL", exact: true });
  await url.fill("javascript:alert(1)");
  await url.press("Enter");
  await expect(
    page.getByText("Enter an http, https or mailto URL of up to 2,048 characters."),
  ).toBeVisible();
  expect(await getLink(page, id)).toBeUndefined();
  await url.fill(destination);
  await expect(page.locator(".blanco-object-link")).toHaveAttribute(
    "data-blanco-pending-text",
    "true",
  );
  await page.screenshot({ path: info.outputPath("link-url.png") });
  await url.press("Enter");
  const icon = page.locator("[data-blanco-link-icon]").first();
  await expect(icon).toBeVisible();
  await expect.poll(() => getLink(page, id)).toEqual({ kind: "url", href: destination });
  await stage(page).press("Control+z");
  await expect.poll(() => getLink(page, id)).toBeUndefined();
  await stage(page).press("Control+Shift+z");
  await expect(icon).toBeVisible();
  await icon.hover();
  await expect(page.getByRole("tooltip")).toContainText(new URL(destination).host);
  await page.screenshot({ path: info.outputPath("link-hover.png") });
  await context.route(destination, (r) =>
    r.fulfill({ contentType: "text/html", body: "<title>Board reference</title>" }),
  );
  const next = context.waitForEvent("page");
  await icon.click();
  const tab = await next;
  await expect(tab).toHaveURL(destination);
  expect(await tab.evaluate(() => window.opener === null && document.referrer === "")).toBe(true);
  await tab.close();
  await page.mouse.click(450, 320);
  await expect(
    page
      .getByRole("toolbar", { name: "Selection style" })
      .getByRole("button", { name: "Open link" }),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath("selection-link.png") });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "SVG", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const stream = await (await download).createReadStream();
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) {
    if (!(chunk instanceof Uint8Array)) throw new Error("Expected SVG bytes");
    chunks.push(chunk);
  }
  const svg = Buffer.concat(chunks);
  await page.route("**/linked-export.svg", (r) =>
    r.fulfill({ contentType: "image/svg+xml", body: svg }),
  );
  await page.goto(new URL("/linked-export.svg", destination).href);
  await expect(page.locator("svg a")).toHaveAttribute("href", destination);
  await page.screenshot({ path: info.outputPath("linked-export.png") });
});
test("X-09: keyboard object picker reveals a section, remaps both duplicates and handles a deleted target", async ({
  page,
}, info) => {
  await blank(page);
  const id = await placeSticky(page);
  // Arrange an off-screen destination before exercising the complete keyboard journey.
  const frame = await page.evaluate(() => {
    const b = window.__blancoTest!;
    b.execute("core.node.create", {
      type: "core.section",
      exact: true,
      pose: { x: 2600, y: 700, w: 460, h: 320, r: 0 },
      texts: { title: "Reference frame" },
    });
    return b.selection()[0]!;
  });
  await page.mouse.click(450, 320);
  await editLink(page);
  const pick = page.getByRole("button", { name: "Link to object…" });
  await page.keyboard.press("Tab");
  for (let i = 0; i < 5 && !(await pick.evaluate((e) => e === document.activeElement)); i++)
    await page.keyboard.press("Tab");
  await expect(pick).toBeFocused();
  await pick.press("Enter");
  const filter = page.getByRole("textbox", { name: "Search objects" });
  await filter.fill("Reference frame");
  await page.screenshot({ path: info.outputPath("link-object.png") });
  await filter.press("Tab");
  await page.keyboard.press("Enter");
  await expect.poll(() => getLink(page, id)).toEqual({ kind: "node", id: frame });
  const open = page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Open link" });
  await open.focus();
  await open.press("Enter");
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.selection())).toEqual([frame]);
  await expect.poll(async () => (await projectNode(page, frame)).centerX).toBeLessThan(1440);
  await stage(page).press("Control+a");
  await stage(page).press("Control+d");
  await expect.poll(async () => (await scene(page)).nodes.length).toBe(4);
  const copies = (await scene(page)).nodes.filter((n) => n.id !== id && n.id !== frame);
  expect(copies.find((n) => n.type === "core.sticky")?.props["link"]).toEqual({
    kind: "node",
    id: copies.find((n) => n.type === "core.section")!.id,
  });
  await stage(page).press("Control+z");
  await page.evaluate((frame) => {
    window.__blancoTest!.execute("core.select.set", { ids: [frame] });
  }, frame);
  await stage(page).press("Delete");
  await stage(page).press("Shift+1");
  await page.evaluate((id) => {
    window.__blancoTest!.execute("core.select.set", { ids: [id] });
  }, id);
  const location = () =>
    page.evaluate(() => ({
      selection: window.__blancoTest!.selection(),
      camera: window.__blancoTest!.camera(),
    }));
  const before = await location();
  await open.click();
  await page.mouse.move(10, 100);
  await expect(page.locator("[data-blanco-notification]").getByRole("status")).toHaveText(
    "Linked object was removed",
  );
  expect(await location()).toEqual(before);
});
test("X-09: Enter edits a keyboard-focused linked sticky without opening a new page", async ({
  page,
  context,
}) => {
  await blank(page);
  const id = await placeSticky(page);
  await editLink(page);
  const url = page.getByRole("textbox", { name: "URL", exact: true });
  const href = new URL("/edit-reference", page.url()).href;
  await url.fill(href);
  // Let the user enter the sticky before the dismissed link dialog restores focus.
  const now = new Date("2026-01-01T12:00:00Z");
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
  await url.press("Enter");
  await expect.poll(() => getLink(page, id)).toEqual({ kind: "url", href });
  await page.mouse.click(750, 560);
  await stage(page).press("ArrowRight");
  await expect(page.locator("[data-blanco-keyboard-object]")).toBeFocused();
  await expect(page.locator("[data-blanco-keyboard-object]")).toHaveAttribute(
    "data-blanco-keyboard-object",
    id,
  );
  const pages = context.pages();
  await page.keyboard.press("Enter");
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeFocused();
  // Run the deferred dialog cleanup with the text editor already focused.
  await page.clock.runFor(32);
  await page.clock.resume();
  await expect(editor).toBeFocused();
  await editor.fill("Still editing");
  await editor.press("Escape");
  expect(context.pages()).toEqual(pages);
});

for (const key of ["Enter", "Escape"] as const) {
  test(`X-09: closing Link dialog with ${key} restores stage focus`, async ({ page }) => {
    await blank(page);
    const id = await placeSticky(page);
    await editLink(page);
    const url = page.getByRole("textbox", { name: "URL", exact: true });
    const href = new URL(`/focus-${key.toLowerCase()}`, page.url()).href;
    await url.fill(href);
    const previous = await getLink(page, id);
    await url.press(key);
    await expect
      .poll(() => getLink(page, id))
      .toEqual(key === "Enter" ? { kind: "url", href } : previous);
    await expect(page.getByRole("dialog", { name: "Link…" })).toHaveCount(0);
    await expect(stage(page)).toBeFocused();
  });
}
test("X-09: clicking a small linked rectangle selects it without opening its URL", async ({
  page,
  context,
}) => {
  await blank(page);
  const href = new URL("/small-reference", page.url()).href;
  const id = await page.evaluate((href) => {
    const b = window.__blancoTest!;
    const props = { link: { kind: "url", href } };
    b.execute("core.node.create", {
      type: "core.rect",
      exact: true,
      pose: { x: 420, y: 250, w: 32, h: 32, r: 0 },
      props,
    });
    const id = b.selection()[0]!;
    b.execute("core.select.set", { ids: [] });
    return id;
  }, href);
  const box = await projectNode(page, id);
  const icon = page.locator(`[data-blanco-link-icon="${id}"]`);
  await expect(icon).toBeVisible();
  expect((await icon.boundingBox())!.x).toBeGreaterThanOrEqual(box.x + box.width - 0.5);
  const pages = context.pages();
  await page.mouse.click(box.centerX, box.centerY);
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.selection())).toEqual([id]);
  await expect(
    page
      .getByRole("toolbar", { name: "Selection style" })
      .getByRole("button", { name: "Open link" }),
  ).toBeVisible();
  expect(context.pages()).toEqual(pages);
});
test.describe("phone links", () => {
  test.use(phoneViewport);
  test("X-09: Open link in the phone selection bar opens the saved destination", async ({
    page,
    context,
  }, info) => {
    await blank(page);
    const href = new URL("/phone-reference", page.url()).href;
    await page.getByRole("button", { name: "Sticky", exact: true }).tap();
    await page.touchscreen.tap(190, 280);
    await page.keyboard.press("Escape");
    const node = (await scene(page)).nodes[0]!;
    const box = await projectNode(page, node.id);
    await page.touchscreen.tap(box.centerX, box.centerY);
    await page
      .getByRole("toolbar", { name: "Object actions" })
      .getByRole("button", { name: "More selection actions", exact: true })
      .tap();
    await page.getByRole("button", { name: "Link…", exact: true }).tap();
    const url = page.getByRole("textbox", { name: "URL", exact: true });
    await url.fill(href);
    await url.press("Enter");
    const actions = page.getByRole("toolbar", { name: "Object actions" });
    await expect(actions.getByRole("button", { name: "Link", exact: true })).toBeVisible();
    await expect(actions.getByRole("button", { name: "Move to frame", exact: true })).toHaveCount(
      0,
    );
    await actions.getByRole("button", { name: "More selection actions" }).tap();
    const open = page.getByRole("dialog").getByRole("button", { name: "Open link", exact: true });
    await expect(open).toBeVisible();
    await page.screenshot({ path: info.outputPath("phone-link.png") });
    await context.route(href, (r) => r.fulfill({ body: "Reference" }));
    const pending = context.waitForEvent("page");
    await open.tap();
    await expect(await pending).toHaveURL(href);
  });
});

test("X-09: Undo restores a deleted sticky with its link to a removed section", async ({
  page,
}) => {
  await blank(page);
  const source = await placeSticky(page);
  const target = await page.evaluate(() => {
    const board = window.__blancoTest!;
    board.execute("core.node.create", {
      type: "core.section",
      exact: true,
      pose: { x: 800, y: 260, w: 300, h: 180, r: 0 },
      texts: { title: "Destination" },
    });
    return board.selection()[0]!;
  });
  await page.mouse.click(450, 320);
  await editLink(page);
  await page.getByRole("button", { name: "Link to object…" }).click();
  await page.getByRole("button", { name: "Destination", exact: true }).click();
  const link = { kind: "node", id: target };
  await expect.poll(() => getLink(page, source)).toEqual(link);
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Open link" })
    .click();
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.selection())).toEqual([target]);
  await stage(page).press("Delete");
  await expect.poll(async () => (await scene(page)).nodes.map((n) => n.id)).toEqual([source]);
  await page.mouse.click(450, 320);
  await stage(page).press("Delete");
  await expect.poll(async () => (await scene(page)).nodes.length).toBe(0);
  await stage(page).press("Control+z");
  await expect
    .poll(async () => (await scene(page)).nodes.map((n) => ({ id: n.id, link: n.props["link"] })))
    .toEqual([{ id: source, link }]);
});

for (const phone of [false, true]) {
  test.describe(phone ? "Phone link clearance" : "Desktop link clearance", () => {
    test.use(phone ? phoneViewport : { viewport: { width: 1440, height: 900 } });
    for (const type of ["core.rect", "core.sticky"]) {
      for (const zoom of [1, 0.25]) {
        const behaviour = phone
          ? "link stays outside the movable object"
          : "link clears the resize handle";
        test(`X-09: ${behaviour} on ${type} at ${String(zoom)} zoom`, async ({ page }, info) => {
          await blank(page);
          const id = await page.evaluate(
            ({ type, zoom }) => {
              const board = window.__blancoTest!;
              const props = { link: { kind: "url", href: "https://example.org/" } };
              board.execute("core.node.create", {
                type,
                exact: true,
                pose: { x: 0, y: 0, w: 160, h: 160, r: 0 },
                props,
              });
              const id = board.selection()[0]!;
              board.execute("core.view.set", {
                camera: { zoom, offsetX: 90, offsetY: 280 },
                selection: [id],
              });
              return id;
            },
            { type, zoom },
          );
          await waitForCameraSettled(page);
          const box = await projectNode(page, id);
          const corner = { x: box.x + box.width, y: box.y };
          const radius = size["selection.handleHit"] / 2;
          const icon = page.locator(`[data-blanco-link-icon="${id}"]`);
          await expect(icon).toBeVisible();
          const hit = (await icon.boundingBox())!;
          await page.screenshot({ path: info.outputPath("link-resize.png") });
          const start = { x: corner.x + 2, y: corner.y - 2 };
          const end = { x: corner.x + 28, y: corner.y - 28 };
          if (phone) {
            expect(hit.x).toBeGreaterThanOrEqual(corner.x);
            expect(hit.width).toBe(size["target.min"]);
            const handles = page.locator("[data-blanco-phone-handle]");
            await expect(handles).toHaveCount(zoom === 1 ? 4 : 1);
            for (const handle of await handles.all()) {
              const r = (await handle.boundingBox())!;
              expect(
                r.x + r.width <= hit.x ||
                  hit.x + hit.width <= r.x ||
                  r.y + r.height <= hit.y ||
                  hit.y + hit.height <= r.y,
              ).toBe(true);
            }
            // The body must still move, including when its projected width is below one touch target.
            const inside = { x: box.centerX, y: box.centerY };
            const moveTo = { x: inside.x + 28, y: inside.y - 28 };
            const touch = await page.context().newCDPSession(page);
            await touch.send("Input.dispatchTouchEvent", {
              type: "touchStart",
              touchPoints: [inside],
            });
            await touch.send("Input.dispatchTouchEvent", {
              type: "touchMove",
              touchPoints: [moveTo],
            });
            await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
            await touch.detach();
            await expect
              .poll(async () => (await scene(page)).nodes.find((n) => n.id === id)?.pose.x)
              .toBeGreaterThan(0);
            expect((await scene(page)).nodes.find((n) => n.id === id)?.pose).toMatchObject({
              w: 160,
              h: 160,
              r: 0,
            });
            return;
          }
          expect(hit.x >= corner.x + radius || hit.y + hit.height <= corner.y - radius).toBe(true);
          await drag(page, start.x, start.y, end.x, end.y);
          await expect
            .poll(async () => (await scene(page)).nodes.find((n) => n.id === id)?.pose.w)
            .toBeGreaterThan(160);
        });
      }
    }
  });
}
