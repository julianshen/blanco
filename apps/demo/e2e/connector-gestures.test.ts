import { expect, test, type Page } from "@playwright/test";
import type { Point, Pose, SceneNode } from "@blanco/model";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

const board = (page: Page) => page.getByRole("region", { name: "Whiteboard", exact: true });
const toolbar = (page: Page) => page.getByRole("toolbar", { name: "Board tools", exact: true });
const state = (page: Page) =>
  page.evaluate(() => {
    const demo = window.__blancoTest;
    if (!demo) throw new Error("The demo board is unavailable");
    return { scene: demo.snapshot(), writes: demo.writes(), selection: demo.selection() };
  });
const edge = async (page: Page) => (await state(page)).scene.edges[0];
const saved = (page: Page) =>
  expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
const centre = ({ x, y, w, h }: Pose): Point => ({ x: x + w / 2, y: y + h / 2 });
const east = ({ x, y, w, h }: Pose): Point => ({ x: x + w, y: y + h / 2 });
const west = ({ x, y, h }: Pose): Point => ({ x, y: y + h / 2 });
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

async function blank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await saved(page);
}

async function drag(page: Page, a: Point, b: Point, held?: () => Promise<void>): Promise<void> {
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await held?.();
  await page.mouse.up();
}

async function node(page: Page, type: string): Promise<SceneNode> {
  const found = (await state(page)).scene.nodes.find((item) => item.type === type);
  if (!found) throw new Error(`Missing ${type}`);
  return found;
}

async function objects(page: Page) {
  await blank(page);
  await toolbar(page).getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await saved(page);
  const sticky = await node(page, "core.sticky");
  await drag(page, centre(sticky.pose), { x: 340, y: 420 });
  await saved(page);
  await toolbar(page).getByRole("button", { name: "Shapes", exact: true }).click();
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await saved(page);
  const rectangle = await node(page, "core.rect");
  await drag(page, centre(rectangle.pose), { x: 900, y: 420 });
  await saved(page);
  return { sticky: await node(page, "core.sticky"), rectangle: await node(page, "core.rect") };
}

async function connector(page: Page): Promise<void> {
  await toolbar(page).getByRole("button", { name: "Connector", exact: true }).click();
}

async function click(page: Page, { x, y }: Point): Promise<void> {
  await page.mouse.click(x, y);
}

const canvasAlpha = (page: Page, point: Point, layer: number) =>
  board(page)
    .locator("canvas")
    .nth(layer)
    .evaluate((element: HTMLCanvasElement, { x, y }) => {
      const rect = element.getBoundingClientRect();
      return (
        element
          .getContext("2d")
          ?.getImageData(
            Math.round(((x - rect.x) * element.width) / rect.width),
            Math.round(((y - rect.y) * element.height) / rect.height),
            1,
            1,
          ).data[3] ?? 0
      );
    }, point);

