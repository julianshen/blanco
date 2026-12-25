import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import type { Point, Scene, SceneEdge } from "@blanco/model";
import { fieldPortId, tableEntity, tableFields } from "@blanco/plugin-table/rules";
import type {} from "../src/index";
import type {} from "../src/board-views";
import type {} from "./architecture-page";
import type {} from "./fab-page";
import type {} from "./flow-page";
import type {} from "./org-page";
import type {} from "./rack-page";
import type {} from "./sequence-page";
import type {} from "./table-page";
import type {} from "./workshop-page";

interface View {
  readonly page: Page;
  readonly phone: boolean;
}

type Fixture = "demo" | "arch" | "fab" | "flow" | "org" | "rack" | "sequence" | "workshop";
interface Snapshot {
  readonly scene: Scene;
  readonly commits: number;
  readonly submissions: number;
}

function fixtureState(page: Page, fixture: Fixture): Promise<Snapshot> {
  return page.evaluate((name) => {
    if (name === "demo") {
      const demo = window.__blancoTest;
      if (!demo) throw new Error("Missing demo probe");
      return { scene: demo.snapshot(), commits: demo.writes(), submissions: demo.writes() };
    }
    const probe = {
      arch: window.__arch,
      fab: window.__fab,
      flow: window.__flow,
      org: window.__org,
      rack: window.__rack,
      sequence: window.__sequence,
      workshop: window.__workshop,
    }[name];
    if (!probe) throw new Error(`Missing ${name} fixture`);
    const { scene, seq } = probe.scene();
    return { scene, commits: seq, submissions: probe.submitted().length };
  }, fixture);
}

async function openFixture(page: Page, path: string, fixture: Fixture): Promise<Snapshot> {
  if (fixture === "demo") {
    await page.goto("/");
    await press(
      { page, phone: page.viewportSize()?.width === 390 },
      page.getByRole("region", { name: "Examples" }).getByRole("button", { name: path }),
    );
    await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  } else {
    await page.goto(`/e2e/${path}`);
  }
  await expect
    .poll(async () => {
      try {
        return (await fixtureState(page, fixture)).scene.nodes.length;
      } catch {
        return 0;
      }
    })
    .toBeGreaterThan(0);
  return fixtureState(page, fixture);
}

function panel({ page, phone }: View): Locator {
  return phone ? page.getByRole("dialog") : page.getByRole("complementary", { name: "Inspector" });
}

async function expandPluginSheet(view: View): Promise<void> {
  if (view.phone) await press(view, panel(view).getByRole("button", { name: "Expand sheet" }));
}

async function openPosition(view: View): Promise<void> {
  if (view.phone) {
    await press(view, view.page.getByRole("button", { name: "More selection actions" }));
    await press(view, view.page.getByRole("button", { name: "Details", exact: true }));
  }
  if (!view.phone && !(await panel(view).isVisible())) {
    await view.page
      .getByRole("toolbar", { name: "Selection style" })
      .getByRole("button", { name: "Details" })
      .click();
  }
  const toggle = panel(view).getByRole("button", { name: "Position and size" });
  if ((await toggle.count()) === 0) return;
  if ((await toggle.getAttribute("aria-expanded")) === "true") return;
  await press(view, toggle);
}

async function target({ phone }: View, control: Locator): Promise<void> {
  await expect(control).toBeVisible();
  if (!phone) return;
  const bounds = await control.boundingBox();
  if (!bounds) throw new Error("Phone target has no bounding box");
  expect(bounds.width, `${control.toString()} width in CSS px`).toBeGreaterThanOrEqual(44);
  expect(bounds.height, `${control.toString()} height in CSS px`).toBeGreaterThanOrEqual(44);
}

async function press(view: View, control: Locator): Promise<void> {
  await target(view, control);
  if (view.phone) await control.tap();
  else await control.click();
}

async function choose(view: View, control: Locator, value: string): Promise<void> {
  await target(view, control);
  await control.selectOption(value);
}

async function field(view: View, control: Locator, value: string): Promise<void> {
  await target(view, control);
  await control.fill(value);
}

async function at(locator: Locator, fx = 0.5, fy = 0.5): Promise<Point> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  if (!box) throw new Error("Missing gesture target bounds");
  return { x: box.x + box.width * fx, y: box.y + box.height * fy };
}

async function offset(locator: Locator, x: number, y: number): Promise<Point> {
  const topLeft = await at(locator, 0, 0);
  return { x: topLeft.x + x, y: topLeft.y + y };
}

async function drag(
  page: Page,
  from: Point,
  to: Point,
  beforeRelease: () => Promise<void>,
): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await beforeRelease();
  await page.mouse.up();
}

