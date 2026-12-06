import { expect, test, type Page } from "@playwright/test";
import type {} from "./sequence-page";

test("U-06, PaintPort, hard rules 6 and 12: renders via Board.Canvas, preserves calls on lifeline drag, guards branch exit", async ({
  page,
}) => {
  await page.goto("/e2e/sequence.html");
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  if (!box || box.width < 200 || box.height < 200) {
    throw new Error("Missing PaintPort canvas bounds");
  }

  // Click POST /favorites (pose: x=120, y=110, w=230, h=28) -> inspector shows Call details
  await page.mouse.click(box.x + 235, box.y + 124);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("textbox", { name: "Call" })).toHaveValue("POST /favorites");
  await page.screenshot({ path: "../../.claude/evidence/TASK-34-sequence/sequence-board.png" });

  // Drag DB participant left (pose: x=520, y=30, w=120, h=48) -> pose.x updates, POST /favorites keeps App -> API
  const initialDbX = await page.evaluate(
    () => window.__sequence?.scene().scene.nodes.find((n) => n.id === "p-db")?.pose.x,
  );
  if (initialDbX === undefined) throw new Error("Missing p-db");
  await page.mouse.click(box.x + 580, box.y + 54);
  await expect(inspector.getByRole("textbox", { name: "Participant" })).toHaveValue("DB");
  await page.mouse.move(box.x + 580, box.y + 54);
  await page.mouse.down();
  await page.mouse.move(box.x + 440, box.y + 54, { steps: 10 });
  await page.waitForTimeout(50);
  await page.mouse.up();

  await expect
    .poll(() =>
      page.evaluate(
        () => window.__sequence?.scene().scene.nodes.find((n) => n.id === "p-db")?.pose.x,
      ),
    )
    .toBeLessThan(initialDbX);

  const postProps = await page.evaluate(
    () => window.__sequence?.scene().scene.nodes.find((n) => n.id === "ev-post")?.props,
  );
  expect(postProps?.["fromParticipantId"]).toBe("p-app");
  expect(postProps?.["toParticipantId"]).toBe("p-api");

  // Select a return by its rendered location.
  const fragment = await diagramNode(page, "frag-alt");
  const created = await diagramNode(page, "ev-201");
  if (!fragment || !created) throw new Error("Missing return layout");
  await page.mouse.click(
    box.x + fragment.pose.x + created.pose.x + created.pose.w / 2,
    box.y + fragment.pose.y + created.pose.y + created.pose.h / 2,
  );
  await expect(inspector.getByRole("textbox", { name: "Call" })).toHaveValue("201 Created");

  // Moving event out of fragment branch shows impact confirmation first
  await inspector.getByLabel("Fragment").selectOption("");
  const confirmGroup = inspector.getByRole("group", { name: "Confirm branch impact" });
  await expect(confirmGroup).toContainText("201 Created");
  await inspector.getByRole("button", { name: "Confirm move" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__sequence?.scene().scene.nodes.find((n) => n.id === "ev-201")?.parentId,
      ),
    )
    .toBeNull();

  // Linked return cannot be ordered before its call (POST /favorites)
  await inspector.getByRole("button", { name: "Move up" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__sequence?.scene().scene.nodes.find((n) => n.id === "ev-201")?.parentId,
      ),
    )
    .toBe("frag-alt");
  await inspector.getByRole("button", { name: "Move up" }).click();
  await inspector.getByRole("button", { name: "Confirm move" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__sequence?.scene().scene.nodes.find((n) => n.id === "ev-201")?.parentId,
      ),
    )
    .toBeNull();
  await inspector.getByRole("button", { name: "Move up" }).click();
  await expect(inspector.getByRole("alert")).toContainText("before its call");
});

const inspector = (page: Page) => page.getByRole("complementary", { name: "Inspector" });
const node = (page: Page, id: string) =>
  page.evaluate((id) => window.__sequence?.scene().scene.nodes.find((n) => n.id === id), id);
const diagramNode = (page: Page, id: string) =>
  page.evaluate((id) => window.__sequence?.diagram().scene.nodes.find((n) => n.id === id), id);
