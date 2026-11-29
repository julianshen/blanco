import { expect, test } from "@playwright/test";
import type {} from "./fab-page";

test("U-08, PaintPort, hard rules 6 and 12: rotate EQ-L07 in Plan B with clearance review, Plan A unchanged", async ({
  page,
}) => {
  await page.goto("/e2e/fab.html");
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  if (!box || box.width < 200 || box.height < 200) {
    throw new Error("Missing PaintPort canvas bounds");
  }

  // Click EQ-L07 in Plan B (pose: x=380, y=120, w=120, h=70)
  await page.mouse.click(box.x + 440, box.y + 155);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("textbox", { name: "Asset" })).toHaveValue("EQ-L07");
  await expect(inspector).toContainText("Plan A: (380, 400) mm · 0°");
  await page.screenshot({ path: "../../.claude/evidence/TASK-34-fab/fab-board.png" });

  // Rotate 90° -> review maintenance envelope affecting Main Wafer Route -> Confirm placement
  await inspector.getByRole("button", { name: "Rotate 90°" }).click();
  await expect(inspector.getByRole("group", { name: "Clearance and routes" })).toContainText(
    "Main Wafer Route",
  );
  await inspector.getByRole("button", { name: "Confirm placement" }).click();

  await expect
    .poll(() =>
      page.evaluate(
        () => window.__fab?.scene().scene.nodes.find((n) => n.id === "eq-l07-b")?.pose.r,
      ),
    )
    .toBeCloseTo(Math.PI / 2, 5);

  const planAEq = await page.evaluate(
    () => window.__fab?.scene().scene.nodes.find((n) => n.id === "eq-l07-a")?.pose,
  );
  expect(planAEq?.r).toBe(0);
  expect(planAEq?.x).toBe(380);

  // Drag EQ-L07 in Plan B right on canvas -> pose.x updates while Plan A keeps x=380
  await canvas.scrollIntoViewIfNeeded();
  const dragBox = await canvas.boundingBox();
  if (!dragBox) throw new Error("Missing canvas bounds for drag");
  await page.mouse.move(dragBox.x + 440, dragBox.y + 155);
  await page.mouse.down();
  await page.mouse.move(dragBox.x + 520, dragBox.y + 155, { steps: 10 });
  await page.waitForTimeout(50);
  await page.mouse.up();
  await inspector.getByRole("button", { name: "Confirm placement" }).click();

  await expect
    .poll(() =>
      page.evaluate(
        () => window.__fab?.scene().scene.nodes.find((n) => n.id === "eq-l07-b")?.pose.x,
      ),
    )
    .toBeGreaterThan(380);

  const planAAfter = await page.evaluate(
    () => window.__fab?.scene().scene.nodes.find((n) => n.id === "eq-l07-a")?.pose.x,
  );
  expect(planAAfter).toBe(380);
});
