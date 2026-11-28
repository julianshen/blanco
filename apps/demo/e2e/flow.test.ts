import { expect, test } from "@playwright/test";
import type {} from "./flow-page";

test("U-05, hard rules 6 and 12: drag step across lanes updates role, insertStep splits edge keeping condition", async ({
  page,
}) => {
  await page.goto("/e2e/flow.html");
  const reviewBtn = page.locator('[data-flow-step="step-review"]');
  const authorLane = page.locator('[data-flow-lane="lane-author"]');
  await expect(reviewBtn).toBeVisible();
  await expect(authorLane).toBeVisible();

  const seq = await page.evaluate(() => window.__flow?.scene().seq);
  if (seq === undefined) throw new Error("Missing initial seq");

  // Drag Review copy into Author lane -> 0 commits during drag, 1 setLane commit on release
  const a = await reviewBtn.boundingBox();
  const b = await authorLane.boundingBox();
  if (!a || !b) throw new Error("Missing flow bounds");

  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 80, b.y + b.height / 2, { steps: 6 });
  await expect(authorLane).toHaveAttribute("data-flow-drop-target", "true");
  expect(await page.evaluate(() => window.__flow?.submitted())).toEqual([]);
  await page.mouse.up();

  await expect.poll(() => page.evaluate(() => window.__flow?.scene().seq)).toBe(seq + 1);
  const movedStep = await page.evaluate(() =>
    window.__flow?.scene().scene.nodes.find((n) => n.id === "step-review"),
  );
  expect(movedStep?.props["laneId"]).toBe("lane-author");
  expect(movedStep?.props["responsibleRole"]).toBe("Author");

  // Select Approved? decision -> inspect branches and split Yes edge atomically
  await page.locator('[data-flow-step="step-approved"]').click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector).toContainText("Branches (2 connected)");
  await page.screenshot({ path: "../../.claude/evidence/TASK-34-flow/flow-chart.png" });

  await inspector.getByRole("button", { name: "Insert step on Yes" }).click();
  await expect.poll(() => page.evaluate(() => window.__flow?.scene().scene.edges.length)).toBe(7);
  const yesEdge = await page.evaluate(() =>
    window.__flow?.scene().scene.edges.find((e) => e.id === "edge-yes"),
  );
  expect(yesEdge?.texts["condition"]).toBe("Yes");
});