async function select(page: Page, id: string) {
  await page.locator("canvas").first().waitFor();
  await page.evaluate((id) => window.__sequence?.select(id), id);
}
async function branchReview(page: Page) {
  await page.goto("/e2e/sequence.html");
  await select(page, "ev-201");
  await inspector(page).getByRole("combobox", { name: "Fragment", exact: true }).selectOption("");
  const review = inspector(page).getByRole("group", { name: "Confirm branch impact" });
  await expect(review).toBeVisible();
  return review;
}
test("RV34-SEQ-01: dirty IME cannot overwrite a newer same-event label", async ({ page }) => {
  await page.goto("/e2e/sequence.html");
  await select(page, "ev-post");
  const box = inspector(page).getByRole("textbox", { name: "Call" });
  await box.dispatchEvent("compositionstart");
  await box.fill("編輯中");
  await page.evaluate(() => window.__sequence?.rename("ev-post", "Remote label"));
  await expect(box).toHaveValue("編輯中");
  await box.evaluate((element) => {
    element.dispatchEvent(
      new CompositionEvent("compositionend", { data: "編輯中", bubbles: true }),
    );
  });
  expect((await node(page, "ev-post"))?.texts["label"]).toBe("Remote label");
  await expect(inspector(page).getByRole("alert")).toContainText("Review the current value");
});
test("selecting another event abandons the old composition", async ({ page }) => {
  await page.goto("/e2e/sequence.html");
  await select(page, "ev-post");
  const box = inspector(page).getByRole("textbox", { name: "Call" });
  await box.dispatchEvent("compositionstart");
  await box.fill("編輯中");
  await select(page, "ev-lookup");
  await box.dispatchEvent("compositionend");
  expect((await node(page, "ev-post"))?.texts["label"]).toBe("POST /favorites");
  expect((await node(page, "ev-lookup"))?.texts["label"]).toBe("Look up favorite");
});
test("untouched text blur performs no replacement after a remote update", async ({ page }) => {
  await page.goto("/e2e/sequence.html");
  await select(page, "ev-post");
  const box = inspector(page).getByRole("textbox", { name: "Call" });
  await box.focus();
  await page.evaluate(() => window.__sequence?.rename("ev-post", "Remote label"));
  await expect(box).toHaveValue("Remote label");
  await box.blur();
  expect(await page.evaluate(() => window.__sequence?.bindingCounts().replacements)).toBe(0);
});
test("RV34-SEQ-02: text bindings release and late failed receipt is shown", async ({ page }) => {
  await page.goto("/e2e/sequence.html");
  await select(page, "ev-post");
  const box = inspector(page).getByRole("textbox", { name: "Call" });
  await box.fill("Changed");
  await box.fill("test delayed failure");

  await expect(inspector(page).getByRole("alert")).toContainText("test write refused", {
    timeout: 1200,
  });
  const initial = await page.evaluate(() => window.__sequence?.bindingCounts());
  expect(initial?.replacements).toBe(2);
  expect((initial?.acquired ?? 0) - (initial?.released ?? 0)).toBe(1);
  await select(page, "ev-lookup");
  await expect(box).toHaveValue("Look up favorite");
  const counts = await page.evaluate(() => window.__sequence?.bindingCounts());
  expect(counts?.released ?? 0).toBeGreaterThan(initial?.released ?? 0);
  expect((counts?.acquired ?? 0) - (counts?.released ?? 0)).toBe(1);
});
test("RV34-SEQ-03: branch confirmation does not revive after switching selection away and back", async ({
  page,
}) => {
  const review = await branchReview(page);
  await select(page, "ev-post");
  await expect(review).toHaveCount(0);
  await select(page, "ev-201");
  await expect(review).toHaveCount(0, { timeout: 1200 });
});
test("RV34-SEQ-03: intervening event change invalidates branch confirmation", async ({ page }) => {
  const review = await branchReview(page);
  await page.evaluate(() => window.__sequence?.rename("ev-201", "Updated 201"));
  await expect(review).toHaveCount(0);
  await expect(inspector(page).getByRole("alert")).toContainText("Review the action again");
  expect((await node(page, "ev-201"))?.parentId).toBe("frag-alt");
  expect(await page.evaluate(() => window.__sequence?.submitted())).toEqual([]);
});
test("RV34-SEQ-04: Move up prompts before leaving a branch", async ({ page }) => {
  await page.goto("/e2e/sequence.html");
  await select(page, "ev-201");
  await inspector(page).getByRole("button", { name: "Move up" }).click();
  expect(await page.evaluate(() => window.__sequence?.submitted())).toEqual([]);
  expect((await node(page, "ev-201"))?.parentId).toBe("frag-alt");
  const review = inspector(page).getByRole("group", { name: "Confirm branch impact" });
  await expect(review).toBeVisible();
  await review.getByRole("button", { name: "Confirm move" }).click();
  expect(await page.evaluate(() => window.__sequence?.submitted())).toEqual([
    [
      {
        op: "domain.run",
        command: "blanco.sequence.reorder",
        input: { eventId: "ev-201", fragmentId: null, position: { at: "before", id: "ev-lookup" } },
      },
    ],
  ]);
  expect((await node(page, "ev-201"))?.parentId).toBeNull();
});

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const bounds = await page.locator("canvas").first().boundingBox();
  if (!bounds) throw Error("Canvas missing");
  await page.mouse.move(bounds.x + from.x, bounds.y + from.y);
  await page.mouse.down();
  await page.mouse.move(bounds.x + to.x, bounds.y + to.y, { steps: 8 });
}
test("RV34-SEQ-05: vertical move reorders event and commits a single domain command", async ({
  page,
}) => {
  await page.goto("/e2e/sequence.html");
  await drag(page, { x: 470, y: 175 }, { x: 470, y: 90 });
  expect(await page.evaluate(() => window.__sequence?.submitted())).toEqual([]);
  await page.mouse.up();
  const submitted = await page.evaluate(() => window.__sequence?.submitted());

  expect(submitted?.[0]?.[0]).toMatchObject({
    op: "domain.run",
    command: "blanco.sequence.reorder",
    input: { eventId: "ev-lookup", fragmentId: null, position: { at: "before", id: "ev-post" } },
  });
  expect(submitted).toHaveLength(1);
  expect(submitted?.[0]).toHaveLength(1);
  expect((await node(page, "ev-lookup"))?.pose.y).toBe(160);
  expect((await diagramNode(page, "ev-lookup"))?.pose.y).toBeLessThan(
    (await diagramNode(page, "ev-post"))?.pose.y ?? 0,
  );
});
test("RV34-SEQ-06: changing directed endpoints moves visible message arrow", async ({ page }) => {
  await page.goto("/e2e/sequence.html");
  await select(page, "ev-post");
  const canvas = page.locator("canvas").first();
  const snapshot = () => canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const before = await snapshot();
  await inspector(page).getByRole("combobox", { name: "Source", exact: true }).selectOption("p-db");
  expect((await node(page, "ev-post"))?.props).toMatchObject({
    fromParticipantId: "p-db",
    toParticipantId: "p-api",
  });
  await expect.poll(async () => (await snapshot()) === before, { timeout: 1200 }).toBe(false);
});
test("RV34-SEQ-05: successful non-drag reorder changes painted vertical order too", async ({
  page,
}) => {
  await page.goto("/e2e/sequence.html");
  await select(page, "ev-lookup");
  const active = inspector(page);
  const beforeLookup = await node(page, "ev-lookup");
  const beforePost = await node(page, "ev-post");
  expect(beforeLookup?.order).toBe("b2");
  expect(beforePost?.pose.y).toBe(110);
  await active.getByRole("button", { name: "Move up" }).click();
  const list = active.getByRole("group", { name: "Event list" });
  await expect(list.getByRole("button").first()).toContainText("Look up favorite");
  const lookup = await diagramNode(page, "ev-lookup");
  const post = await diagramNode(page, "ev-post");

  expect(lookup?.pose.y ?? Infinity).toBeLessThan(post?.pose.y ?? -Infinity);
});