test("G-21 hard rule 6: a body-to-body drag attaches once and follows a move", async ({
  page,
}, info) => {
  const { sticky, rectangle } = await objects(page);
  const before = await state(page);
  await connector(page);
  const source = east(sticky.pose);
  await page.mouse.move(centre(sticky.pose).x, centre(sticky.pose).y);
  await expect
    .poll(() => canvasAlpha(page, { x: source.x + 3, y: source.y }, 1))
    .toBeGreaterThan(0);
  await drag(page, centre(sticky.pose), centre(rectangle.pose), async () => {
    expect(await state(page)).toEqual(before);
    const destination = west(rectangle.pose);
    await expect
      .poll(() => canvasAlpha(page, { x: destination.x - 3, y: destination.y - 3 }, 1))
      .toBeGreaterThan(0);
  });
  await expect
    .poll(() => edge(page))
    .toMatchObject({
      a: { kind: "bound", target: sticky.id, portId: "e" },
      b: { kind: "bound", target: rectangle.id, portId: "w" },
      props: { endArrow: "arrow" },
    });
  await saved(page);
  expect((await state(page)).writes).toBe(before.writes + 1);
  const oldMiddle = middle(east(sticky.pose), west(rectangle.pose));
  await expect.poll(() => canvasAlpha(page, oldMiddle, 0)).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath("connector-before-move.png") });
  await toolbar(page).getByRole("button", { name: "Select", exact: true }).click();
  const start = centre(sticky.pose);
  await drag(page, start, { x: start.x, y: start.y + 160 });
  await saved(page);
  const moved = await node(page, "core.sticky");
  expect(moved.pose.y).toBe(sticky.pose.y + 160);
  const newMiddle = middle(east(moved.pose), west(rectangle.pose));
  await expect.poll(() => canvasAlpha(page, newMiddle, 0)).toBeGreaterThan(0);
  await expect.poll(() => canvasAlpha(page, oldMiddle, 0)).toBe(0);
  await page.screenshot({ path: info.outputPath("connector-after-move.png") });
  await click(page, newMiddle);
  await expect.poll(async () => (await state(page)).selection).toEqual([(await edge(page))?.id]);
  await expect
    .poll(() => canvasAlpha(page, { x: east(moved.pose).x + 3, y: east(moved.pose).y - 3 }, 1))
    .toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath("connector-selected.png") });
});

