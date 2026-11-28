import { expect, test, type Page } from "@playwright/test";
import type {} from "./architecture-page";

test("U-04, hard rules 6 and 12: move worker across boundaries preserving links, rename event, and connect without drag", async ({
  page,
}) => {
  await page.goto("/e2e/architecture.html");
  const workerBtn = page.locator('[data-arch-node="wrk-img"]');
  const appBoundary = page.locator('[data-arch-boundary="b-app"]');
  await expect(workerBtn).toBeVisible();
  await expect(appBoundary).toBeVisible();

  const beforeEdges = await page.evaluate(() =>
    window.__arch?.scene().scene.edges.map(({ id, a, b }) => ({ id, a, b })),
  );
  const seq = await page.evaluate(() => window.__arch?.scene().seq);
  if (seq === undefined) throw new Error("Missing initial seq");

  // Drag Image Worker into Application services boundary -> queue and storage links survive
  const a = await workerBtn.boundingBox();
  const b = await appBoundary.boundingBox();
  if (!a || !b) throw new Error("Missing architecture bounds");

  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + 20, { steps: 6 });
  await expect(appBoundary).toHaveAttribute("data-arch-drop-target", "true");
  expect(await page.evaluate(() => window.__arch?.submitted())).toEqual([]);
  await page.mouse.up();

  await expect.poll(() => page.evaluate(() => window.__arch?.scene().seq)).toBe(seq + 1);
  const worker = await page.evaluate(() =>
    window.__arch?.scene().scene.nodes.find((n) => n.id === "wrk-img"),
  );
  expect(worker?.parentId).toBe("b-app");
  expect(
    await page.evaluate(() =>
      window.__arch?.scene().scene.edges.map(({ id, a, b }) => ({ id, a, b })),
    ),
  ).toEqual(beforeEdges);

  // Select Image Worker -> rename event in inspector updates diagram
  await workerBtn.click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const eventInput = inspector.getByLabel("Event for link-q-wrk");
  await eventInput.fill("image.uploaded");
  await eventInput.blur();
  await expect(page.getByLabel("Dependencies")).toContainText("image.uploaded");

  await page.screenshot({
    path: "../../.claude/evidence/TASK-34-architecture/architecture-board.png",
  });

  // Non-drag Connect endpoints commits one blanco.architecture.connect transaction
  await inspector.getByRole("button", { name: "Connect endpoints" }).click();
  await inspector.getByLabel("Target component").selectOption("svc-api");
  await inspector.getByLabel("Event", { exact: true }).fill("worker.ack");
  await inspector.getByRole("button", { name: "Create link" }).click();
  await expect.poll(() => page.evaluate(() => window.__arch?.scene().scene.edges.length)).toBe(4);
  await expect(page.getByLabel("Dependencies")).toContainText("worker.ack");
});

const worker = '[data-arch-node="wrk-img"]';
const queue = '[data-arch-node="q-job"]';
const panel = (page: Page) => page.getByRole("complementary", { name: "Inspector" });
test("RV34-ARCH-02: an untouched event input must preserve a committed update on blur", async ({
  page,
}) => {
  await page.goto("/e2e/architecture.html");
  await page.locator(worker).click();
  const event = panel(page).getByLabel("Event for link-q-wrk");
  await event.focus();
  await page.evaluate(() =>
    window.__arch?.update([
      { op: "field.set", target: "edge", id: "link-q-wrk", path: ["event"], value: "remote.event" },
    ]),
  );
  await expect(page.getByLabel("Dependencies")).toContainText("remote.event");
  await event.blur();
  expect(
    await page.evaluate(
      () => window.__arch?.scene().scene.edges.find((e) => e.id === "link-q-wrk")?.props["event"],
    ),
  ).toBe("remote.event");
});

test("RV34-ARCH-03: switching components cannot commit the previous component's name composition", async ({
  page,
}) => {
  await page.goto("/e2e/architecture.html");
  await page.locator(worker).click();
  const name = panel(page).getByRole("textbox", { name: "Name", exact: true });
  await name.dispatchEvent("compositionstart");
  await name.fill("画像処理");
  await page.locator(queue).click();
  await name.dispatchEvent("compositionend");
  expect(
    await page.evaluate(
      () => window.__arch?.scene().scene.nodes.find((n) => n.id === "q-job")?.texts["name"],
    ),
  ).toBe("Job queue");
});

test("RV34-ARCH-01: pending dependency disposition cannot delete a different selection", async ({
  page,
}) => {
  await page.goto("/e2e/architecture.html");
  await page.locator(worker).click();
  await panel(page).getByRole("button", { name: "Delete component" }).click();
  const confirm = panel(page).getByRole("button", { name: "Confirm delete" });
  await expect(confirm).toBeVisible();
  await page.locator(queue).click();
  await expect(confirm).toHaveCount(0);
  await expect(panel(page).getByRole("alert")).toContainText("selection changed");
  expect(
    await page.evaluate(() => window.__arch?.scene().scene.nodes.some((n) => n.id === "q-job")),
  ).toBe(true);
  expect(await page.evaluate(() => window.__arch?.submitted())).toEqual([]);
});

test("RV34-ARCH-04: connect cannot silently substitute a deleted selected target", async ({
  page,
}) => {
  await page.goto("/e2e/architecture.html");
  await page.locator(worker).click();
  await panel(page).getByRole("button", { name: "Connect endpoints" }).click();
  await panel(page).getByLabel("Target component").selectOption("svc-client");
  await page.evaluate(() => window.__arch?.update([{ op: "node.remove", id: "svc-client" }]));
  const create = panel(page).getByRole("button", { name: "Create link" });
  await expect(create).toBeDisabled();
  await expect(panel(page).getByRole("alert")).toContainText("target is no longer available");
  expect(await page.evaluate(() => window.__arch?.submitted())).toEqual([]);
});

test("RV34-ARCH-05: boundary drag must not restore a stale pose", async ({ page }) => {
  await page.goto("/e2e/architecture.html");
  const target = page.locator('[data-arch-boundary="b-app"]');
  const a = await page.locator(worker).boundingBox();
  const b = await target.boundingBox();
  if (!a || !b) throw new Error("Missing drag bounds");
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + 20, { steps: 8 });
  await expect(target).toHaveAttribute("data-arch-drop-target", "true");
  await page.evaluate(() =>
    window.__arch?.update([
      {
        op: "node.place",
        id: "wrk-img",
        parentId: "b-img",
        order: "b4",
        pose: { x: 123, y: 45, w: 180, h: 88, r: 0 },
      },
    ]),
  );
  await page.mouse.up();
  expect(
    await page.evaluate(() => window.__arch?.scene().scene.nodes.find((n) => n.id === "wrk-img")),
  ).toMatchObject({ parentId: "b-app", pose: { x: 123 } });
});

test("RV34-ARCH-06: two create actions with the same timestamp use distinct IDs", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-29T10:00:00Z"));
  await page.goto("/e2e/architecture.html");
  await page.locator(worker).click();
  for (const event of ["first.created", "second.created"]) {
    await panel(page).getByRole("button", { name: "Connect endpoints" }).click();
    await panel(page).getByLabel("Target component").selectOption("svc-client");
    await panel(page).getByLabel("Event", { exact: true }).fill(event);
    await panel(page).getByRole("button", { name: "Create link" }).click();
    await expect(page.getByLabel("Dependencies")).toContainText(event);
  }
  expect(
    await page.evaluate(() => window.__arch?.scene().scene.edges.map((e) => e.props["event"])),
  ).toEqual(expect.arrayContaining(["first.created", "second.created"]));
});
