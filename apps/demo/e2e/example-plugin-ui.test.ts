import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readNativeFile, writeNativeFile } from "@blanco/export";
import type { Scene } from "@blanco/model";
import { readFile } from "node:fs/promises";
import type {} from "../src/board-views";
import type {} from "../src/index";

interface ExampleWorkflow {
  readonly name: string;
  readonly id: string;
  readonly selector?: string;
  readonly control: string;
  exercise(panel: Locator, phone: boolean): Promise<void>;
  expectChange(scene: Scene): void;
}

const workflows: readonly ExampleWorkflow[] = [
  {
    name: "Organization chart",
    id: "platform",
    selector: '[data-org-position="platform"]',
    control: "Change manager",
    async exercise(panel) {
      await panel.getByRole("button", { name: "Change manager" }).click();
      await panel.getByRole("button", { name: /Product Engineering Lead/ }).click();
    },
    expectChange(scene) {
      expect(scene.nodes.find(({ id }) => id === "platform")?.props["managerId"]).toBe("product");
    },
  },
  {
    name: "Brainstorming and dot voting",
    id: "routes",
    selector: '[data-workshop-sticky="routes"]',
    control: "+1 vote",
    async exercise(panel, phone) {
      await panel.getByRole("button", { name: "+1 vote", exact: true }).click();
      if (phone) await panel.getByRole("button", { name: "Submit", exact: true }).click();
      await expect(panel.getByText(/Your votes: 1/)).toBeVisible();
    },
    expectChange(scene) {
      expect(scene.nodes.find(({ id }) => id === "practice-routes")?.props["votes"]).toMatchObject({
        "demo-user": 1,
      });
    },
  },
  {
    name: "Kanban task board",
    id: "TR-46",
    selector: '[data-kanban-card="TR-46"] button',
    control: "Move to",
    async exercise(panel) {
      await panel.getByRole("button", { name: "Move to" }).click();
      await panel.getByRole("combobox", { name: "Column" }).selectOption("backlog");
      await panel.getByRole("button", { name: "Last", exact: true }).click();
    },
    expectChange(scene) {
      expect(scene.nodes.find(({ id }) => id === "TR-46")?.parentId).toBe("backlog");
    },
  },
  {
    name: "Software architecture",
    id: "web",
    selector: '[data-arch-node="web"]',
    control: "Connect endpoints",
    async exercise(panel) {
      await panel.getByRole("button", { name: "Connect endpoints" }).click();
      await panel.getByRole("combobox", { name: "Target component" }).selectOption("library");
      await panel.getByRole("button", { name: "Create link" }).click();
    },
    expectChange(scene) {
      expect(scene.edges).toHaveLength(4);
      expect(
        scene.edges.some(
          ({ a, b }) =>
            a.kind === "bound" &&
            a.target === "web" &&
            b.kind === "bound" &&
            b.target === "library",
        ),
      ).toBe(true);
    },
  },
  {
    name: "Swimlane flowchart",
    id: "revise",
    selector: '[data-flow-step="revise"]',
    control: "Connect branch",
    async exercise(panel) {
      await panel.getByRole("combobox", { name: "Lane", exact: true }).selectOption("review");
    },
    expectChange(scene) {
      expect(scene.nodes.find(({ id }) => id === "revise")?.props).toMatchObject({
        laneId: "review",
        responsibleRole: "Reviewer",
      });
    },
  },
  {
    name: "Sequence diagram",
    id: "app",
    control: "Move right",
    async exercise(panel) {
      await panel.getByRole("button", { name: "Move right" }).click();
    },
    expectChange(scene) {
      expect(scene.nodes.find(({ id }) => id === "app")?.pose.x).toBe(530);
      expect(scene.nodes.find(({ id }) => id === "api")?.pose.x).toBe(150);
    },
  },
  {
    name: "Data center rack",
    id: "router",
    control: "Mount equipment",
    async exercise(panel) {
      await panel.getByRole("combobox", { name: "Rack", exact: true }).selectOption("rack-a");
      await panel.getByRole("textbox", { name: "Start U" }).fill("4");
      await panel.getByRole("button", { name: "Mount equipment" }).click();
    },
    expectChange(scene) {
      expect(scene.nodes.find(({ id }) => id === "router")?.props).toMatchObject({
        rackId: "rack-a",
        startU: 4,
      });
    },
  },
  {
    name: "Fab layout",
    id: "etcher",
    control: "Rotate 90°",
    async exercise(panel) {
      await panel.getByRole("button", { name: "Rotate 90°" }).click();
    },
    expectChange(scene) {
      expect(scene.nodes.find(({ id }) => id === "etcher")?.pose.r).toBe(Math.PI / 2);
    },
  },
  {
    name: "ER tables",
    id: "customers",
    control: "Add field",
    async exercise(panel) {
      const form = panel.getByRole("form", { name: "Add field" });
      await form.getByRole("textbox", { name: "Field name" }).fill("new_column");
      await form.getByRole("button", { name: "Add field" }).click();
    },
    expectChange(scene) {
      expect(
        JSON.stringify(scene.nodes.find(({ id }) => id === "customers")?.props["fields"]),
      ).toContain('"name":"new_column"');
    },
  },
];