test("G-21 hard rules 6 and 12: click two bodies; Escape cancels a new preview", async ({
  page,
}) => {
  const { sticky, rectangle } = await objects(page);
  await connector(page);
  const before = (await state(page)).writes;
  await click(page, centre(sticky.pose));
  await page.mouse.move(centre(rectangle.pose).x, centre(rectangle.pose).y);
  expect((await state(page)).writes).toBe(before);
  await page.keyboard.press("Escape");
  await expect(toolbar(page).getByRole("button", { name: "Select", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect((await state(page)).scene.edges).toEqual([]);
  expect((await state(page)).writes).toBe(before);
  await connector(page);
  await click(page, centre(sticky.pose));
  await click(page, centre(rectangle.pose));
  await expect
    .poll(() => edge(page))
    .toMatchObject({
      a: { kind: "bound", target: sticky.id },
      b: { kind: "bound", target: rectangle.id },
    });
  await saved(page);
  expect((await state(page)).writes).toBe(before + 1);
});

test("G-22 hard rule 12: select a thin line beside its stroke and see the endpoint handles", async ({
  page,
}) => {
  await blank(page);
  await connector(page);
  await click(page, { x: 340, y: 420 });
  await click(page, { x: 850, y: 420 });
  await saved(page);
  const created = await edge(page);
  if (!created) throw new Error("Missing connector");
  await toolbar(page).getByRole("button", { name: "Select", exact: true }).click();
  await click(page, { x: 600, y: 500 });
  await click(page, { x: 600, y: 425 });
  await expect.poll(async () => (await state(page)).selection).toEqual([created.id]);
  await expect.poll(() => canvasAlpha(page, { x: 340, y: 417 }, 1)).toBeGreaterThan(0);
  await expect.poll(() => canvasAlpha(page, { x: 850, y: 417 }, 1)).toBeGreaterThan(0);
});

test("G-21 hard rule 12: Connect to opens a named, keyboard-operable list", async ({ page }) => {
  const { sticky, rectangle } = await objects(page);
  await click(page, centre(sticky.pose));
  const before = (await state(page)).writes;
  await page.keyboard.press("Alt+Enter");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Edit selected text" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(
    page
      .getByRole("toolbar", { name: "Selection style" })
      .getByRole("button", { name: "Selection actions", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("c");
  await expect(page.getByRole("menuitem", { name: "Connect to…" })).toBeFocused();
  await page.keyboard.press("Enter");
  const choices = page.getByRole("dialog", { name: "Connect to…" });
  const target = choices.getByRole("button", { name: "Rectangle", exact: true });
  await expect(choices.getByRole("group", { name: "Outside frames" })).toBeVisible();
  await expect(target).toBeFocused();
  await page.keyboard.press("Enter");
  await expect
    .poll(() => edge(page))
    .toMatchObject({
      a: { kind: "bound", target: sticky.id },
      b: { kind: "bound", target: rectangle.id },
    });
  await expect(
    page.getByRole("status").filter({ hasText: "Sticky note connects to Rectangle" }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Connector from Sticky note to Rectangle" }),
  ).toBeFocused();
  await saved(page);
  expect((await state(page)).writes).toBe(before + 1);
});

test("N12 G-22 C-04: deleting a node removes its connector and Undo restores both", async ({
  page,
}, info) => {
  const { sticky, rectangle } = await objects(page);
  await connector(page);
  const start = east(sticky.pose);
  const end = west(rectangle.pose);
  await drag(page, start, end);
  await expect
    .poll(() => edge(page))
    .toMatchObject({
      a: { kind: "bound", target: sticky.id, portId: "e" },
      b: { kind: "bound", target: rectangle.id, portId: "w" },
    });
  await toolbar(page).getByRole("button", { name: "Select", exact: true }).click();
  const from = centre(rectangle.pose);
  await drag(page, from, { x: from.x, y: from.y + 160 });
  await saved(page);
  const moved = await node(page, "core.rect");
  expect(moved.pose.y).toBe(rectangle.pose.y + 160);
  const beforeDelete = await state(page);
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Selection actions", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  await expect.poll(async () => (await state(page)).scene.edges).toEqual([]);
  await expect
    .poll(async () => (await state(page)).scene.nodes.map(({ id }) => id))
    .toEqual([sticky.id]);
  await saved(page);
  expect((await state(page)).writes).toBe(beforeDelete.writes + 1);
  await page.screenshot({ path: info.outputPath("N12-deleted-node-and-connector.png") });
  await click(page, { x: 600, y: 720 });
  await page.keyboard.press("ControlOrMeta+z");
  await saved(page);
  await expect.poll(async () => (await state(page)).scene.edges).toEqual(beforeDelete.scene.edges);
  expect((await state(page)).scene.nodes).toEqual(beforeDelete.scene.nodes);
  expect((await state(page)).writes).toBe(beforeDelete.writes + 2);
  await page.screenshot({ path: info.outputPath("N12-undo-restored-node-and-connector.png") });
});

test("G-21 and G-22 hard rule 12: phone opens the target list and taps beside a connector", async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error("Missing demo URL");
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    await page.goto("/");
    await page
      .getByRole("region", { name: "Examples" })
      .getByRole("button", { name: "ER tables" })
      .tap();
    await saved(page);
    const customers = (await state(page)).scene.nodes.find(({ id }) => id === "customers");
    if (!customers) throw new Error("Missing Customers table");
    const camera = await page.evaluate(() => window.__blancoTest!.camera());
    await page.touchscreen.tap(
      (customers.pose.x + 40) * camera.zoom + camera.offsetX,
      (customers.pose.y + 60) * camera.zoom + camera.offsetY,
    );
    await expect.poll(async () => (await state(page)).selection).toEqual([customers.id]);
    await page.getByRole("button", { name: "More selection actions" }).tap({ timeout: 5000 });
    await page.getByRole("button", { name: "Connect to…", exact: true }).tap();
    const tools = page.getByRole("toolbar", { name: "Connector tools" });
    await tools.getByRole("button", { name: "Choose by name" }).tap();
    await page
      .getByRole("dialog", { name: "Connect to…" })
      .getByRole("button", { name: /Orders/ })
      .tap();
    await expect
      .poll(async () =>
        (await state(page)).scene.edges.some(
          ({ a, b }) =>
            a.kind === "bound" &&
            b.kind === "bound" &&
            a.target === "customers" &&
            b.target === "orders",
        ),
      )
      .toBe(true);
    await expect(page.getByRole("status", { name: "Phone board feedback" })).toContainText(
      /Customers.* connects to .*Orders/,
    );

    await blank(page);
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Connector", exact: true }).tap();
    await page.touchscreen.tap(80, 260);
    await page.touchscreen.tap(300, 260);
    await expect.poll(async () => (await state(page)).scene.edges.length).toBe(1);
    await page.touchscreen.tap(200, 340);
    await page.touchscreen.tap(190, 280);
    await expect.poll(async () => (await state(page)).selection).toEqual([(await edge(page))?.id]);
  } finally {
    await page.close();
  }
});

test("G-21 hard rule 6: Connect to preselects the source and accepts a click on the canvas", async ({
  page,
}) => {
  const { sticky, rectangle } = await objects(page);
  await click(page, centre(sticky.pose));
  const before = (await state(page)).writes;
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Selection actions", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Connect to…" }).click();
  await click(page, centre(rectangle.pose));
  await expect
    .poll(() => edge(page))
    .toMatchObject({
      a: { kind: "bound", target: sticky.id },
      b: { kind: "bound", target: rectangle.id },
    });
  await expect(page.getByRole("dialog", { name: "Connect to…" })).toHaveCount(0);
  await saved(page);
  expect((await state(page)).writes).toBe(before + 1);

  await click(page, centre(rectangle.pose));
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details", exact: true })
    .click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Position and size" }).click();
  const height = inspector.getByLabel("H", { exact: true });
  await height.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(String(rectangle.pose.h + 60));
  await page.keyboard.press("Enter");
  await saved(page);
  const resized = await node(page, "core.rect");
  expect(resized.pose.h).toBe(rectangle.pose.h + 60);
  const oldMid = middle(east(sticky.pose), west(rectangle.pose));
  const resizedMid = middle(east(sticky.pose), west(resized.pose));
  await expect.poll(() => canvasAlpha(page, resizedMid, 0)).toBeGreaterThan(0);
  await expect.poll(() => canvasAlpha(page, oldMid, 0)).toBe(0);
});

test("N4: Delete in the connector selection bar removes one connector and Undo restores it", async ({
  page,
}, info) => {
  await blank(page);
  await connector(page);
  await click(page, { x: 320, y: 440 });
  await click(page, { x: 800, y: 440 });
  await saved(page);
  const before = await state(page);
  await click(page, { x: 590, y: 445 });
  const remove = page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Delete", exact: true });
  await expect(remove).toBeVisible();
  await page.screenshot({ path: info.outputPath("N4-connector-delete-action.png") });
  await remove.click();
  await expect.poll(async () => (await state(page)).scene.edges).toEqual([]);
  await saved(page);
  expect((await state(page)).writes).toBe(before.writes + 1);
  await click(page, { x: 600, y: 720 });
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await state(page)).scene.edges).toEqual(before.scene.edges);
});

