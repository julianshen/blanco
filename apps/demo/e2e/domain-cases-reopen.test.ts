import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Scene, SceneNode } from "@blanco/model";
import { readFile } from "node:fs/promises";
import type {} from "../src/index";
import { openExample, phoneViewport, saveState } from "./demo-example.config";

interface Surface {
  readonly page: Page;
  readonly phone: boolean;
}

type Verify = () => Promise<void>;

const panel = ({ page, phone }: Surface) =>
  phone
    ? page
        .getByRole("dialog")
        .filter({ has: page.getByRole("button", { name: "Done", exact: true }) })
    : page.getByRole("complementary", { name: "Inspector" });

async function scene(page: Page): Promise<Scene> {
  const result = await page.evaluate(() => window.__blancoTest?.snapshot());
  if (!result) throw new Error("Missing demo scene");
  return result;
}

function node(state: Scene, id: string): SceneNode {
  const result = state.nodes.find((item) => item.id === id);
  if (!result) throw new Error(`Missing example node ${id}`);
  return result;
}

async function activate({ phone }: Surface, control: Locator): Promise<void> {
  if (phone) {
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await control.tap();
  } else await control.click();
}

async function expandInspector(surface: Surface): Promise<void> {
  if (surface.phone)
    await activate(surface, panel(surface).getByRole("button", { name: "Expand sheet" }));
}

async function select(surface: Surface, selector: string): Promise<void> {
  await closePanel(surface);
  await activate(surface, surface.page.locator(selector));
  await expandInspector(surface);
}

async function closePanel(surface: Surface): Promise<void> {
  if (surface.phone && (await panel(surface).isVisible()))
    await activate(surface, panel(surface).getByRole("button", { name: "Done", exact: true }));
}

async function centre(locator: Locator, y = 0.5) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error("Missing drag target");
  return { x: box.x + box.width / 2, y: box.y + box.height * y };
}

async function writes(page: Page): Promise<number> {
  const count = await page.evaluate(() => window.__blancoTest?.writes());
  if (count === undefined) throw new Error("Missing demo write counter");
  return count;
}

async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  const before = await writes(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  try {
    await page.mouse.move(to.x, to.y, { steps: 8 });
    expect(await writes(page)).toBe(before);
  } finally {
    await page.mouse.up();
  }
  await expect.poll(() => writes(page)).toBe(before + 1);
}

async function canvasPosition(page: Page, id: string, inset?: number) {
  return await page.evaluate(
    ({ id, inset }) => {
      const hook = window.__blancoTest;
      const nodes = hook?.snapshot().nodes;
      const object = nodes?.find((item) => item.id === id);
      if (!object || !hook) throw new Error(`Missing canvas object ${id}`);
      let x = object.pose.x + Math.min(object.pose.w / 2, inset ?? Infinity);
      let y = object.pose.y + Math.min(object.pose.h / 2, inset ?? Infinity);
      let parentId = object.parentId;
      while (parentId) {
        const parent = nodes?.find((item) => item.id === parentId);
        if (!parent) throw new Error(`Missing canvas parent ${parentId}`);
        x += parent.pose.x;
        y += parent.pose.y;
        parentId = parent.parentId;
      }
      const { zoom, offsetX, offsetY } = hook.camera();
      return { x: x * zoom + offsetX, y: y * zoom + offsetY };
    },
    { id, inset },
  );
}

const canvas = (page: Page) => page.getByRole("region", { name: "Whiteboard" });

async function selectCanvas(
  surface: Surface,
  id: string,
  inset?: number,
  inspect = true,
): Promise<void> {
  const { page, phone } = surface;
  await closePanel(surface);
  const position = await canvasPosition(page, id, inset);
  if (phone) await canvas(page).tap({ position });
  else await canvas(page).click({ position });
  await expect.poll(() => page.evaluate(() => window.__blancoTest?.selection())).toEqual([id]);
  if (inspect) await expandInspector(surface);
}

async function canvasDrag(surface: Surface, id: string, dx: number, dy: number, inset?: number) {
  const { page } = surface;
  const position = await canvasPosition(page, id, inset);
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error("Missing canvas bounds");
  const start = { x: box.x + position.x, y: box.y + position.y };
  await drag(page, start, { x: start.x + dx, y: start.y + dy });
}

async function more(surface: Surface): Promise<Locator> {
  const menu = surface.page.getByRole("dialog", { name: "More tools", exact: true });
  if (!(await menu.isVisible()))
    await activate(surface, surface.page.getByRole("button", { name: "More", exact: true }));
  return menu;
}