async function openExample(page: Page, name: string): Promise<void> {
  await page.goto("/");
  await page.getByRole("region", { name: "Examples" }).getByRole("button", { name }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

async function selectObject(page: Page, workflow: ExampleWorkflow, phone: boolean): Promise<void> {
  if (workflow.selector) {
    await page.locator(workflow.selector).click();
  } else if (phone) {
    const position = await page.evaluate((id) => {
      const hook = window.__blancoTest;
      const nodes = hook?.snapshot().nodes;
      const node = nodes?.find((item) => item.id === id);
      if (!hook || !node) throw new Error(`Missing seeded canvas object ${id}`);
      let x = node.pose.x + Math.min(node.pose.w / 2, 20);
      let y = node.pose.y + Math.min(node.pose.h / 2, 60);
      let parentId = node.parentId;
      while (parentId) {
        const parent = nodes?.find((item) => item.id === parentId);
        if (!parent) throw new Error(`Missing canvas parent ${parentId}`);
        x += parent.pose.x;
        y += parent.pose.y;
        parentId = parent.parentId;
      }
      const camera = hook.camera();
      return { x: x * camera.zoom + camera.offsetX, y: y * camera.zoom + camera.offsetY };
    }, workflow.id);
    await page.getByRole("region", { name: "Whiteboard" }).click({ position });
  } else {
    await page.evaluate((id) => {
      window.__blancoTest?.execute("core.select.set", { ids: [id] });
    }, workflow.id);
  }
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.selection()))
    .toEqual([workflow.id]);
}