test("N11 hard rule 6: a selected endpoint moves, binds to a port, and detaches in single writes", async ({
  page,
}, info) => {
  const { rectangle } = await objects(page);
  await connector(page);
  const start = { x: 340, y: 620 };
  const end = { x: 740, y: 620 };
  const free = { x: 740, y: 510 };
  const port = west(rectangle.pose);
  await click(page, start);
  await click(page, end);
  await saved(page);
  const before = await state(page);
  const id = before.scene.edges[0]?.id;
  const whole = () => state(page);
  await click(page, middle(start, end));
  await drag(page, end, free, async () => {
    expect((await whole()).scene.edges).toEqual(before.scene.edges);
    expect((await whole()).writes).toBe(before.writes);
  });
  await expect.poll(() => edge(page)).toMatchObject({ id, b: { kind: "point", ...free } });
  await saved(page);
  expect((await whole()).writes).toBe(before.writes + 1);

  await drag(page, free, port);
  await expect
    .poll(() => edge(page))
    .toMatchObject({
      id,
      b: { kind: "bound", target: rectangle.id, portId: "w" },
    });
  await saved(page);
  expect((await whole()).writes).toBe(before.writes + 2);
  await page.screenshot({ path: info.outputPath("N11-endpoint-reattached.png") });

  await drag(page, port, end);
  await expect.poll(() => edge(page)).toMatchObject({ id, b: { kind: "point", ...end } });
  await saved(page);
  expect((await whole()).writes).toBe(before.writes + 3);
  await page.screenshot({ path: info.outputPath("N11-endpoint-free.png") });
});