async function svg(surface: Surface): Promise<string> {
  await closePanel(surface);
  const { page } = surface;
  const toolbar = surface.phone ? await more(surface) : page;
  await activate(surface, toolbar.getByRole("button", { name: "Export", exact: true }));
  await activate(surface, page.getByRole("button", { name: "SVG", exact: true }));
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 5_000 }),
    activate(surface, page.getByRole("button", { name: "Download", exact: true })),
  ]);
  if (surface.phone)
    await activate(surface, toolbar.getByRole("button", { name: "Back", exact: true }));
  return await readFile(await download.path(), "utf8");
}

async function changeText(input: Locator, text: string): Promise<void> {
  await input.fill(text);
  await input.blur();
}

const cases: readonly {
  readonly id: string;
  readonly example: string;
  readonly title: string;
  exercise(surface: Surface): Promise<Verify>;
}[] = [
  {
    id: "U-01",
    example: "Organization chart",
    title: "Reparent Engineering Director and keep both teams",
    async exercise(surface) {
      const { page, phone } = surface;
      const director = '[data-org-position="director"]';
      const manager = page.locator('[data-org-position="operations-director"]');
      await select(surface, director);
      await changeText(
        panel(surface).getByRole("textbox", { name: "Position" }),
        "Engineering Director – Routes",
      );
      await expect(page.locator(director)).toContainText("Engineering Director – Routes");
      if (phone) {
        await activate(surface, panel(surface).getByRole("button", { name: "Change manager" }));
        await panel(surface)
          .getByRole("searchbox", { name: "Search manager" })
          .fill("Operations Director");
        await activate(
          surface,
          panel(surface).getByRole("button", { name: /Operations Director/ }),
        );
      } else {
        const from = await centre(page.locator(director));
        const to = await centre(manager);
        await drag(page, from, to);
      }
      if (phone) {
        const review = panel(surface).getByRole("group", { name: "Confirm cross-department move" });
        await expect(review).toContainText("Operations Director");
        await activate(surface, review.getByRole("button", { name: "Confirm move" }));
      }
      return async () => {
        await closePanel(surface);
        await expect
          .poll(async () => node(await scene(page), "director").props["managerId"])
          .toBe("operations-director");
        const state = await scene(page);
        expect(["platform", "product"].map((id) => node(state, id).props["managerId"])).toEqual([
          "director",
          "director",
        ]);
        expect(node(state, "director").texts["title"]).toBe("Engineering Director – Routes");
        const reports = page.getByRole("group", {
          name: "Direct reports of Engineering Director – Routes",
        });
        await expect(reports.locator('[data-org-position="platform"]')).toBeVisible();
        await expect(reports.locator('[data-org-position="product"]')).toBeVisible();
        await expect(
          page
            .getByRole("group", { name: "Direct reports of Operations Director" })
            .locator(director),
        ).toBeVisible();
      };
    },
  },
  {
    id: "U-02",
    example: "Brainstorming and dot voting",
    title: "Spend the last practice point and close the round",
    async exercise(surface) {
      const { page, phone } = surface;
      await select(surface, '[data-workshop-sticky="routes"]');
      const vote = panel(surface).getByRole("button", { name: "+1 vote", exact: true });
      await activate(surface, vote);
      if (phone)
        await activate(
          surface,
          panel(surface).getByRole("button", { name: "Submit", exact: true }),
        );
      await expect(panel(surface).getByText("Your votes: 1")).toBeVisible();
      await expect(vote).toBeDisabled();
      await closePanel(surface);
      await activate(surface, page.getByRole("button", { name: "End round", exact: true }).first());
      return async () => {
        await closePanel(surface);
        await expect(
          page.getByRole("button", { name: "Round closed", exact: true }).first(),
        ).toBeDisabled();
        const state = await scene(page);
        expect(node(state, "practice").props).toMatchObject({ budgetPerMember: 1, closed: true });
        expect(node(state, "practice-routes").props["votes"]).toEqual({ "demo-user": 1 });
        await select(surface, '[data-workshop-sticky="crossings"]');
        await expect(
          panel(surface).getByRole("button", { name: "+1 vote", exact: true }),
        ).toBeDisabled();
        expect(node(await scene(page), "practice-crossings").props["votes"]).toEqual({});
        await closePanel(surface);
      };
    },
  },
  {
    id: "U-03",
    example: "Kanban task board",
    title: "Move TR-46 into review and keep its acceptance text",
    async exercise(surface) {
      const { page, phone } = surface;
      const card = page.getByRole("button", { name: "TR-46 Walking time" });
      const review = page.getByRole("region", { name: "In Review" });
      await activate(surface, card);
      await expandInspector(surface);
      const text = "卡片顯示步行時間";
      await changeText(panel(surface).getByRole("textbox", { name: "Acceptance text" }), text);
      if (phone) {
        await activate(surface, panel(surface).getByRole("button", { name: "Move to" }));
        await panel(surface).getByRole("combobox", { name: "Column" }).selectOption("review");
        await activate(
          surface,
          panel(surface).getByRole("button", { name: "Before TR-38 Map legend", exact: true }),
        );
      } else {
        const from = await centre(card);
        const to = await centre(review.getByRole("button", { name: "TR-38 Map legend" }), 0.1);
        await drag(page, from, to);
      }
      return async () => {
        await closePanel(surface);
        await expect(review.getByRole("list").getByRole("button").first()).toHaveAccessibleName(
          "TR-46 Walking time",
        );
        await expect(card).toHaveCount(1);
        await expect(review.getByLabel("Work in progress")).toHaveText("2 / 2");
        const state = await scene(page);
        expect(state.nodes.filter(({ id }) => id === "TR-46")).toHaveLength(1);
        expect(node(state, "TR-46")).toMatchObject({
          parentId: "review",
          texts: { acceptance: text },
        });
        await activate(surface, card);
        await expandInspector(surface);
        await expect(panel(surface).getByRole("textbox", { name: "Acceptance text" })).toHaveValue(
          text,
        );
        await closePanel(surface);
        const listView = page.getByRole("button", { name: "List view", exact: true });
        await activate(surface, listView);
        const list = page.getByRole("table", { name: "Cards by status" });
        await expect(list.getByRole("row", { name: "TR-46 Walking time In Review" })).toBeVisible();
        await expect(list.getByRole("row").filter({ hasText: "TR-46" })).toHaveCount(1);
        await activate(surface, page.getByRole("button", { name: "Board view", exact: true }));
      };
    },
  },
  {
    id: "U-04",
    example: "Software architecture",
    title: "Move Image Worker with links and rename its event",
    async exercise(surface) {
      const { page, phone } = surface;
      const worker = '[data-arch-node="image-worker"]';
      const before = (await scene(page)).edges.map(({ id, a, b }) => ({ id, a, b }));
      if (phone) {
        await select(surface, worker);
        await panel(surface)
          .getByRole("combobox", { name: "Boundary", exact: true })
          .selectOption("app-boundary");
      } else {
        const boundary = page.locator('[data-arch-boundary="app-boundary"]');
        await drag(page, await centre(page.locator(worker)), await centre(boundary, 0.07));
        await select(surface, worker);
      }
      const event = "image.uploaded";
      await changeText(panel(surface).getByRole("textbox", { name: "Event for link-1" }), event);
      return async () => {
        await closePanel(surface);
        await expect(page.getByLabel("Dependencies")).toContainText(
          "Image jobs → Image Worker · image.uploaded",
        );
        await expect(page.getByLabel("Dependencies")).toContainText("Image Worker → Image library");
        const state = await scene(page);
        expect(node(state, "image-worker").parentId).toBe("app-boundary");
        expect(state.edges.map(({ id, a, b }) => ({ id, a, b }))).toEqual(before);
        expect(state.edges.find(({ id }) => id === "link-1")?.props["event"]).toBe(event);
        await select(surface, worker);
        await expect(panel(surface).getByRole("textbox", { name: "Event for link-1" })).toHaveValue(
          event,
        );
        const picture = await svg(surface);
        for (const label of ["Image Worker", "Image jobs", "Image library", event])
          expect(picture).toContain(label);
        for (const id of ["link-1", "link-2"]) {
          const path = new RegExp(`<g data-id="${id}">(<path[^>]+>)`, "u").exec(picture)?.[1];
          expect(path).toContain('marker-end="url(#blanco-arrow)"');
        }
      };
    },
  },
  {
    id: "U-05",
    example: "Swimlane flowchart",
    title: "Keep Yes and No routes and owners through a lane move",
    async exercise(surface) {
      const { page, phone } = surface;
      const initial = await scene(page);
      const before = initial.edges;
      const laneY = node(initial, "review").pose.y;
      const step = '[data-flow-step="inspect"]';
      if (phone) {
        await select(surface, step);
        await panel(surface)
          .getByRole("combobox", { name: "Lane", exact: true })
          .selectOption("updates");
        await closePanel(surface);
      } else {
        await drag(
          page,
          await centre(page.locator(step)),
          await centre(page.locator('[data-flow-lane="updates"]'), 0.1),
        );
      }
      const viewMenu = phone ? await more(surface) : page;
      await activate(surface, viewMenu.getByRole("button", { name: "Show canvas", exact: true }));
      if (phone) {
        const tools = await more(surface);
        await activate(
          surface,
          tools.getByRole("button", { name: "Select multiple", exact: true }),
        );
        await selectCanvas(surface, "review", 20, false);
        const selection = page.getByRole("toolbar", { name: "Selection tools" });
        await activate(surface, selection.getByRole("button", { name: "Move by", exact: true }));
        const move = page.getByRole("dialog", { name: "Move by", exact: true });
        await move.getByRole("spinbutton", { name: "Y offset", exact: true }).fill("30");
        await activate(surface, move.getByRole("button", { name: "Apply", exact: true }));
        await activate(surface, selection.getByRole("button", { name: "Done", exact: true }));
      } else {
        // This fixture checks an exact 30-unit lane displacement across reopen.
        await page.keyboard.down("Alt");
        try {
          await canvasDrag(surface, "review", 0, 30, 20);
        } finally {
          await page.keyboard.up("Alt");
        }
      }
      const canvasMenu = phone ? await more(surface) : page;
      await activate(
        surface,
        canvasMenu.getByRole("button", { name: "Show diagram", exact: true }),
      );
      return async () => {
        const transitions = page.getByRole("region", { name: "Flow transitions" });
        for (const transition of [
          "Approved? → Revise route (No)",
          "Revise route → Review copy",
          "Review copy → Approved?",
          "Approved? → Schedule (Yes)",
          "Schedule → Publish",
        ])
          await expect(transitions).toContainText(transition);
        const state = await scene(page);
        expect(state.edges).toEqual(before);
        expect(node(state, "review").pose.y).toBe(laneY + 30);
        expect(node(state, "review").props["responsibleRole"]).toBe("Reviewer");
        expect(node(state, "inspect").props).toMatchObject({
          laneId: "updates",
          responsibleRole: "Contributor",
        });
        expect(node(state, "ready").props).toMatchObject({
          laneId: "review",
          responsibleRole: "Reviewer",
        });
        await expect(page.locator('[data-flow-lane="updates"]').locator(step)).toContainText(
          "Contributor",
        );
      };
    },
  },
  {
    id: "U-06",
    example: "Sequence diagram",
    title: "Move DB left without changing calls or the two returns",
    async exercise(surface) {
      const { page, phone } = surface;
      const before = await scene(page);
      const initialX = node(before, "db").pose.x;
      if (phone) {
        await selectCanvas(surface, "db", 24);
        await activate(
          surface,
          panel(surface).getByRole("button", { name: "Move left", exact: true }),
        );
        await closePanel(surface);
      } else await canvasDrag(surface, "db", -140, 0);
      return async () => {
        const state = await scene(page);
        expect(node(state, "db").pose.x).toBeLessThan(initialX);
        for (const id of ["request", "reply", "reply-existing", "favorites-alt"]) {
          const stored = node(state, id);
          expect(stored).toMatchObject({
            parentId: node(before, id).parentId,
            order: node(before, id).order,
            props: {
              ...Object.fromEntries(
                Object.entries(node(before, id).props).filter(
                  ([key]) => !key.startsWith("sequenceDisplay"),
                ),
              ),
            },
          });
        }
        expect(node(state, "request").props).toMatchObject({
          fromParticipantId: "app",
          toParticipantId: "api",
        });
        expect(node(state, "reply").texts["label"]).toBe("201 Created");
        expect(node(state, "reply-existing").texts["label"]).toBe("200 OK");
        await selectCanvas(surface, "request", 24);
        await expect(panel(surface).getByLabel("Call", { exact: true })).toHaveValue(
          "POST /favorites",
        );
        const picture = await svg(surface);
        for (const label of [
          "POST /favorites",
          "201 Created",
          "200 OK",
          "new favorite",
          "already saved",
        ])
          expect(picture).toContain(label);
        for (const [id, direction] of [
          ["request", "0"],
          ["reply", "180"],
          ["reply-existing", "180"],
        ]) {
          const rendered = await page.evaluate(
            ({ id, picture }) => {
              const svg = new DOMParser().parseFromString(picture, "image/svg+xml");
              return svg.querySelector(`[data-id="${id ?? ""}"] path`)?.getAttribute("transform");
            },
            { id, picture },
          );
          expect(rendered).toContain(`rotate(${direction ?? ""})`);
        }
      };
    },
  },
  {
    id: "U-07",
    example: "Data center rack",
    title: "Keep mounted slots and 45% utilization after moving Rack A",
    async exercise(surface) {
      const { page, phone } = surface;
      const before = await scene(page);
      const original = node(before, "rack-a").pose;
      await selectCanvas(surface, "rack-a");
      await expect(panel(surface)).toContainText("19 of 42U · 45%");
      if (phone) {
        const position = panel(surface).getByRole("group", { name: "Rack position" });
        await position.getByLabel("Y", { exact: true }).fill(String(original.y + 60));
        await activate(surface, position.getByRole("button", { name: "Apply position" }));
        await closePanel(surface);
      } else await canvasDrag(surface, "rack-a", 0, 60);
      return async () => {
        expect(node(await scene(page), "rack-a").pose.y).toBeGreaterThan(original.y);
        const equipment = (state: Scene) =>
          state.nodes
            .filter((item) => item.type === "blanco.rack.equipment")
            .map(({ id, props }) => ({ id, props }))
            .sort((a, b) => a.id.localeCompare(b.id));
        expect(equipment(await scene(page))).toEqual(equipment(before));
        await selectCanvas(surface, "rack-a");
        await expect(panel(surface)).toContainText("19 of 42U · 45%");
        await expect(
          panel(surface).getByRole("group", { name: "Mounted equipment" }),
        ).toContainText("Edge router");
        await closePanel(surface);
      };
    },
  },
  {
    id: "U-08",
    example: "Fab layout",
    title: "Rotate EQ-L07 in Plan B and keep Plan A fixed",
    async exercise(surface) {
      const { page, phone } = surface;
      const before = await scene(page);
      const planA = node(before, "eq-l07-a").pose;
      await selectCanvas(surface, "eq-l07-b");
      if (phone) {
        await panel(surface).getByLabel("Rotation (degrees)").fill("90");
        await activate(surface, panel(surface).getByRole("button", { name: "Apply placement" }));
      } else await activate(surface, panel(surface).getByRole("button", { name: "Rotate 90°" }));
      const clearance = panel(surface).getByRole("group", { name: "Clearance and routes" });
      await expect(clearance).toContainText("Main Wafer Route");
      await activate(surface, panel(surface).getByRole("button", { name: "Confirm placement" }));
      return async () => {
        const state = await scene(page);
        expect(node(state, "eq-l07-b").pose).toEqual({
          ...node(before, "eq-l07-b").pose,
          r: Math.PI / 2,
        });
        expect(node(state, "eq-l07-a").pose).toEqual(planA);
        await selectCanvas(surface, "eq-l07-b");
        await expect(panel(surface).getByLabel("Rotation (degrees)")).toHaveValue("90");
        await expect(clearance).toContainText("Main Wafer Route");
        const picture = await svg(surface);
        for (const label of [
          "Maintenance clearance (dashed)",
          "Material route (arrow)",
          "Units: mm",
          "Plan B",
        ])
          expect(picture).toContain(label);
      };
    },
  },
];

