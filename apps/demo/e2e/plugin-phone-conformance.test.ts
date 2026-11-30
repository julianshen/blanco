import { expect, test, type Locator, type Page } from "@playwright/test";
import type {} from "../src/index";
import type {} from "./architecture-page";
import type {} from "./flow-page";
import type {} from "./org-page";
import type {} from "./rack-page";
import type {} from "./workshop-page";
import type {} from "./sequence-page";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function target(control: Locator, name: string): Promise<void> {
  await expect(control).toBeVisible();
  const bounds = await control.boundingBox();
  if (!bounds) throw new Error(`Missing phone target: ${name}`);
  expect(bounds.width, `${name} width in CSS px`).toBeGreaterThanOrEqual(44);
  expect(bounds.height, `${name} height in CSS px`).toBeGreaterThanOrEqual(44);
}

async function openExample(page: Page, name: string): Promise<void> {
  await page.goto("/");
  await page.getByRole("region", { name: "Examples" }).getByRole("button", { name }).tap();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

test("hard rule 12: Rack phone placement moves the rack without changing its mount", async ({
  page,
}) => {
  await page.goto("/e2e/rack.html");
  await page.locator("canvas").first().waitFor();
  await page.evaluate(() => window.__rack?.select("rack-r02"));
  const beforeMount = await page.evaluate(() =>
    window.__rack?.scene().scene.nodes.find(({ id }) => id === "eq-switch"),
  );
  expect(beforeMount?.props["rackId"]).toBe("rack-r02");
  const position = page.getByRole("dialog").getByRole("group", { name: "Rack position" });
  const x = position.getByLabel("X", { exact: true });
  const y = position.getByLabel("Y", { exact: true });
  const save = position.getByRole("button", { name: "Apply position" });
  await expect(x).toHaveValue("60");
  await target(x, "Rack X");
  await target(y, "Rack Y");
  await target(save, "Apply position");
  await y.fill("180");
  await save.tap();
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__rack?.scene().scene.nodes.find(({ id }) => id === "rack-r02")?.pose,
      ),
    )
    .toMatchObject({ x: 60, y: 180 });
  expect(
    await page.evaluate(() =>
      window.__rack?.scene().scene.nodes.find(({ id }) => id === "eq-switch"),
    ),
  ).toEqual(beforeMount);
});

test("hard rule 12: Org phone manager search confirms the same reparent as dragging", async ({
  page,
}) => {
  await page.goto("/e2e/org.html?surface=dom");
  const position = page.locator('[data-org-position="pos-eng"]');
  await position.tap();
  const sheet = page.getByRole("dialog");
  const change = sheet.getByRole("button", { name: "Change manager" });
  await target(change, "Change manager");
  await change.tap();
  const search = sheet.getByRole("searchbox", { name: "Search manager" });
  await target(search, "Search manager");
  await search.fill("Product director");
  const manager = sheet.getByRole("button", { name: /Product director/ });
  await target(manager, "Product director");
  await manager.tap();
  const review = sheet.getByRole("group", { name: "Confirm cross-department move" });
  const confirm = review.getByRole("button", { name: "Confirm move" });
  await target(confirm, "Confirm move");
  await target(review.getByRole("button", { name: "Cancel" }), "Cancel");
  await confirm.tap();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__org?.scene().scene.nodes.find(({ id }) => id === "pos-eng")?.props["managerId"],
      ),
    )
    .toBe("pos-pm");
});

test("hard rule 12: Workshop phone Theme selects the same destination as dragging", async ({
  page,
}) => {
  await page.goto("/e2e/workshop.html");
  await page.locator('[data-workshop-sticky="idea-1"]').tap();
  const theme = page.getByRole("dialog").getByRole("combobox", { name: "Theme" });
  await target(theme, "Theme");
  await theme.selectOption("theme-street");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__workshop?.scene().scene.nodes.find(({ id }) => id === "idea-1")?.props[
            "themeId"
          ],
      ),
    )
    .toBe("theme-street");
});