test("N15: automatic ports reroute after a move and exact port input stays pinned", async ({
  page,
}, info) => {
  const { sticky, rectangle } = await objects(page);
  await connector(page);
  await drag(page, centre(sticky.pose), centre(rectangle.pose));
  await saved(page);
  const attached = await edge(page);
  expect(attached).toMatchObject({
    a: { kind: "bound", portId: "e" },
    b: { kind: "bound", portId: "w" },
  });

  await drag(page, centre(rectangle.pose), { x: 110, y: centre(rectangle.pose).y });
  await saved(page);
  const moved = await node(page, "core.rect");
  const shortest = middle(west(sticky.pose), east(moved.pose));
  await expect.poll(() => canvasAlpha(page, shortest, 0)).toBeGreaterThan(0);
  // Far-side endpoints would draw through the sticky. The line now ends at its west boundary.
  await click(page, shortest);
  await expect.poll(async () => (await state(page)).selection).toEqual([attached?.id]);
  await expect
    .poll(() => canvasAlpha(page, { x: west(sticky.pose).x - 3, y: shortest.y }, 1))
    .toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath("N15-shortest-ports-after-move.png") });

  await connector(page);
  await drag(page, east(sticky.pose), west(moved.pose));
  await saved(page);
  const pinned = (await state(page)).scene.edges.at(-1);
  expect(pinned).toMatchObject({
    a: { kind: "bound", portId: "e" },
    b: { kind: "bound", portId: "w" },
  });
  const pinnedStart = east(sticky.pose);
  await expect
    .poll(() => canvasAlpha(page, { x: pinnedStart.x + 3, y: pinnedStart.y }, 1))
    .toBeGreaterThan(0);
});

test("TASK-138 N4: Select all and Delete removes stickies and free-ended connectors in one undoable write", async ({
  page,
}, info) => {
  await blank(page);
  for (const x of [340, 900]) {
    await toolbar(page).getByRole("button", { name: "Sticky note", exact: true }).click();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Edit text" })).toBeFocused();
    await page.keyboard.press("Escape");
    await saved(page);
    const sticky = (await state(page)).scene.nodes.at(-1);
    if (!sticky) throw new Error("Missing inserted sticky");
    await drag(page, centre(sticky.pose), { x, y: 390 });
    await saved(page);
  }

  const [first, second] = (await state(page)).scene.nodes;
  if (!first || !second) throw new Error("Missing stickies");
  await connector(page);
  await drag(page, centre(first.pose), centre(second.pose));
  await saved(page);
  await connector(page);
  await drag(page, { x: 350, y: 620 }, { x: 830, y: 620 });
  await saved(page);

  const before = await state(page);
  expect(before.scene.edges.map(({ a, b }) => [a.kind, b.kind])).toEqual([
    ["bound", "bound"],
    ["point", "point"],
  ]);
  await click(page, { x: 620, y: 740 });
  await page.keyboard.press("ControlOrMeta+a");
  const allIds = [...before.scene.nodes, ...before.scene.edges].map(({ id }) => id).sort();
  await expect.poll(async () => [...(await state(page)).selection].sort()).toEqual(allIds);

  await page.keyboard.press("Delete");
  await saved(page);
  await expect
    .poll(async () => {
      const { scene, writes } = await state(page);
      return { nodes: scene.nodes, edges: scene.edges, writes };
    })
    .toEqual({ nodes: [], edges: [], writes: before.writes + 1 });
  await page.screenshot({ path: info.outputPath("N4-select-all-deleted.png") });

  await page.keyboard.press("ControlOrMeta+z");
  await saved(page);
  await expect
    .poll(async () => {
      const { scene, writes } = await state(page);
      return {
        ids: [...scene.nodes, ...scene.edges].map(({ id }) => id).sort(),
        writes,
      };
    })
    .toEqual({ ids: allIds, writes: before.writes + 2 });
  await page.screenshot({ path: info.outputPath("N4-select-all-undo.png") });
});

