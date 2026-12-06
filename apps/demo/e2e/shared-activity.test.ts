import AxeBuilder from "@axe-core/playwright";
import type { HttpBodies } from "@blanco/model";
import { expect, test as base, type Page } from "@playwright/test";
import { launchSharedServer } from "./shared-server-process.test";
import { identity, rawSubmit, request, seedKanban, watchRoom } from "./shared-server-wire.test";

type Service = Awaited<ReturnType<typeof launchSharedServer>>;
const test = base.extend<{ service: Service }>({
  service: async ({ browserName: _browserName }, run) => {
    const service = await launchSharedServer();
    try {
      await run(service);
    } finally {
      await service.close();
    }
  },
});

async function room(service: Service) {
  const { token } = await identity(service.server, "ian");
  const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
    token,
    key: "activity-fixture",
    body: { title: "Shared activity" },
  });
  await service.stop();
  await service.provisionMembers(boardId);
  await service.start();
  await seedKanban(service.server, boardId);
  return boardId;
}

async function join(page: Page, service: Service, boardId: string, actor: string) {
  const wire = await watchRoom(page);
  await page.goto(
    `${service.origin}/?shared=1&room=${encodeURIComponent(boardId)}&identity=${actor}`,
  );
  await expect(page.getByRole("heading", { name: "Shared activity" })).toBeVisible();
  await expect.poll(() => wire.received.some(({ t }) => t === "ready")).toBe(true);
  return wire;
}

const activity = (page: Page) => page.getByRole("dialog", { name: "Activity", exact: true });
const feed = (page: Page) => activity(page).getByRole("list", { name: "Recent activity" });
async function openActivity(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Activity", exact: true }).click({ timeout: 5_000 });
}
const card = (page: Page, text = "TR-46 Walking time") =>
  page.getByRole("button", { name: text, exact: true });

async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .include(".demo-activity-panel")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(result.violations).toEqual([]);
}

test("TASK-83: card activity and named versions update live across browsers", async ({
  browser,
  service,
}, testInfo) => {
  const boardId = await room(service);
  const owner = await browser.newContext({ viewport: { width: 1100, height: 760 } });
  const editor = await browser.newContext({ viewport: { width: 1100, height: 760 } });
  const ian = await owner.newPage();
  const yuki = await editor.newPage();
  try {
    await join(ian, service, boardId, "ian");
    await join(yuki, service, boardId, "yuki");
    await openActivity(ian);
    await expect(feed(ian).getByText("Ian", { exact: true })).toBeVisible();

    const source = await card(yuki).boundingBox();
    const destination = await card(yuki, "TR-38 Map legend").boundingBox();
    if (!source || !destination) throw new Error("Cards not laid out");
    await yuki.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
    await yuki.mouse.down();
    await yuki.mouse.move(destination.x + destination.width / 2, destination.y + 5, { steps: 8 });
    await yuki.mouse.up();

    const latest = feed(ian).locator(":scope > li").first();
    await expect(latest.getByText("Yuki", { exact: true })).toBeVisible();
    await expect(latest).toContainText(/Move/u);
    await expect(latest.locator("time")).toHaveAttribute("datetime", /^\d{4}-/u);
    await axe(ian);
    await ian.screenshot({
      path: testInfo.outputPath("desktop-activity.png"),
      animations: "disabled",
    });
    await latest.getByRole("button", { name: "TR-46 Walking time", exact: true }).click();
    const moved = ian
      .getByRole("region", { name: "In Review" })
      .getByRole("button", { name: "TR-46 Walking time" });
    await expect(moved).toBeFocused();
    await expect(moved).toHaveAttribute("aria-pressed", "true");
    const inspector = ian.getByRole("complementary", { name: "Inspector" });
    await expect(inspector.getByText("Latest author: Yuki")).toBeVisible();
    await ian.reload();
    await card(ian).click();
    await expect(inspector.getByText("Latest author: Yuki")).toBeVisible();

    await ian.getByRole("button", { name: "Show canvas" }).click();
    await openActivity(ian);
    await feed(ian)
      .locator(":scope > li")
      .first()
      .getByRole("button", { name: "TR-46 Walking time", exact: true })
      .click();
    await expect(ian.getByRole("region", { name: "Whiteboard" })).toBeFocused();
    await expect(inspector.getByText("Latest author: Yuki")).toBeVisible();

    await ian.getByRole("button", { name: "Board actions", exact: true }).click();
    await ian.getByRole("menuitem", { name: "Versions", exact: true }).click();
    const ownerPanel = ian.getByRole("dialog", { name: "Versions" });
    await expect(ownerPanel.getByText("No named versions yet.")).toBeVisible();
    await yuki.getByRole("button", { name: "Board actions", exact: true }).click();
    await yuki.getByRole("menuitem", { name: "Versions", exact: true }).click();
    const editorPanel = yuki.getByRole("dialog", { name: "Versions" });
    await editorPanel.getByRole("textbox", { name: "Version name" }).fill("Moved to review");
    await editorPanel.getByRole("button", { name: "Create version" }).click();
    await expect(ownerPanel.getByRole("heading", { name: "Moved to review" })).toBeVisible();
    await ownerPanel.getByRole("button", { name: "Close versions" }).click();

    const { token } = await identity(service.server, "ian");
    expect(
      await rawSubmit(service.server, token, boardId, "remove-card", [
        { op: "node.remove", id: "TR-46" },
      ]),
    ).toContainEqual(expect.objectContaining({ t: "ack" }));
    await openActivity(ian);
    await expect(
      feed(ian).getByText("TR-46 · Object deleted", { exact: true }).first(),
    ).toBeVisible();
    await expect(feed(ian).getByRole("button", { name: "TR-46 Walking time" })).toHaveCount(0);
  } finally {
    await Promise.all([owner.close(), editor.close()]);
  }
});