test("hard rule 12: Kanban phone Move to lands the card in the chosen column", async ({ page }) => {
  await openExample(page, "Kanban task board");
  await page.getByRole("button", { name: "TR-46 Walking time" }).tap();
  const sheet = page.getByRole("dialog");
  const move = sheet.getByRole("button", { name: "Move to" });
  await target(move, "Move to");
  await move.tap();
  const column = sheet.getByRole("combobox", { name: "Column" });
  const last = sheet.getByRole("button", { name: "Last", exact: true });
  await target(column, "Column");
  await target(last, "Last");
  await column.selectOption("backlog");
  await last.tap();
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__blancoTest?.snapshot().nodes.find(({ id }) => id === "TR-46")?.parentId,
      ),
    )
    .toBe("backlog");
});

test("hard rule 12: Flow phone Lane matches the drag destination and role", async ({ page }) => {
  await page.goto("/e2e/flow.html");
  await page.locator('[data-flow-step="step-review"]').tap();
  const lane = page.getByRole("dialog").getByRole("combobox", { name: "Lane" });
  await target(lane, "Lane");
  await expect(lane).not.toHaveValue("lane-author");
  await lane.selectOption("lane-author");
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__flow?.scene().scene.nodes.find(({ id }) => id === "step-review")?.props,
      ),
    )
    .toMatchObject({ laneId: "lane-author", responsibleRole: "Author" });
});

test("hard rule 12: Architecture phone Boundary matches the drag destination and keeps links", async ({
  page,
}) => {
  await page.goto("/e2e/architecture.html");
  await page.locator('[data-arch-node="wrk-img"]').tap();
  const boundary = page
    .getByRole("dialog")
    .getByRole("combobox", { name: "Boundary", exact: true });
  const edges = () => page.evaluate(() => window.__arch?.scene().scene.edges);
  const before = await edges();
  expect(before?.length).toBeGreaterThan(0);
  await target(boundary, "Boundary");
  await expect(boundary).not.toHaveValue("b-app");
  await boundary.selectOption("b-app");
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__arch?.scene().scene.nodes.find(({ id }) => id === "wrk-img")?.parentId,
      ),
    )
    .toBe("b-app");
  expect(await edges()).toEqual(before);
});

test("hard rule 12: Sequence phone Move up matches the event drag and keeps endpoints", async ({
  page,
}) => {
  await page.goto("/e2e/sequence.html");
  await page.locator("canvas").first().waitFor();
  await page.evaluate(() => window.__sequence?.select("ev-lookup"));
  const diagram = () => page.evaluate(() => window.__sequence?.diagram().scene.nodes);
  const scene = () => page.evaluate(() => window.__sequence?.scene().scene.nodes);
  const before = (await scene())?.find(({ id }) => id === "ev-lookup");
  if (!before) throw new Error("Missing lookup event");
  const order = async (): Promise<boolean> => {
    const nodes = await diagram();
    const lookup = nodes?.find(({ id }) => id === "ev-lookup");
    const post = nodes?.find(({ id }) => id === "ev-post");
    return !!lookup && !!post && lookup.pose.y < post.pose.y;
  };
  expect(await order()).toBe(false);

  const up = page.getByRole("dialog").getByRole("button", { name: "Move up", exact: true });
  await target(up, "Move up");
  await up.tap();
  await expect.poll(order).toBe(true);
  expect((await scene())?.find(({ id }) => id === "ev-lookup")?.props).toEqual(before.props);
});

for (const { example, group, label, name } of [
  {
    example: "Brainstorming and dot voting",
    group: '[data-workshop-theme="theme"]',
    label: "Make walking easier",
    name: /^Make walking easier/,
  },
  {
    example: "Swimlane flowchart",
    group: '[data-flow-lane="review"]',
    label: "Route review",
    name: /^Route review/,
  },
]) {
  test(`TASK62-01: ${example} panel trigger has its visible label and a 44px phone target`, async ({
    page,
  }) => {
    await openExample(page, example);
    const trigger = page.locator(group).getByRole("button").filter({ hasText: label });
    await expect(trigger).toHaveText(label);
    await expect(trigger).toHaveAccessibleName(name);
    await target(trigger, label);
    await trigger.tap();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
}