for (const action of ["shortcut", "paste", "menu"] as const) {
  test(`M1 R-30: ${action} copies a connected sticky alone into view`, async ({
    page,
    context,
  }, info) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const { sticky, rectangle } = await objects(page);
    await connector(page);
    await drag(page, centre(sticky.pose), centre(rectangle.pose));
    await saved(page);
    await click(page, centre(sticky.pose));
    if (action === "paste") {
      await page.keyboard.press("ControlOrMeta+c");
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toContain("blanco-fragment");
      await page.keyboard.press("ControlOrMeta+v");
    } else if (action === "menu") {
      await page
        .getByRole("toolbar", { name: "Selection style" })
        .getByRole("button", { name: "Selection actions", exact: true })
        .click();
      await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
    } else await page.keyboard.press("ControlOrMeta+d");
    await expect.poll(async () => (await state(page)).scene.nodes.length).toBe(3);
    const { scene } = await state(page);
    expect(scene.edges).toHaveLength(1);
    const copy = scene.nodes.find((n) => n.id !== sticky.id && n.id !== rectangle.id);
    if (!copy) throw new Error("Missing sticky copy");
    const p = copy.pose;
    if (action === "paste") {
      expect(
        p.x >= sticky.pose.x + sticky.pose.w ||
          p.x + p.w <= sticky.pose.x ||
          p.y >= sticky.pose.y + sticky.pose.h ||
          p.y + p.h <= sticky.pose.y,
      ).toBe(true);
    } else {
      expect(p).toMatchObject({ x: sticky.pose.x + 16, y: sticky.pose.y + 16 });
    }
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.x + p.w).toBeLessThanOrEqual(1440);
    expect(p.y + p.h).toBeLessThanOrEqual(900);
    await page.screenshot({ path: info.outputPath(`M1-${action}.png`) });
    if (action === "menu") {
      await expect(page.getByText("Duplicated 1 object", { exact: true })).toBeVisible();
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(async () => (await state(page)).scene.nodes.length).toBe(2);
      await click(page, centre(sticky.pose));
      await expect.poll(async () => (await state(page)).selection).toContain(sticky.id);
      await page.keyboard.down("Shift");
      await click(page, centre(rectangle.pose));
      await page.keyboard.up("Shift");
      await page
        .getByRole("toolbar", { name: "Selection style" })
        .getByRole("button", { name: "Selection actions", exact: true })
        .click();
      await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
      await expect(page.getByText("Duplicated 3 objects", { exact: true })).toBeVisible();
      expect((await state(page)).scene.edges).toHaveLength(2);
    }
  });
}

test("M2: dragging over the body highlights the receiver and commits its best port once", async ({
  page,
}, info) => {
  const { rectangle } = await objects(page);
  const start = { x: 460, y: 420 },
    end = { x: 640, y: 550 };
  await connector(page);
  await click(page, start);
  await click(page, end);
  await saved(page);
  await click(page, middle(start, end));
  const before = await state(page);
  const outline = { x: rectangle.pose.x + 20, y: rectangle.pose.y };
  await drag(page, end, centre(rectangle.pose), async () => {
    await expect.poll(() => canvasAlpha(page, outline, 1)).toBeGreaterThan(0);
    expect((await state(page)).writes).toBe(before.writes);
    await page.screenshot({ path: info.outputPath("M2-body-hover.png") });
  });
  await expect
    .poll(() => edge(page))
    .toMatchObject({
      b: { kind: "bound", target: rectangle.id, portId: "w" },
      props: { autoEnd: true },
    });
  await saved(page);
  expect((await state(page)).writes).toBe(before.writes + 1);
  await expect.poll(() => canvasAlpha(page, outline, 1)).toBe(0);
});