for (const workflow of workflows) {
  for (const phone of [false, true]) {
    const surface = phone ? "phone" : "desktop";
    test(`A-07: ${workflow.name} uses its ${surface} plugin UI on the real demo`, async ({
      page,
    }) => {
      if (phone) await page.setViewportSize({ width: 390, height: 844 });
      await openExample(page, workflow.name);
      await selectObject(page, workflow, phone);
      const panel = phone
        ? page.getByRole("dialog")
        : page.getByRole("complementary", { name: "Inspector" });
      const action = panel.getByRole("button", { name: workflow.control, exact: true }).first();
      await expect(action).toBeVisible({ timeout: 2000 });
      if (phone) {
        const box = await action.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
      const baseline = await page.evaluate(() => window.__blancoTest?.writes());
      if (baseline === undefined) throw new Error("Missing demo transaction counter");
      await workflow.exercise(panel, phone);
      await expect
        .poll(() => page.evaluate(() => window.__blancoTest?.writes()))
        .toBe(baseline + 1);
      await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
      const settled = await page.evaluate(() => window.__blancoTest?.snapshot());
      if (!settled) throw new Error("Missing demo scene");
      workflow.expectChange(settled);

      const scan = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      await page.reload();
      await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
      const reopened = await page.evaluate(() => window.__blancoTest?.snapshot());
      if (!reopened) throw new Error("Missing reopened scene");
      workflow.expectChange(reopened);
      expect(
        scan.violations.map(({ id, nodes }) => ({
          id,
          targets: nodes.map(({ target }) => target),
        })),
      ).toEqual([]);
    });
  }
}

test("hard rules 3 and 4: example plugin registration belongs to each split view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openExample(page, "Organization chart");
  await page.getByRole("button", { name: "Split view" }).click();
  const left = page.getByRole("region", { name: "Left view" });
  const right = page.getByRole("region", { name: "Right view" });
  await left.locator('[data-org-position="platform"]').click();
  await right.locator('[data-org-position="product"]').click();

  async function checkViews() {
    const view = await page.evaluate(() => {
      const plugins = (side: "left" | "right") =>
        window.__blancoSplitViews
          ?.get(side)?.()
          .plugins.filter(({ id }) => id === "blanco.org");
      return {
        left: window.__blancoSplitViews?.get("left")?.().view.selection,
        right: window.__blancoSplitViews?.get("right")?.().view.selection,
        leftPlugins: plugins("left"),
        rightPlugins: plugins("right"),
      };
    });
    expect(view).toEqual({
      left: ["platform"],
      right: ["product"],
      leftPlugins: [{ id: "blanco.org", state: "active" }],
      rightPlugins: [{ id: "blanco.org", state: "active" }],
    });
  }

  await checkViews();
  for (const pane of [left, right]) {
    await expect(
      pane
        .getByRole("complementary", { name: "Inspector" })
        .getByRole("button", { name: "Change manager" }),
    ).toHaveCount(1);
  }
  await page.getByRole("button", { name: "Close right view" }).click();
  await expect(right).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__blancoSplitViews?.has("right"))).toBe(false);
  await expect(left.getByRole("button", { name: "Change manager" })).toBeVisible();
  await page.getByRole("button", { name: "Split view" }).click();
  await right.locator('[data-org-position="product"]').click();
  await checkViews();
});

test("P-05: the real demo inspector still opens core fields and unknown raw data", async ({
  page,
}) => {
  await page.goto("/");
  const scene: Scene = {
    format: "blanco",
    version: 1,
    id: "placeholder-fixture",
    title: "Placeholder fixture",
    edges: [],
    assets: [],
    nodes: [
      {
        id: "future",
        type: "future.unknown",
        v: 7,
        order: "h",
        parentId: null,
        assetIds: [],
        pose: { x: 100, y: 200, w: 150, h: 80, r: 0 },
        props: { opaque: ["preserve", 17] },
        texts: { title: "Future object" },
      },
      {
        id: "sticky",
        type: "core.sticky",
        v: 1,
        order: "k",
        parentId: null,
        assetIds: [],
        pose: { x: 400, y: 200, w: 160, h: 120, r: 0 },
        props: {},
        texts: { body: "Editable core note" },
      },
    ],
  };
  const archive = writeNativeFile(scene, new Map());
  if (!archive.ok) throw new Error(archive.problem.message);
  await page.getByLabel("Import file").setInputFiles({
    name: "placeholder.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(archive.value),
  });
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.select.set", { ids: ["future"] });
  });
  await expect(inspector.getByText(/Unknown object type: future.unknown/)).toBeVisible();
  await expect(inspector.getByLabel("Raw data")).toContainText("preserve");
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.select.set", { ids: ["sticky"] });
  });
  await expect(inspector.getByRole("textbox", { name: "body", exact: true })).toHaveValue(
    "Editable core note",
  );
});

test("D-04: Sequence editable export preserves the stored document", async ({ page }) => {
  await openExample(page, "Sequence diagram");
  const projected = await page.evaluate(() =>
    window.__blancoTest?.snapshot().nodes.find(({ id }) => id === "request"),
  );
  expect(projected?.props["sequenceDisplayArrow"]).toBeDefined();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Editable file (.blanco)" }).click(),
  ]);
  const archive = readNativeFile(await readFile(await download.path()));
  if (!archive.ok) throw new Error(archive.problem.message);
  const request = archive.value.scene.nodes.find(({ id }) => id === "request");
  expect(request?.props).toMatchObject({ fromParticipantId: "app", toParticipantId: "api" });
  expect(request?.props["sequenceDisplayArrow"]).toBeUndefined();
  expect(request?.pose.y).toBe(230);
});
