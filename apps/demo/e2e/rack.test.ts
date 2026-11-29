import { expect, test } from "@playwright/test";
import type {} from "./rack-page";

test("U-07, PaintPort, hard rules 6 and 12: 45% utilization, conflict rejection, slot mount, plan drag keeps slots", async ({
  page,
}) => {
  await page.goto("/e2e/rack.html");
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  if (!box || box.width < 200 || box.height < 200) {
    throw new Error("Missing PaintPort canvas bounds");
  }

  // Click R02 on canvas (pose: x=60, y=80, w=140, h=110) -> 19 of 42U · 45%
  await page.mouse.click(box.x + 130, box.y + 135);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector).toContainText("19 of 42U · 45%");
  await expect(inspector).toContainText("Dual-face occupancy present");
  await page.screenshot({ path: "../../.claude/evidence/TASK-34-rack/rack-board.png" });

  // Conflicting slot (U1) fails and leaves App Server Unassigned
  await inspector.getByLabel("Start U").fill("1");
  await inspector.getByRole("button", { name: "Mount equipment" }).click();
  await expect(inspector.getByRole("alert")).toContainText("conflict");
  const afterConflict = await page.evaluate(
    () => window.__rack?.scene().scene.nodes.find((n) => n.id === "eq-server")?.props["rackId"],
  );
  expect(afterConflict).toBeNull();

  // Tap available slot U3-U14 and mount App Server -> 21 of 42U · 50%
  await inspector.getByRole("button", { name: /Available · U3–U14/ }).click();
  await inspector.getByRole("button", { name: "Mount equipment" }).click();
  await expect(inspector).toContainText("21 of 42U · 50%");

  // Drag R02 on floor plan -> pose.y updates while App Server preserves rackId and startU
  const initialY = await page.evaluate(
    () => window.__rack?.scene().scene.nodes.find((n) => n.id === "rack-r02")?.pose.y,
  );
  if (initialY === undefined) throw new Error("Missing rack-r02");
  await canvas.scrollIntoViewIfNeeded();
  const dragBox = await canvas.boundingBox();
  if (!dragBox) throw new Error("Missing canvas bounds for drag");
  await page.mouse.move(dragBox.x + 130, dragBox.y + 135);
  await page.mouse.down();
  await page.mouse.move(dragBox.x + 130, dragBox.y + 235, { steps: 10 });
  await page.waitForTimeout(50);
  const beforeRelease = await page.evaluate(() => window.__rack?.submitted().length);
  await page.mouse.up();
  const release = await page.evaluate(() => window.__rack?.submitted().at(-1));
  expect(release).toEqual([
    {
      op: "domain.run",
      command: "blanco.rack.move",
      input: { rackId: "rack-r02", x: 60, y: 180 },
    },
  ]);
  expect(beforeRelease).toBe(2);
  expect(await page.evaluate(() => window.__rack?.submitted().length)).toBe(3);

  await expect
    .poll(() =>
      page.evaluate(
        () => window.__rack?.scene().scene.nodes.find((n) => n.id === "rack-r02")?.pose.y,
      ),
    )
    .toBeGreaterThan(initialY);

  const serverProps = await page.evaluate(
    () => window.__rack?.scene().scene.nodes.find((n) => n.id === "eq-server")?.props,
  );
  expect(serverProps?.["rackId"]).toBe("rack-r02");
  expect(serverProps?.["startU"]).toBe(3);
});