for (const phone of [false, true]) {
  test.describe(phone ? "phone" : "desktop", () => {
    if (phone) test.use(phoneViewport);

    for (const domain of cases) {
      test(`A-07 ${domain.id}: ${domain.title} after reopening`, async ({ page }) => {
        const surface = { page, phone };
        await openExample(page, domain.example, phone);
        const originalUrl = page.url();
        const originalBoard = (await scene(page)).id;
        const title = (await scene(page)).title;
        const verify = await domain.exercise(surface);
        await test.step("Verify the edited board", verify);
        const scan = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(
          scan.violations.map(({ id, nodes }) => ({
            id,
            targets: nodes.map(({ target }) => target),
          })),
        ).toEqual([]);
        await expect(saveState(page)).toHaveText("Saved locally");
        const navigation = phone ? await more(surface) : page;
        await activate(surface, navigation.getByRole("link", { name: "Your boards" }));
        const recent = page.getByRole("region", { name: "Your boards" });
        await expect(recent).toBeVisible();
        await page.reload();
        await recent.getByRole("link", { name: title, exact: true }).click();
        await expect(page).toHaveURL(originalUrl);
        await expect(saveState(page)).toHaveText("Saved locally");
        expect((await scene(page)).id).toBe(originalBoard);
        await test.step("Verify the same outcome from the reopened board", verify);
      });
    }
  });
}