test("lost pointer capture cancels a message reorder without submitting", async ({ page }) => {
  await page.goto("/e2e/sequence.html");
  await drag(page, { x: 470, y: 175 }, { x: 470, y: 90 });
  await page.locator("[data-blanco-stage]").dispatchEvent("lostpointercapture", { pointerId: 1 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.__sequence?.submitted())).toEqual([]);
  expect((await node(page, "ev-lookup"))?.order).toBe("b2");
});

test("RV34-SEQ-03: a change to the reviewed fragment invalidates a branch exit", async ({
  page,
}) => {
  const review = await branchReview(page);
  await page.evaluate(() =>
    window.__sequence?.update([
      {
        op: "field.set",
        target: "node",
        id: "frag-alt",
        path: ["texts", "title"],
        value: "Different outcomes",
      },
    ]),
  );
  await expect(review).toHaveCount(0);
  await expect(inspector(page).getByRole("alert")).toContainText("Review the action again");
  expect(await page.evaluate(() => window.__sequence?.submitted())).toEqual([]);
  expect((await node(page, "ev-201"))?.parentId).toBe("frag-alt");
});

test("RV34-SEQ-04: Move down requires review and cancel leaves the branch unchanged", async ({
  page,
}) => {
  await page.goto("/e2e/sequence.html");
  await select(page, "ev-200");
  await page.evaluate(() =>
    window.__sequence?.update([
      {
        op: "domain.run",
        command: "blanco.sequence.reorder",
        input: { eventId: "ev-lookup", fragmentId: null, position: { at: "last" } },
      },
    ]),
  );
  const panel = inspector(page);
  await panel.getByRole("button", { name: "Move down" }).click();
  const review = panel.getByRole("group", { name: "Confirm branch impact" });
  await expect(review).toBeVisible();
  await review.getByRole("button", { name: "Cancel" }).click();
  await expect(review).toHaveCount(0);
  expect((await node(page, "ev-200"))?.props["branchId"]).toBe("b2");
  expect(await page.evaluate(() => window.__sequence?.submitted())).toEqual([]);
});

