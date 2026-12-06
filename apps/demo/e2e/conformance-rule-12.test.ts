import { expect, test, type Locator, type Page } from "@playwright/test";
import type {} from "./flow-page";
import { phoneViewport } from "./demo-example.config";

test.use(phoneViewport);

async function target(control: Locator, name: string): Promise<void> {
  await expect(control).toBeVisible();
  const box = await control.boundingBox();
  if (!box) throw new Error(`Missing phone target: ${name}`);
  expect(box.width, `${name} width`).toBeGreaterThanOrEqual(44);
  expect(box.height, `${name} height`).toBeGreaterThanOrEqual(44);
}

const edgeBetween = (page: Page, from: string, to: string) => pageEdge(page, from, to);

async function pageEdge(page: Page, from: string, to: string) {
  return page.evaluate(
    ({ from, to }) => {
      const edge = window.__flow
        ?.scene()
        .scene.edges.find(
          (candidate) =>
            candidate.a.kind === "bound" &&
            candidate.a.target === from &&
            candidate.b.kind === "bound" &&
            candidate.b.target === to,
        );
      if (!edge) return undefined;
      return {
        a: edge.a.kind === "bound" ? edge.a.target : undefined,
        b: edge.b.kind === "bound" ? edge.b.target : undefined,
        condition: edge.texts["condition"] ?? "",
      };
    },
    { from, to },
  );
}

test("hard rule 12: Flow phone branch matches the port gesture and keeps its condition", async ({
  page,
}) => {
  await page.goto("/e2e/flow.html");
  await page.locator('[data-flow-step="step-review"]').tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Expand sheet" }).tap();
  const connect = sheet.getByRole("button", { name: "Connect branch", exact: true });
  await target(connect, "Connect branch");
  await connect.tap();
  const condition = sheet.getByLabel("Branch condition", { exact: true });
  const destination = sheet.getByLabel("Branch destination", { exact: true });
  const add = sheet.getByRole("button", { name: "Add branch", exact: true });
  await target(condition, "Branch condition");
  await target(destination, "Branch destination");
  await target(add, "Add branch");
  await expect(sheet.getByRole("option").filter({ hasText: "Schedule release" })).toHaveCount(1);
  await condition.fill("Copy ready");
  await destination.selectOption("step-schedule");
  await add.tap();
  await expect
    .poll(() => edgeBetween(page, "step-review", "step-schedule"))
    .toEqual({
      a: "step-review",
      b: "step-schedule",
      condition: "Copy ready",
    });

  await page.reload();
  await page.locator('[data-flow-step="step-review"]').waitFor();
  const out = page.locator('[data-flow-out="step-review"]');
  const targetStep = page.locator('[data-flow-step="step-schedule"]');
  const from = await out.boundingBox();
  const to = await targetStep.boundingBox();
  if (!from || !to) throw new Error("Missing Flow port bounds");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(() => edgeBetween(page, "step-review", "step-schedule"))
    .toEqual({
      a: "step-review",
      b: "step-schedule",
      condition: "",
    });
});