test("M2: a locked receiver leaves the end free even over its explicit port", async ({ page }) => {
  const { rectangle } = await objects(page);
  const noPort = { x: 850, y: 650 };
  await toolbar(page).getByRole("button", { name: "Text", exact: true }).click();
  await click(page, noPort);
  await expect(page.getByRole("textbox", { name: "Edit text" })).toBeFocused();
  await page.keyboard.type("No connector ports");
  await page.keyboard.press("Escape");
  const text = await node(page, "core.text");
  await click(page, centre(rectangle.pose));
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Selection actions", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Lock", exact: true }).click();
  await expect.poll(async () => (await node(page, "core.rect")).locked).toBe(true);
  await connector(page);
  const start = { x: 460, y: 420 },
    end = { x: 640, y: 550 };
  await click(page, start);
  await click(page, end);
  await saved(page);
  await click(page, middle(start, end));
  const port = west(rectangle.pose);
  await drag(page, end, port, async () => {
    await expect
      .poll(() => canvasAlpha(page, { x: rectangle.pose.x + 20, y: rectangle.pose.y }, 1))
      .toBe(0);
  });
  await expect.poll(() => edge(page)).toMatchObject({ b: { kind: "point", ...port } });
  await drag(page, port, noPort, async () => {
    // Wait for the moving handle before inspecting the portless target.
    await expect.poll(() => canvasAlpha(page, noPort, 1)).toBeGreaterThan(0);
    await expect.poll(() => canvasAlpha(page, { x: text.pose.x + 10, y: text.pose.y }, 1)).toBe(0);
  });
  await expect.poll(() => edge(page)).toMatchObject({ b: { kind: "point", ...noPort } });
});

test("M1 R-30: copying an explicitly selected edge freezes its current endpoints after a target moves", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { sticky, rectangle } = await objects(page);
  await connector(page);
  await drag(page, centre(sticky.pose), centre(rectangle.pose));
  await saved(page);
  const target = { x: centre(rectangle.pose).x, y: centre(rectangle.pose).y + 80 };
  await drag(page, centre(rectangle.pose), target);
  await saved(page);
  const start = east(sticky.pose),
    end = west((await node(page, "core.rect")).pose);
  await click(page, middle(start, end));
  await expect.poll(async () => (await state(page)).selection).toEqual([(await edge(page))?.id]);
  await page.keyboard.press("ControlOrMeta+c");
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain("blanco-fragment");
  const raw = await page.evaluate(() => navigator.clipboard.readText());
  expect(JSON.parse(raw)).toMatchObject({
    nodes: [],
    edges: [{ a: { kind: "point", ...start }, b: { kind: "point", ...end } }],
  });
  await page.keyboard.press("ControlOrMeta+v");
  await expect.poll(async () => (await state(page)).scene.edges).toHaveLength(2);
  const pasted = (await state(page)).scene.edges[1];
  if (pasted?.a.kind !== "point" || pasted.b.kind !== "point")
    throw new Error("Expected free endpoints");
  expect(pasted.b.x - pasted.a.x).toBe(end.x - start.x);
  expect(pasted.b.y - pasted.a.y).toBe(end.y - start.y);
  expect(pasted.a).not.toEqual({ kind: "point", ...start });
});

test("K12: automatic creation and reattachment use an unused receiver port", async ({ page }) => {
  const { rectangle } = await objects(page);
  await connector(page);
  await drag(page, { x: 480, y: 420 }, centre(rectangle.pose));
  await connector(page);
  await drag(page, { x: 480, y: 430 }, centre(rectangle.pose));
  const ports = async () =>
    (await state(page)).scene.edges.map(({ b }) => (b.kind === "bound" ? b.portId : null));
  await expect.poll(ports).toHaveLength(2);
  expect(new Set(await ports()).size).toBe(2);
  await connector(page);
  const a = { x: 450, y: 480 },
    b = { x: 700, y: 580 };
  await click(page, a);
  await click(page, b);
  await click(page, middle(a, b));
  await drag(page, b, centre(rectangle.pose));
  await expect.poll(ports).not.toContain(null);
  expect(new Set(await ports()).size).toBe(3);
  await page.screenshot({ path: test.info().outputPath(`K12-ports.png`) });
});