test("TASK52-02: phone lifeline placement matches a timeline drag and explains the ends", async ({
  browser,
  page,
}) => {
  await page.goto("/e2e/sequence.html");
  await drag(page, { x: 580, y: 54 }, { x: 310, y: 54 });
  expect(await page.evaluate(() => window.__sequence?.submitted())).toEqual([]);
  await page.mouse.up();

  const snapshot = (view: Page) => view.evaluate(() => window.__sequence?.scene().scene);
  const x = async (view: Page, id: string) =>
    (await snapshot(view))?.nodes.find((n) => n.id === id)?.pose.x;
  await expect.poll(() => x(page, "p-db")).toBe(290);
  const dragged = await snapshot(page);
  const submissions = (view: Page) => view.evaluate(() => window.__sequence?.submitted());
  expect(await submissions(page)).toHaveLength(1);

  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const mobile = await phone.newPage();
    await mobile.goto("/e2e/sequence.html");
    await select(mobile, "p-db");
    const sheet = mobile.getByRole("dialog");
    await sheet.getByRole("button", { name: "Expand sheet" }).tap();
    await expect(sheet.getByRole("textbox", { name: "Participant" })).toHaveValue("DB");
    const left = sheet.getByRole("button", { name: "Move left", exact: true });
    const right = sheet.getByRole("button", { name: "Move right", exact: true });
    await expect(right).toBeDisabled();
    await expect(right).toHaveAccessibleDescription("Already the rightmost lifeline");
    for (const target of [left, right]) {
      const bounds = await target.boundingBox();
      if (!bounds) throw new Error("Missing lifeline movement button");
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
    }
    await left.tap();
    await expect.poll(() => snapshot(mobile)).toEqual(dragged);
    expect(await submissions(mobile)).toEqual(await submissions(page));

    await left.tap();
    await expect.poll(() => x(mobile, "p-db")).toBe(60);
    await expect(left).toBeDisabled();
    await expect(left).toHaveAccessibleDescription("Already the leftmost lifeline");

    await right.tap();
    await expect.poll(() => snapshot(mobile)).toEqual(dragged);
    expect(await submissions(mobile)).toHaveLength(3);
  } finally {
    await phone.close();
  }
});