test("TASK-83: phone Activity under Board actions pages without duplicate entries", async ({
  browser,
  service,
}, testInfo) => {
  const boardId = await room(service);
  const { token } = await identity(service.server, "yuki");
  for (let index = 0; index < 25; index++) {
    await request<HttpBodies["createVersionResponse"]>(
      service.server,
      `/boards/${boardId}/versions`,
      {
        token,
        key: `activity-version-${String(index)}`,
        body: { name: `Version ${String(index)}` },
      },
    );
  }
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const phone = await context.newPage();
  try {
    await join(phone, service, boardId, "viewer");
    await expect(
      phone.locator("header.blanco-header").getByRole("button", { name: "Activity" }),
    ).toHaveCount(0);
    await phone.getByRole("button", { name: "Board actions", exact: true }).tap();
    await phone.getByRole("menuitem", { name: "Activity", exact: true }).tap();
    const rows = feed(phone).locator(":scope > li");
    await expect(rows).toHaveCount(25);
    const more = activity(phone).getByRole("button", { name: "Load more" });
    expect((await more.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect((await more.boundingBox())?.width).toBeGreaterThanOrEqual(44);
    await more.tap();
    await expect(rows).toHaveCount(26);
    await expect(more).toHaveCount(0);
    await expect(activity(phone).getByRole("heading", { name: "Activity" })).toBeInViewport();
    const sheet = await activity(phone).boundingBox();
    if (!sheet) throw new Error("Activity sheet is not laid out");
    expect(sheet.y + sheet.height).toBeGreaterThan(740);
    await axe(phone);
    await phone.screenshot({
      path: testInfo.outputPath("phone-activity.png"),
      animations: "disabled",
    });
    await rows.last().getByRole("button", { name: "TR-46 Walking time", exact: true }).tap();
    await phone.getByRole("button", { name: "Expand sheet" }).tap();
    await expect(phone.getByText("Latest author: Ian", { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});