async function asPhone(
  browser: Browser,
  baseURL: string | undefined,
  run: (view: View) => Promise<void>,
): Promise<void> {
  const phone = await browser.newPage({
    ...(baseURL === undefined ? {} : { baseURL }),
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    await run({ page: phone, phone: true });
  } finally {
    await phone.close();
  }
}

interface Parity {
  readonly name: string;
  readonly fixture: Fixture;
  readonly path: string;
  drag(page: Page, noCommit: () => Promise<void>): Promise<void>;
  readonly alternative: (view: View) => Promise<void>;
  prepare?(view: View): Promise<void>;
  readonly outcome: (scene: Scene) => unknown;
  readonly expected: unknown;
}

function parity(testCase: Parity): void {
  const { fixture, name, path, expected, outcome, alternative } = testCase;
  test(`TASK-67: ${name} commits the same result by drag and by desktop and phone controls`, async ({
    page,
    browser,
    baseURL,
  }) => {
    const read = (view: Page) => fixtureState(view, fixture);
    const once = async (view: Page, before: Snapshot): Promise<Snapshot> => {
      await expect.poll(async () => (await read(view)).commits).toBe(before.commits + 1);
      const after = await read(view);
      expect(after.submissions).toBe(before.submissions + 1);
      if (fixture === "demo") {
        await expect(view.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
      }
      expect(outcome(after.scene)).toEqual(expected);
      return after;
    };
    const open = async (view: View): Promise<Snapshot> => {
      await openFixture(view.page, path, fixture);
      await testCase.prepare?.(view);
      if (fixture === "demo") {
        await expect(view.page.getByRole("status", { name: "Save state" })).toHaveText(
          "Saved locally",
        );
      }
      return read(view.page);
    };
    const initial = await open({ page, phone: false });
    expect(outcome(initial.scene)).not.toEqual(expected);
    await testCase.drag(page, async () => {
      expect(await read(page)).toEqual(initial);
    });
    const dragged = await once(page, initial);
    const verify = async (view: View): Promise<void> => {
      const before = await open(view);
      expect(outcome(before.scene)).not.toEqual(expected);
      await alternative(view);
      const committed = await once(view.page, before);
      expect(committed.scene.nodes).toEqual(dragged.scene.nodes);
      expect(committed.scene.edges).toEqual(dragged.scene.edges);
    };
    await verify({ page, phone: false });
    await asPhone(browser, baseURL, verify);
  });
}

function record(scene: Scene, id: string) {
  const node = scene.nodes.find((candidate) => candidate.id === id);
  if (!node) throw new Error(`Missing node ${id}`);
  return node;
}

async function domDrag(
  page: Page,
  source: string,
  destination: string,
  noCommit: () => Promise<void>,
  fy = 0.5,
): Promise<void> {
  await drag(
    page,
    await at(page.locator(source)),
    await at(page.locator(destination), 0.5, fy),
    noCommit,
  );
}

parity({
  name: "Org reporting-line reparent",
  fixture: "org",
  path: "org.html?surface=dom",
  drag: (page, noCommit) =>
    domDrag(page, '[data-org-position="pos-eng"]', '[data-org-position="pos-pm"]', noCommit),
  async alternative(view) {
    const { page } = view;
    await press(view, page.locator('[data-org-position="pos-eng"]'));
    await expandPluginSheet(view);
    const inspector = panel(view);
    await press(view, inspector.getByRole("button", { name: "Change manager" }));
    await field(
      view,
      inspector.getByRole("searchbox", { name: "Search manager" }),
      "Product director",
    );
    await press(view, inspector.getByRole("button", { name: /Product director/ }));
    await press(view, inspector.getByRole("button", { name: "Confirm move" }));
  },
  outcome: (scene) => record(scene, "pos-eng").props["managerId"],
  expected: "pos-pm",
});

parity({
  name: "Workshop theme assignment",
  fixture: "workshop",
  path: "workshop.html",
  drag: (page, noCommit) =>
    domDrag(
      page,
      '[data-workshop-sticky="idea-1"]',
      '[data-workshop-theme="theme-street"]',
      noCommit,
    ),
  async alternative(view) {
    await press(view, view.page.locator('[data-workshop-sticky="idea-1"]'));
    await expandPluginSheet(view);
    await choose(view, panel(view).getByRole("combobox", { name: "Theme" }), "theme-street");
  },
  outcome: (scene) => record(scene, "idea-1").props["themeId"],
  expected: "theme-street",
});

parity({
  name: "Flow swimlane assignment",
  fixture: "flow",
  path: "flow.html",
  async drag(page, noCommit) {
    const lane = await offset(page.locator('[data-flow-lane="lane-author"]'), 80, 85);
    await drag(page, await at(page.locator('[data-flow-step="step-review"]')), lane, noCommit);
  },
  async alternative(view) {
    await press(view, view.page.locator('[data-flow-step="step-review"]'));
    await expandPluginSheet(view);
    await choose(
      view,
      panel(view).getByRole("combobox", { name: "Lane", exact: true }),
      "lane-author",
    );
  },
  outcome: (scene) => record(scene, "step-review").props["laneId"],
  expected: "lane-author",
});

parity({
  name: "Architecture boundary placement",
  fixture: "arch",
  path: "architecture.html",
  async drag(page, noCommit) {
    const boundary = await at(page.locator('[data-arch-boundary="b-app"]'), 0.5, 0);
    await drag(
      page,
      await at(page.locator('[data-arch-node="wrk-img"]')),
      { x: boundary.x, y: boundary.y + 20 },
      noCommit,
    );
  },
  async alternative(view) {
    await press(view, view.page.locator('[data-arch-node="wrk-img"]'));
    await expandPluginSheet(view);
    await choose(
      view,
      panel(view).getByRole("combobox", { name: "Boundary", exact: true }),
      "b-app",
    );
  },
  outcome: (scene) => record(scene, "wrk-img").parentId,
  expected: "b-app",
});

const walking = "TR-46 Walking time";
const offlineMap = "TR-41 Offline route map";
async function moveCard(
  view: View,
  destination: string,
  position: "Before TR-41 Offline route map" | "Last",
): Promise<void> {
  await press(view, view.page.getByRole("button", { name: walking, exact: true }));
  await expandPluginSheet(view);
  const inspector = panel(view);
  await press(view, inspector.getByRole("button", { name: "Move to" }));
  await choose(view, inspector.getByRole("combobox", { name: "Column", exact: true }), destination);
  await press(view, inspector.getByRole("button", { name: position, exact: true }));
}

for (const [name, reorder] of [
  ["Kanban cross-column move", false],
  ["Kanban within-column reorder", true],
] as const) {
  parity({
    name,
    fixture: "demo",
    path: "Kanban task board",
    async prepare(view) {
      if (!reorder) return;
      await moveCard(view, "backlog", "Last");
      if (view.phone) await press(view, panel(view).getByRole("button", { name: "Done" }));
      await expect(
        view.page.getByRole("region", { name: "Backlog" }).getByRole("button", { name: walking }),
      ).toBeVisible();
    },
    async drag(page, noCommit) {
      const top = await at(page.getByRole("button", { name: offlineMap, exact: true }), 0.5, 0);
      const card = page.getByRole("button", { name: walking, exact: true });
      await drag(page, await at(card), { x: top.x, y: top.y + 5 }, noCommit);
    },
    alternative: (view) => moveCard(view, "backlog", "Before TR-41 Offline route map"),
    outcome: (scene) =>
      scene.nodes
        .filter((node) => node.parentId === "backlog")
        .sort((a, b) => (a.order < b.order ? -1 : a.order === b.order ? 0 : 1))[0]?.id,
    expected: "TR-46",
  });
}

async function canvasDrag(
  page: Page,
  from: Point,
  to: Point,
  noCommit: () => Promise<void>,
): Promise<void> {
  const canvas = page.locator("canvas").first();
  await canvas.scrollIntoViewIfNeeded();
  await drag(
    page,
    await offset(canvas, from.x, from.y),
    await offset(canvas, to.x, to.y),
    noCommit,
  );
}

async function selectFixture(
  { page, phone }: View,
  fixture: "fab" | "rack" | "sequence",
  id: string,
  point?: Point,
): Promise<void> {
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible();
  if (point && !phone) {
    const screen = await offset(canvas, point.x, point.y);
    await page.mouse.click(screen.x, screen.y);
  } else {
    // Use the existing fixture's selection probe for objects outside the initial phone viewport.
    await page.evaluate(
      ({ fixture, id }) => {
        ({ fab: window.__fab, rack: window.__rack, sequence: window.__sequence })[fixture]?.select(
          id,
        );
      },
      { fixture, id },
    );
  }
  await expandPluginSheet({ page, phone });
}

parity({
  name: "Rack floor-plan placement",
  fixture: "rack",
  path: "rack.html",
  drag: (page, noCommit) => canvasDrag(page, { x: 130, y: 135 }, { x: 130, y: 235 }, noCommit),
  async alternative(view) {
    await selectFixture(view, "rack", "rack-r02", { x: 130, y: 135 });
    const position = panel(view).getByRole("group", { name: "Rack position" });
    await field(view, position.getByLabel("Y", { exact: true }), "180");
    await press(view, position.getByRole("button", { name: "Apply position" }));
  },
  outcome: (scene) => record(scene, "rack-r02").pose.y,
  expected: 180,
});

parity({
  name: "Rack equipment slot mounting",
  fixture: "rack",
  path: "rack.html",
  async drag(page, noCommit) {
    await page.setViewportSize({ width: 1180, height: 1440 });
    const view = { page, phone: false };
    await selectFixture(view, "rack", "rack-r02", { x: 130, y: 135 });
    const inspector = panel(view);
    const handle = inspector.getByRole("button", { name: "App Server (1U)", exact: true });
    const slot = inspector.getByRole("button", { name: /U3–U14/ });
    await drag(page, await at(handle), await at(slot), noCommit);
  },
  async alternative(view) {
    await selectFixture(view, "rack", "rack-r02", { x: 130, y: 135 });
    const form = panel(view).getByRole("group", { name: "Mount equipment" });
    await choose(view, form.getByRole("combobox", { name: "Equipment", exact: true }), "eq-server");
    await field(view, form.getByLabel("Start U"), "3");
    await press(view, form.getByRole("button", { name: "Mount equipment", exact: true }));
  },
  outcome: (scene) => [
    record(scene, "eq-server").props["rackId"],
    record(scene, "eq-server").props["startU"],
  ],
  expected: ["rack-r02", 3],
});

for (const kind of ["canvas", "inspector"] as const) {
  parity({
    name: `Fab equipment ${kind} placement`,
    fixture: "fab",
    path: "fab.html",
    async drag(page, noCommit) {
      if (kind === "canvas") {
        const { pose } = record((await fixtureState(page, "fab")).scene, "eq-l07-b");
        const from = { x: pose.x + pose.w / 2, y: pose.y + pose.h / 2 };
        await canvasDrag(page, from, { x: from.x + 67, y: from.y }, noCommit);
      } else {
        const view = { page, phone: false };
        await selectFixture(view, "fab", "eq-l07-b");
        const handle = panel(view).getByRole("button", { name: "Drag to shift X", exact: true });
        await handle.scrollIntoViewIfNeeded();
        const from = await at(handle);
        await drag(page, from, { x: from.x + 67, y: from.y }, noCommit);
      }
      await noCommit();
      await page.getByRole("button", { name: "Confirm placement" }).click();
    },
    async alternative(view) {
      await selectFixture(view, "fab", "eq-l07-b");
      const inspector = panel(view);
      await field(view, inspector.getByLabel("X (mm)", { exact: true }), "450");
      await press(view, inspector.getByRole("button", { name: "Apply placement" }));
      await press(view, inspector.getByRole("button", { name: "Confirm placement" }));
    },
    outcome: (scene) => record(scene, "eq-l07-b").pose.x,
    expected: 450,
  });
}

parity({
  name: "Sequence lifeline placement",
  fixture: "sequence",
  path: "sequence.html",
  drag: (page, noCommit) => canvasDrag(page, { x: 580, y: 54 }, { x: 310, y: 54 }, noCommit),
  async alternative(view) {
    await selectFixture(view, "sequence", "p-db");
    await press(view, panel(view).getByRole("button", { name: "Move left", exact: true }));
  },
  outcome: (scene) => record(scene, "p-db").pose.x,
  expected: 290,
});

parity({
  name: "Sequence event reordering",
  fixture: "sequence",
  path: "sequence.html",
  drag: (page, noCommit) => canvasDrag(page, { x: 470, y: 175 }, { x: 470, y: 90 }, noCommit),
  async alternative(view) {
    await selectFixture(view, "sequence", "ev-lookup");
    await press(view, panel(view).getByRole("button", { name: "Move up", exact: true }));
  },
  outcome: (scene) => record(scene, "ev-lookup").order < record(scene, "ev-post").order,
  expected: true,
});

async function blank(view: View, count = 0): Promise<Snapshot> {
  const { page } = view;
  await page.goto("/");
  await press(view, page.getByRole("button", { name: "Blank board", exact: true }));
  const saved = page.getByRole("status", { name: "Save state" });
  await expect(saved).toHaveText("Saved locally");
  await page.evaluate((count) => {
    for (let i = 0; i < count; i++) {
      window.__blancoTest?.execute("core.node.create", {
        type: "core.sticky",
        pose: { x: 72 + 168 * i, y: 155, w: 88, h: 68, r: 0 },
        texts: { body: `Target ${String(i + 1)}` },
      });
    }
  }, count);
  await expect.poll(async () => (await fixtureState(page, "demo")).scene.nodes.length).toBe(count);
  await expect(saved).toHaveText("Saved locally");
  return fixtureState(page, "demo");
}

async function onCanvas(view: View, x: number, y: number): Promise<void> {
  const point = await offset(view.page.locator("canvas").first(), x, y);
  if (view.phone) await view.page.touchscreen.tap(point.x, point.y);
  else await view.page.mouse.click(point.x, point.y);
}

async function onBoardPoint(view: View, x: number, y: number): Promise<void> {
  const camera = await view.page.evaluate(() => window.__blancoTest!.camera());
  await onCanvas(view, x * camera.zoom + camera.offsetX, y * camera.zoom + camera.offsetY);
}

async function placed(
  view: View,
  before: Snapshot,
  input: Locator,
  value: string,
): Promise<Snapshot> {
  await field(view, input, value);
  await input.press("Tab");
  expect(await fixtureState(view.page, "demo")).toEqual(before);
  await press(view, panel(view).getByRole("button", { name: "Apply", exact: true }));
  await expect
    .poll(async () => (await fixtureState(view.page, "demo")).commits)
    .toBe(before.commits + 1);
  await expect(view.page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  return fixtureState(view.page, "demo");
}

test("TASK-67: core horizontal move matches the pose field in one durable write", async ({
  page,
  browser,
  baseURL,
}) => {
  const desktop = { page, phone: false };
  const initial = await blank(desktop, 1);
  await canvasDrag(page, { x: 114, y: 183 }, { x: 154, y: 183 }, async () => {
    expect(await fixtureState(page, "demo")).toEqual(initial);
  });
  await expect
    .poll(async () => (await fixtureState(page, "demo")).commits)
    .toBe(initial.commits + 1);
  const dragged = (await fixtureState(page, "demo")).scene.nodes[0]?.pose;
  expect(dragged).toEqual({ x: 112, y: 155, w: 88, h: 68, r: 0 });
  const compare = async (view: View): Promise<void> => {
    const before = await blank(view, 1);
    await onCanvas(view, 114, 183);
    await openPosition(view);
    const after = await placed(
      view,
      before,
      panel(view).getByRole("spinbutton", { name: "X", exact: true }),
      "112",
    );
    expect(after.scene.nodes[0]?.pose).toEqual(dragged);
    expect(after.scene.edges).toEqual(before.scene.edges);
  };
  await compare(desktop);
  await asPhone(browser, baseURL, compare);
});

test("TASK-67: width, height and angle fields each persist a single pose change", async ({
  page,
  browser,
  baseURL,
}) => {
  const verify = async (view: View): Promise<void> => {
    let state = await blank(view, 1);
    await onCanvas(view, 114, 183);
    await openPosition(view);
    const inspector = panel(view);
    for (const [name, key, value, result] of [
      ["W", "w", "104", 104],
      ["H", "h", "76", 76],
      ["Rotation", "r", "90", Math.PI / 2],
    ] as const) {
      const original = state.scene.nodes[0]?.pose;
      state = await placed(
        view,
        state,
        inspector.getByRole("spinbutton", { name, exact: true }),
        value,
      );
      expect(state.scene.nodes[0]?.pose).toEqual({ ...original, [key]: result });
    }
  };
  await verify({ page, phone: false });
  await asPhone(browser, baseURL, verify);
});

test("TASK-67: desktop Shift-click and phone Select multiple change only view selection", async ({
  page,
  browser,
  baseURL,
}) => {
  const desktop = { page, phone: false };
  const initial = await blank(desktop, 2);
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Split view", exact: true }).click();
  const right = page.getByRole("region", { name: "Right view" });
  const canvas = right.getByRole("region", { name: "Whiteboard" });
  for (const node of initial.scene.nodes)
    await canvas.click({
      position: { x: node.pose.x + 35, y: node.pose.y + 22 },
      modifiers: ["Shift"],
    });
  expect(
    await page.evaluate(() => window.__blancoSplitViews?.get("right")?.().view.selection),
  ).toEqual(initial.scene.nodes.map(({ id }) => id));
  expect(await fixtureState(page, "demo")).toEqual(initial);
  await asPhone(browser, baseURL, async (view) => {
    const before = await blank(view, 2);
    const { page } = view;
    await onCanvas(view, 205, 340);
    expect(await page.evaluate(() => window.__blancoTest?.selection())).toEqual([]);
    await press(view, page.getByRole("button", { name: "More", exact: true }));
    await press(view, page.getByRole("button", { name: "Select multiple", exact: true }));
    for (const node of before.scene.nodes) {
      // These unrotated zoom-1 nodes are the hit targets on the canvas.
      expect(Math.min(node.pose.w, node.pose.h)).toBeGreaterThanOrEqual(44);
      await onCanvas(view, node.pose.x + 35, node.pose.y + 22);
    }
    await expect(page.getByRole("toolbar", { name: "Selection tools" })).toContainText(
      "2 selected",
    );
    expect(await page.evaluate(() => window.__blancoTest?.selection())).toEqual(
      before.scene.nodes.map(({ id }) => id),
    );
    expect(await fixtureState(page, "demo")).toEqual(before);
  });
});

test("TASK-67: a pan drag, desktop scroll and phone Pan down have the same camera effect without writes", async ({
  page,
  browser,
  baseURL,
}) => {
  const desktop = { page, phone: false };
  const before = await blank(desktop);
  await press(
    desktop,
    page
      .getByRole("toolbar", { name: "Board tools" })
      .getByRole("button", { name: "More", exact: true }),
  );
  await press(desktop, page.getByRole("menuitem", { name: "Hand (H)", exact: true }));
  const moves = () => page.evaluate(() => window.__blancoTest?.camera());
  await canvasDrag(page, { x: 180, y: 365 }, { x: 180, y: 321 }, async () => {
    expect(await fixtureState(page, "demo")).toEqual(before);
  });
  const dragged = await moves();
  expect(dragged).toEqual({ offsetX: 0, offsetY: -44, zoom: 1 });
  const fresh = await blank(desktop);
  await page.mouse.move(180, 365);
  await page.mouse.wheel(0, 44);
  await expect.poll(moves).toEqual(dragged);
  expect(await fixtureState(page, "demo")).toEqual(fresh);
  await asPhone(browser, baseURL, async (view) => {
    const initial = await blank(view);
    await press(view, view.page.getByRole("button", { name: "More", exact: true }));
    await press(view, view.page.getByRole("button", { name: "Pan down", exact: true }));
    expect(await view.page.evaluate(() => window.__blancoTest?.camera())).toEqual(dragged);
    expect(await fixtureState(view.page, "demo")).toEqual(initial);
  });
});

test("TASK-67: desktop connector drag and two clicks create identical free endpoints", async ({
  page,
}) => {
  const view = { page, phone: false };
  const from = { x: 140, y: 245 };
  const to = { x: 310, y: 310 };
  const once = async (before: Snapshot) => {
    await expect
      .poll(async () => (await fixtureState(page, "demo")).commits)
      .toBe(before.commits + 1);
    const after = await fixtureState(page, "demo");
    expect(after.scene.edges).toHaveLength(1);
    const edge = after.scene.edges[0];
    return [edge?.a, edge?.b];
  };
  const setup = async () => {
    const before = await blank(view);
    await press(view, page.getByRole("button", { name: "Connector", exact: true }));
    return before;
  };
  const initial = await setup();
  await canvasDrag(page, from, to, async () => {
    expect(await fixtureState(page, "demo")).toEqual(initial);
  });
  const ends = await once(initial);
  expect(ends).toEqual([
    { kind: "point", ...from },
    { kind: "point", ...to },
  ]);
  const fresh = await setup();
  await onCanvas(view, from.x, from.y);
  expect(await fixtureState(page, "demo")).toEqual(fresh);
  await onCanvas(view, to.x, to.y);
  expect(await once(fresh)).toEqual(ends);
});

async function newEdge(page: Page, fixture: Fixture, before: Snapshot): Promise<SceneEdge> {
  await expect
    .poll(async () => (await fixtureState(page, fixture)).commits)
    .toBe(before.commits + 1);
  if (fixture === "demo")
    await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const after = await fixtureState(page, fixture);
  expect(after.submissions).toBe(before.submissions + 1);
  expect(after.scene.nodes).toEqual(before.scene.nodes);
  const added = after.scene.edges.filter(
    ({ id }) => !before.scene.edges.some((edge) => edge.id === id),
  );
  expect(
    after.scene.edges.filter(({ id }) => before.scene.edges.some((edge) => edge.id === id)),
  ).toEqual(before.scene.edges);
  const [edge] = added;
  expect(added).toHaveLength(1);
  if (!edge) throw new Error("Expected one new edge");
  return edge;
}

test("TASK-67: Flow branch form preserves the drag endpoints and commits one optional condition", async ({
  page,
  browser,
  baseURL,
}) => {
  const initial = await openFixture(page, "flow.html", "flow");
  await domDrag(
    page,
    '[data-flow-out="step-approved"]',
    '[data-flow-step="step-review"]',
    async () => {
      expect(await fixtureState(page, "flow")).toEqual(initial);
    },
  );
  const dragged = await newEdge(page, "flow", initial);
  expect(dragged).toMatchObject({
    a: { kind: "bound", target: "step-approved", portId: "out" },
    b: { kind: "bound", target: "step-review", portId: "in" },
  });
  const verify = async (view: View, condition: string): Promise<void> => {
    const before = await openFixture(view.page, "flow.html", "flow");
    await press(view, view.page.locator('[data-flow-step="step-approved"]'));
    await expandPluginSheet(view);
    const inspector = panel(view);
    await press(view, inspector.getByRole("button", { name: "Connect branch", exact: true }));
    await choose(
      view,
      inspector.getByRole("combobox", { name: "Branch destination" }),
      "step-review",
    );
    await field(view, inspector.getByRole("textbox", { name: "Branch condition" }), condition);
    await press(view, inspector.getByRole("button", { name: "Add branch", exact: true }));
    const edge = await newEdge(view.page, "flow", before);
    expect({ a: edge.a, b: edge.b, type: edge.type }).toEqual({
      a: dragged.a,
      b: dragged.b,
      type: dragged.type,
    });
    expect(edge.texts).toEqual(condition ? { condition } : dragged.texts);
  };
  await verify({ page, phone: false }, "");
  await asPhone(browser, baseURL, async (view) => {
    await verify(view, "");
    await verify(view, "Needs another review");
  });
});

test("TASK-67: Table Move up reorders stable fields and keeps port endpoints", async ({
  page,
  browser,
  baseURL,
}) => {
  const verify = async (view: View): Promise<void> => {
    const before = await openFixture(view.page, "ER tables", "demo");
    const node = record(before.scene, "orders");
    const fields = tableFields(node);
    const [first, second] = fields;
    if (!first || !second) throw new Error("Orders fixture must have two or more fields");
    await onBoardPoint(view, node.pose.x + 40, node.pose.y + 8);
    await expandPluginSheet(view);
    await press(
      view,
      panel(view)
        .getByRole("group", { name: second.name, exact: true })
        .getByRole("button", { name: "Move up", exact: true }),
    );
    await expect
      .poll(async () => (await fixtureState(view.page, "demo")).commits)
      .toBe(before.commits + 1);
    await expect(view.page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
    const after = await fixtureState(view.page, "demo");
    expect(tableFields(record(after.scene, "orders")).map(({ partId }) => partId)).toEqual([
      second.partId,
      first.partId,
      ...fields.slice(2).map(({ partId }) => partId),
    ]);
    expect(after.scene.edges).toEqual(before.scene.edges);
  };
  await verify({ page, phone: false });
  await asPhone(browser, baseURL, verify);
});

test("TASK-67: Architecture Connect endpoints preserves the dragged port pair in one transaction", async ({
  page,
  browser,
  baseURL,
}) => {
  const initial = await openFixture(page, "architecture.html", "arch");
  await domDrag(
    page,
    '[data-arch-port="wrk-img:io"]',
    '[data-arch-port="svc-api:io"]',
    async () => {
      expect(await fixtureState(page, "arch")).toEqual(initial);
    },
  );
  const dragged = await newEdge(page, "arch", initial);
  expect(dragged).toMatchObject({
    a: { kind: "bound", target: "wrk-img", portId: "io" },
    b: { kind: "bound", target: "svc-api", portId: "io" },
  });
  const verify = async (view: View): Promise<void> => {
    const before = await openFixture(view.page, "architecture.html", "arch");
    await press(view, view.page.locator('[data-arch-node="wrk-img"]'));
    await expandPluginSheet(view);
    const inspector = panel(view);
    await press(view, inspector.getByRole("button", { name: "Connect endpoints", exact: true }));
    await choose(view, inspector.getByRole("combobox", { name: "Source port", exact: true }), "io");
    await choose(
      view,
      inspector.getByRole("combobox", { name: "Target component", exact: true }),
      "svc-api",
    );
    await choose(view, inspector.getByRole("combobox", { name: "Target port", exact: true }), "io");
    await press(view, inspector.getByRole("button", { name: "Create link", exact: true }));
    const edge = await newEdge(view.page, "arch", before);
    expect({ a: edge.a, b: edge.b, type: edge.type, texts: edge.texts }).toEqual({
      a: dragged.a,
      b: dragged.b,
      type: dragged.type,
      texts: dragged.texts,
    });
  };
  await verify({ page, phone: false });
  await asPhone(browser, baseURL, verify);
});

test("TASK-67: two phone taps make a durable link between named Table field ports", async ({
  browser,
  baseURL,
}) => {
  await asPhone(browser, baseURL, async (view) => {
    const { page } = view;
    const initial = await openFixture(page, "ER tables", "demo");
    await press(view, page.getByRole("button", { name: "More", exact: true }));
    await press(view, page.getByRole("button", { name: "Connector", exact: true }));
    const from = fieldPortId("customer-email", "right");
    const to = fieldPortId("order-id", "left");
    async function tapPort(id: string, port: string): Promise<void> {
      const node = record(initial.scene, id);
      expect(Math.min(node.pose.w, node.pose.h)).toBeGreaterThanOrEqual(44);
      const target = tableEntity.geometry.ports(node).find(({ id }) => id === port);
      if (!target) throw new Error(`Missing port ${port}`);
      await onBoardPoint(view, node.pose.x + target.at.x, node.pose.y + target.at.y);
    }
    await tapPort("customers", from);
    await expect(page.getByRole("toolbar", { name: "Connector tools" })).toContainText(
      "Tap the target",
    );
    expect(await fixtureState(page, "demo")).toEqual(initial);
    await tapPort("orders", to);
    const edge = await newEdge(page, "demo", initial);
    expect(edge).toMatchObject({
      a: { kind: "bound", target: "customers", portId: from },
      b: { kind: "bound", target: "orders", portId: to },
    });
  });
});

test("TASK-67: desktop modified scroll zooms about its anchor without a document write", async ({
  page,
}) => {
  const before = await blank({ page, phone: false });
  const anchor = { x: 180, y: 300 };
  const screen = await offset(page.locator("canvas").first(), anchor.x, anchor.y);
  await page.mouse.move(screen.x, screen.y);
  await page.keyboard.down("Control");
  try {
    await page.mouse.wheel(0, -200);
  } finally {
    await page.keyboard.up("Control");
  }
  const zoom = Math.exp(0.4);
  const camera = () => page.evaluate(() => window.__blancoTest?.camera());
  await expect.poll(async () => (await camera())?.zoom).toBeCloseTo(zoom, 6);
  expect((await camera())?.offsetX).toBeCloseTo(anchor.x * (1 - zoom), 6);
  expect((await camera())?.offsetY).toBeCloseTo(anchor.y * (1 - zoom), 6);
  expect(await fixtureState(page, "demo")).toEqual(before);
});

test("TASK-67: Fab Rotate 90° confirms one Plan B edit and leaves Plan A intact", async ({
  page,
  browser,
  baseURL,
}) => {
  const verify = async (view: View): Promise<void> => {
    const before = await openFixture(view.page, "fab.html", "fab");
    await selectFixture(view, "fab", "eq-l07-b");
    const inspector = panel(view);
    await press(view, inspector.getByRole("button", { name: "Rotate 90°", exact: true }));
    await press(view, inspector.getByRole("button", { name: "Apply placement", exact: true }));
    expect(await fixtureState(view.page, "fab")).toEqual(before);
    await press(view, inspector.getByRole("button", { name: "Confirm placement", exact: true }));
    await expect
      .poll(async () => (await fixtureState(view.page, "fab")).commits)
      .toBe(before.commits + 1);
    const after = await fixtureState(view.page, "fab");
    expect(after.submissions).toBe(before.submissions + 1);
    expect(record(after.scene, "eq-l07-b").pose).toEqual({
      ...record(before.scene, "eq-l07-b").pose,
      r: Math.PI / 2,
    });
    expect(record(after.scene, "eq-l07-a")).toEqual(record(before.scene, "eq-l07-a"));
  };
  await verify({ page, phone: false });
  await asPhone(browser, baseURL, verify);
});

test("TASK69-01: a two-axis Inspector move matches the drag in one transaction", async ({
  page,
  browser,
  baseURL,
}) => {
  const desktop = { page, phone: false };
  const initial = await blank(desktop, 1);
  await canvasDrag(page, { x: 114, y: 183 }, { x: 154, y: 218 }, async () => {
    expect(await fixtureState(page, "demo")).toEqual(initial);
  });
  await expect
    .poll(async () => (await fixtureState(page, "demo")).commits)
    .toBe(initial.commits + 1);
  const pose = (await fixtureState(page, "demo")).scene.nodes[0]?.pose;
  expect(pose).toMatchObject({ x: 112, y: 190 });

  const verify = async (view: View): Promise<void> => {
    const before = await blank(view, 1);
    await onCanvas(view, 114, 183);
    await openPosition(view);
    const inspector = panel(view);
    const x = inspector.getByRole("spinbutton", { name: "X", exact: true });
    const y = inspector.getByRole("spinbutton", { name: "Y", exact: true });
    await field(view, x, "112");
    await field(view, y, "190");
    expect(await fixtureState(view.page, "demo")).toEqual(before);
    if (view.phone)
      await press(view, inspector.getByRole("button", { name: "Apply", exact: true }));
    else await y.press("Enter");
    await expect
      .poll(async () => (await fixtureState(view.page, "demo")).commits)
      .toBe(before.commits + 1);
    expect((await fixtureState(view.page, "demo")).scene.nodes[0]?.pose).toEqual(pose);

    const settled = await fixtureState(view.page, "demo");
    await field(view, x, "131");
    if (view.phone) await press(view, inspector.getByRole("button", { name: "Done", exact: true }));
    else await onCanvas(view, 235, 320);
    await onBoardPoint(view, 130, 207);
    await openPosition(view);
    await expect(x).toHaveValue("112");
    expect(await fixtureState(view.page, "demo")).toEqual(settled);
  };

  await verify(desktop);
  await asPhone(browser, baseURL, verify);
});

test("TASK69-02: phone Connector puts free endpoints at the same two points as the desktop drag", async ({
  browser,
  baseURL,
}) => {
  await asPhone(browser, baseURL, async (view) => {
    const before = await blank(view);
    const { page } = view;
    await press(view, page.getByRole("button", { name: "More", exact: true }));
    await press(view, page.getByRole("button", { name: "Connector", exact: true }));
    await expect(page.getByRole("toolbar", { name: "Connector tools" })).toContainText(
      "free endpoint",
    );
    await onCanvas(view, 140, 245);
    expect(await fixtureState(page, "demo")).toEqual(before);
    await onCanvas(view, 310, 310);
    const edge = await newEdge(page, "demo", before);
    expect([edge.a, edge.b]).toEqual([
      { kind: "point", x: 140, y: 245 },
      { kind: "point", x: 310, y: 310 },
    ]);
  });
});

test("TASK69-03: phone Zoom in and out and desktop + and - change only the view", async ({
  page,
  browser,
  baseURL,
}) => {
  const verify = async (view: View): Promise<void> => {
    const before = await blank(view, 2);
    const camera = () => view.page.evaluate(() => window.__blancoTest?.camera());
    const initial = await camera();
    if (!initial) throw new Error("Missing initial camera");
    const change = async (direction: "in" | "out"): Promise<void> => {
      if (view.phone) {
        if (direction === "in")
          await press(view, view.page.getByRole("button", { name: "More", exact: true }));
        await press(
          view,
          view.page.getByRole("button", { name: `Zoom ${direction}`, exact: true }),
        );
      } else {
        await view.page.getByRole("region", { name: "Whiteboard" }).focus();
        await view.page.keyboard.press(direction === "in" ? "+" : "-");
      }
    };
    await change("in");
    await expect.poll(async () => (await camera())?.zoom).toBeGreaterThan(initial.zoom);
    await change("out");
    await expect.poll(async () => (await camera())?.zoom).toBeCloseTo(initial.zoom, 6);
    expect(await fixtureState(view.page, "demo")).toEqual(before);
  };
  await verify({ page, phone: false });
  await asPhone(browser, baseURL, verify);
});

test("TASK69-04: Kanban Move to can place a card between two existing cards", async ({
  page,
  browser,
  baseURL,
}) => {
  const legend = "TR-38 Map legend";
  const prepare = async (view: View): Promise<Snapshot> => {
    return await openFixture(view.page, "Kanban task board", "demo");
  };
  const desktop = { page, phone: false };
  const before = await prepare(desktop);
  const top = await at(page.getByRole("button", { name: walking, exact: true }), 0.5, 0);
  await drag(
    page,
    await at(page.getByRole("button", { name: legend, exact: true })),
    { x: top.x, y: top.y + 5 },
    async () => {
      expect(await fixtureState(page, "demo")).toEqual(before);
    },
  );
  await expect
    .poll(async () => (await fixtureState(page, "demo")).commits)
    .toBe(before.commits + 1);
  await expect(page.getByRole("region", { name: "Backlog" }).getByRole("button")).toHaveText([
    /TR-41/,
    /TR-38/,
    /TR-46/,
  ]);
  const dragged = await fixtureState(page, "demo");

  const verify = async (view: View): Promise<void> => {
    const seed = await prepare(view);
    await press(view, view.page.getByRole("button", { name: legend, exact: true }));
    await expandPluginSheet(view);
    const inspector = panel(view);
    await press(view, inspector.getByRole("button", { name: "Move to" }));
    await choose(view, inspector.getByRole("combobox", { name: "Column" }), "backlog");
    await press(
      view,
      inspector.getByRole("button", { name: "Before TR-46 Walking time", exact: true }),
    );
    await expect
      .poll(async () => (await fixtureState(view.page, "demo")).commits)
      .toBe(seed.commits + 1);
    expect((await fixtureState(view.page, "demo")).scene.nodes).toEqual(dragged.scene.nodes);
  };
  await verify(desktop);
  await asPhone(browser, baseURL, verify);
});

test("TASK69-05: Table Connector retains desktop field-port IDs for drag and click paths", async ({
  page,
}) => {
  const run = async (useDrag: boolean) => {
    const before = await openFixture(page, "ER tables", "demo");
    await press(
      { page, phone: false },
      page.getByRole("button", { name: "Connector", exact: true }),
    );
    const camera = await page.evaluate(() => window.__blancoTest!.camera());
    const center = (id: string, portId: string): Point => {
      const node = record(before.scene, id);
      const port = tableEntity.geometry.ports(node).find(({ id }) => id === portId);
      if (!port) throw new Error(`Missing port ${portId}`);
      return {
        x: (node.pose.x + port.at.x) * camera.zoom + camera.offsetX,
        y: (node.pose.y + port.at.y) * camera.zoom + camera.offsetY,
      };
    };
    const a = center("customers", fieldPortId("customer-email", "right"));
    const b = center("orders", fieldPortId("order-id", "left"));
    if (useDrag) {
      await canvasDrag(page, a, b, async () => {
        expect(await fixtureState(page, "demo")).toEqual(before);
      });
    } else {
      const view = { page, phone: false };
      await onCanvas(view, a.x, a.y);
      expect(await fixtureState(page, "demo")).toEqual(before);
      await onCanvas(view, b.x, b.y);
    }
    const edge = await newEdge(page, "demo", before);
    expect([edge.a, edge.b]).toMatchObject([
      { kind: "bound", target: "customers", portId: fieldPortId("customer-email", "right") },
      { kind: "bound", target: "orders", portId: fieldPortId("order-id", "left") },
    ]);
    return [edge.a, edge.b];
  };
  expect(await run(false)).toEqual(await run(true));
});

test("TASK69-06: phone Move by translates both selected objects in one transaction", async ({
  browser,
  baseURL,
}) => {
  await asPhone(browser, baseURL, async (view) => {
    const before = await blank(view, 2);
    const { page } = view;
    await onCanvas(view, 205, 340);
    await press(view, page.getByRole("button", { name: "More", exact: true }));
    await press(view, page.getByRole("button", { name: "Select multiple", exact: true }));
    for (const node of before.scene.nodes) await onCanvas(view, node.pose.x + 35, node.pose.y + 22);
    const tools = page.getByRole("toolbar", { name: "Selection tools" });
    await expect(tools).toContainText("2 selected");
    await press(view, tools.getByRole("button", { name: "Move by", exact: true }));
    const move = page.getByRole("dialog", { name: "Move by" });
    await field(view, move.getByRole("spinbutton", { name: "X offset", exact: true }), "35");
    await field(view, move.getByRole("spinbutton", { name: "Y offset", exact: true }), "15");
    await press(view, move.getByRole("button", { name: "Apply", exact: true }));
    await expect
      .poll(async () => (await fixtureState(page, "demo")).commits)
      .toBe(before.commits + 1);
    const after = await fixtureState(page, "demo");
    expect(after.scene.nodes).toEqual(
      before.scene.nodes.map((node) => ({
        ...node,
        pose: { ...node.pose, x: node.pose.x + 35, y: node.pose.y + 15 },
      })),
    );
  });
});

test("TASK69-07: Done lets the same Kanban card immediately reopen its phone sheet", async ({
  browser,
  baseURL,
}) => {
  await asPhone(browser, baseURL, async (view) => {
    const before = await openFixture(view.page, "Kanban task board", "demo");
    const card = view.page.getByRole("button", { name: walking, exact: true });
    await press(view, card);
    await expandPluginSheet(view);
    await expect(panel(view).getByRole("button", { name: "Move to" })).toBeVisible();
    await press(view, panel(view).getByRole("button", { name: "Done", exact: true }));
    await expect(panel(view)).toHaveCount(0);
    await press(view, card);
    await expandPluginSheet(view);
    await expect(panel(view).getByRole("button", { name: "Move to" })).toBeVisible();
    const after = await fixtureState(view.page, "demo");
    expect(after).toEqual(before);
  });
});

test("TASK69-08: edge inspector reattaches a port and a free point without replacing the edge", async ({
  page,
  browser,
  baseURL,
}) => {
  const verify = async (view: View): Promise<void> => {
    const initial = await blank(view, 2);
    const { page } = view;
    await page.evaluate(() => {
      window.__blancoTest?.execute("core.edge.connect", {
        a: { kind: "point", x: 70, y: 300 },
        b: { kind: "point", x: 320, y: 300 },
        texts: { label: "Keep this label" },
      });
    });
    const edge = await newEdge(page, "demo", initial);
    const saved = await fixtureState(page, "demo");
    if (view.phone) {
      await onCanvas(view, 195, 300);
      await press(
        view,
        page
          .getByRole("toolbar", { name: "Object actions" })
          .getByRole("button", { name: "Details", exact: true }),
      );
    } else {
      const midpoint = await offset(page.locator("canvas").first(), 195, 300);
      await page.mouse.click(midpoint.x, midpoint.y);
      await page
        .getByRole("toolbar", { name: "Selection style" })
        .getByRole("button", { name: "Details" })
        .click();
    }
    const inspector = panel(view);
    const start = inspector.getByRole("group", { name: "Start endpoint" });
    await choose(view, start.getByRole("combobox", { name: "Start endpoint type" }), "bound");
    const first = saved.scene.nodes[0];
    if (!first) throw new Error("Missing sticky target");
    await choose(view, start.getByRole("combobox", { name: "Start object" }), first.id);
    const port = start.getByRole("combobox", { name: "Start port" });
    await target(view, port);
    const portId = await port.locator("option").last().getAttribute("value");
    if (!portId) throw new Error("Missing registered port");
    await choose(view, port, portId);

    const end = inspector.getByRole("group", { name: "End endpoint" });
    await field(view, end.getByRole("spinbutton", { name: "End X" }), "345");
    await expect(inspector.getByRole("form", { name: "Connection endpoints" })).toHaveAttribute(
      "data-blanco-pending-text",
      "true",
    );
    await field(view, end.getByRole("spinbutton", { name: "End Y" }), "315");
    expect(await fixtureState(page, "demo")).toEqual(saved);
    await press(view, inspector.getByRole("button", { name: "Apply endpoints", exact: true }));
    await expect
      .poll(async () => (await fixtureState(page, "demo")).commits)
      .toBe(saved.commits + 1);
    const edited = (await fixtureState(page, "demo")).scene.edges[0];
    expect(edited).toMatchObject({
      ...edge,
      a: { kind: "bound", target: first.id, portId },
      b: { kind: "point", x: 345, y: 315 },
    });
  };
  await verify({ page, phone: false });
  await asPhone(browser, baseURL, verify);
});
