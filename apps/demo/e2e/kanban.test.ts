import { expect, test } from "@playwright/test";
import type {} from "./kanban-page";

test("U-03, hard rules 6 and 12: drag and Move to each submit one move and update WIP", async ({
  page,
}) => {
  await page.goto("/e2e/kanban.html?surface=dom");
  const backlog = page.getByRole("region", { name: "Backlog" });
  const review = page.getByRole("region", { name: "In Review" });
  await expect(page.getByRole("region", { name: "In Progress" })).toBeVisible();
  const source = backlog.getByRole("button", { name: "TR-46 Walking time" });
  const target = review.getByRole("button", { name: "TR-38 Map legend" });
  await expect(source).toBeVisible();
  const a = await source.boundingBox(),
    b = await target.boundingBox();
  if (!a || !b) throw new Error("Fixture cards were not laid out");
  const seq = await page.evaluate(() => window.__kanban?.scene().seq);
  if (seq === undefined) throw new Error("Missing initial commit");
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + 5, { steps: 8 });
  await expect(review.locator("[data-kanban-insertion]")).toBeVisible();
  expect(await page.evaluate(() => window.__kanban?.submitted())).toEqual([]);
  await expect(source).toBeVisible();
  await page.mouse.up();
  await expect(review.getByRole("button").first()).toHaveAccessibleName("TR-46 Walking time");
  await expect(page.locator("[data-kanban-insertion]")).toHaveCount(0);
  await expect(review.getByLabel("Work in progress")).toHaveText("2 / 1");
  await expect(review.getByText("WIP limit exceeded")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__kanban?.scene().seq)).toBe(seq + 1);
  expect(await page.evaluate(() => window.__kanban?.submitted())).toEqual([
    [
      {
        op: "domain.run",
        command: "blanco.kanban.move",
        input: {
          cardId: "TR-46",
          columnId: "review",
          position: { at: "before", id: "TR-38" },
        },
      },
    ],
  ]);
  await page.screenshot({ path: "../../.claude/evidence/TASK-26/kanban-board.png" });

  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByLabel("Acceptance text")).toHaveValue(
    "Shows the walking time for the route.",
  );
  await inspector.getByRole("button", { name: "Move to" }).click();
  await inspector.getByRole("combobox", { name: "Column" }).selectOption({ label: "Backlog" });
  await inspector.getByRole("button", { name: "Last" }).click();
  await expect(backlog.getByRole("button").last()).toHaveAccessibleName("TR-46 Walking time");
  await expect(review.getByLabel("Work in progress")).toHaveText("1 / 1");
  await expect(review.getByText("WIP limit exceeded")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__kanban?.scene().seq)).toBe(seq + 2);
  const operations = await page.evaluate(() => window.__kanban?.submitted());
  expect(operations).toHaveLength(2);
  expect(operations?.[1]).toEqual([
    {
      op: "domain.run",
      command: "blanco.kanban.move",
      input: {
        cardId: "TR-46",
        columnId: "backlog",
        position: { at: "last" },
      },
    },
  ]);
});

test("U-03, hard rule 6: Escape cancels a preview and a later drag reorders one column", async ({
  page,
}) => {
  await page.goto("/e2e/kanban.html?surface=dom");
  const backlog = page.getByRole("region", { name: "Backlog" });
  const source = backlog.getByRole("button", { name: "TR-46 Walking time" });
  const target = backlog.getByRole("button", { name: "TR-41 Offline route map" });
  await expect(source).toBeVisible();
  async function startDrag(): Promise<void> {
    const a = await source.boundingBox(),
      b = await target.boundingBox();
    if (!a || !b) throw new Error("Missing card bounds");
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + 5, { steps: 5 });
    await expect(backlog.locator("[data-kanban-insertion]")).toBeVisible();
  }
  await startDrag();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(backlog.locator("[data-kanban-insertion]")).toHaveCount(0);
  expect(await page.evaluate(() => window.__kanban?.submitted())).toEqual([]);
  await expect(backlog.getByRole("button").first()).toHaveAccessibleName("TR-41 Offline route map");

  await startDrag();
  await page.mouse.up();
  await expect(backlog.getByRole("button").first()).toHaveAccessibleName("TR-46 Walking time");
  expect(await page.evaluate(() => window.__kanban?.submitted())).toEqual([
    [
      {
        op: "domain.run",
        command: "blanco.kanban.move",
        input: {
          cardId: "TR-46",
          columnId: "backlog",
          position: { at: "before", id: "TR-41" },
        },
      },
    ],
  ]);
});

test("RV35-02: Kanban paints separate columns and card rows", async ({ page }) => {
  await page.addInitScript(() => {
    const prototype = CanvasRenderingContext2D.prototype;
    const fill: unknown = Reflect.get(prototype, "fillText");
    if (typeof fill !== "function") throw new Error("Missing Canvas fillText");
    prototype.fillText = function (label, x, y, maxWidth) {
      const point = this.getTransform().transformPoint({ x, y });
      performance.mark(`paint|${String(point.x)}|${String(point.y)}|${label}`);
      Reflect.apply(fill, this, maxWidth === undefined ? [label, x, y] : [label, x, y, maxWidth]);
    };
  });
  const draws = () =>
    page.evaluate(() =>
      performance.getEntriesByType("mark").flatMap(({ name }) => {
        const [marker, x, y, label] = name.split("|");
        return marker === "paint" && label
          ? [[label, { x: Number(x), y: Number(y) }] as const]
          : [];
      }),
    );
  await page.goto("/e2e/kanban.html");
  await expect
    .poll(async () => (await draws()).map(([label]) => label))
    .toEqual(
      expect.arrayContaining([
        "Delivery board",
        "Backlog",
        "In Progress",
        "In Review",
        "Walking time",
        "Map legend",
      ]),
    );
  const drawn = new Map(await draws());
  const x = (label: string): number => drawn.get(label)?.x ?? 0;
  const y = (label: string): number => drawn.get(label)?.y ?? 0;
  expect(x("In Progress") - x("Backlog")).toBeGreaterThan(150);
  expect(x("In Review") - x("In Progress")).toBeGreaterThan(150);
  expect(y("Walking time") - y("Offline route map")).toBeGreaterThan(50);
  await page.screenshot({ path: "../../.claude/evidence/TASK-35/kanban-canvas.png" });
});
