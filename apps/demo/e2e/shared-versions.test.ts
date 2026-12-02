import AxeBuilder from "@axe-core/playwright";
import type { HttpBodies } from "@blanco/model";
import { expect, test as base, type Page } from "@playwright/test";
import { launchSharedServer } from "./shared-server-process.test";
import { identity, request, seedKanban, watchRoom } from "./shared-server-wire.test";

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

async function board(service: Service, kanban = false) {
  const { token } = await identity(service.server, "ian");
  const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
    token,
    key: "versions-board",
    body: { title: "Shared versions" },
  });
  await service.stop();
  await service.provisionMembers(boardId);
  await service.start();
  if (kanban) await seedKanban(service.server, boardId);
  return boardId;
}

async function join(page: Page, service: Service, boardId: string, actor: string) {
  const wire = await watchRoom(page);
  await page.goto(
    `${service.origin}/?shared=1&room=${encodeURIComponent(boardId)}&identity=${actor}`,
  );
  await expect(page.getByRole("heading", { name: "Shared versions" })).toBeVisible();
  return wire;
}

const panel = (page: Page) => page.getByRole("dialog", { name: "Versions", exact: true });
async function openVersions(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Versions", exact: true }).click({ timeout: 5_000 });
}
const card = (page: Page, title = "Walking time") =>
  page.getByRole("button", { name: `TR-46 ${title}`, exact: true });

async function create(page: Page, name: string) {
  const input = panel(page).getByRole("textbox", { name: "Version name" });
  await expect(input).toBeVisible();
  await input.fill(name);
  await panel(page)
    .getByRole("button", { name: "Create version", exact: true })
    .click({ timeout: 5_000 });
  await expect(panel(page).getByRole("heading", { name, exact: true })).toBeVisible();
}

async function editTitle(page: Page, before: string, after: string) {
  await card(page, before).click();
  const field = page
    .getByRole("complementary", { name: "Inspector" })
    .getByLabel("Title", { exact: true });
  await field.fill(after);
  await field.press("Tab");
}

function observePreview(page: Page): Promise<HttpBodies["previewRestoreResponse"]> {
  return page
    .waitForResponse((response) => response.url().endsWith("/preview"), { timeout: 10_000 })
    .then(async (response) => {
      expect(response.status()).toBe(200);
      return (await response.json()) as HttpBodies["previewRestoreResponse"];
    });
}

async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .include(".demo-versions-panel")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(result.violations).toEqual([]);
}

test("TASK-82 A-03: a stale restore requires a fresh preview and quarantines the editor's offline edit", async ({
  browser,
  service,
}, testInfo) => {
  const boardId = await board(service, true);
  const owner = await browser.newContext({ viewport: { width: 1100, height: 760 } });
  const editor = await browser.newContext({ viewport: { width: 1100, height: 760 } });
  const reader = await browser.newContext();
  const ian = await owner.newPage();
  const yuki = await editor.newPage();
  const viewer = await reader.newPage();
  try {
    const ownerWire = await join(ian, service, boardId, "ian");
    const editorWire = await join(yuki, service, boardId, "yuki");
    await join(viewer, service, boardId, "viewer");
    await expect(ian.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    await expect(ian.getByRole("status", { name: "Version notice" })).toBeEmpty();
    await openVersions(yuki);
    await create(yuki, "Walking time baseline");
    await expect(panel(yuki).getByRole("button", { name: /^Restore/u })).toHaveCount(0);
    await panel(yuki).getByRole("button", { name: "Close versions" }).click();

    await editTitle(ian, "Walking time", "Updated estimate");
    const imageCommit = expect.poll(() =>
      ownerWire.received.some(
        (frame) =>
          frame.t === "commit" && frame.assets?.some(({ name }) => name === "estimate.png"),
      ),
    );
    await ian.locator('input[type="file"][aria-label="Insert image file"]').setInputFiles({
      name: "estimate.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFUlEQVR42mMUP6rJgA0wMeAApEsAAGXMAQ0bvhEpAAAAAElFTkSuQmCC",
        "base64",
      ),
    });
    await imageCommit.toBe(true);
    await expect(card(yuki, "Updated estimate")).toBeVisible();
    await openVersions(viewer);
    await expect(
      panel(viewer).getByRole("heading", { name: "Walking time baseline" }),
    ).toBeVisible();
    await expect(panel(viewer).getByRole("button", { name: "Create version" })).toHaveCount(0);
    await expect(panel(viewer).getByRole("button", { name: /^Restore/u })).toHaveCount(0);
    await panel(viewer).getByRole("button", { name: "Close versions" }).click();
    await openVersions(ian);
    await expect(panel(ian).getByText("Yuki", { exact: true })).toBeVisible();
    await expect(panel(ian).locator("time").first()).toHaveAttribute("datetime", /^\d{4}-/u);
    await create(ian, "Updated checkpoint");
    await panel(ian).getByRole("button", { name: "Close versions" }).click();
    await openVersions(ian);
    await expect(
      panel(ian).getByRole("list", { name: "Named versions" }).getByRole("heading"),
    ).toHaveText(["Updated checkpoint", "Walking time baseline"]);

    const initialPreview = observePreview(ian);
    await panel(ian).getByRole("button", { name: "Restore Walking time baseline" }).click();
    const initialBaseline = await initialPreview;
    const restore = panel(ian).getByRole("button", { name: "Confirm restore" });
    await expect(restore).toBeVisible();
    await expect(panel(ian).getByRole("list", { name: "Changed objects" })).toContainText("TR-46");
    await expect(panel(ian).getByRole("list", { name: "Changed assets" })).toContainText(
      "Remove · estimate.png",
    );
    await axe(ian);
    await ian.screenshot({
      path: testInfo.outputPath("desktop-versions.png"),
      animations: "disabled",
    });

    await editTitle(yuki, "Updated estimate", "Changed after preview");
    await expect(card(ian, "Changed after preview")).toBeVisible();
    const conflict = ian.waitForResponse(
      (res) => res.url().endsWith("/restore") && res.request().method() === "POST",
    );
    await restore.click();
    const refused = await conflict;
    expect(refused.status()).toBe(409);
    expect(refused.request().postDataJSON()).toEqual({
      expectedEpoch: initialBaseline.expectedEpoch,
      expectedSeq: initialBaseline.expectedSeq,
    });
    await expect(panel(ian).getByRole("alert")).toContainText(
      "The board changed since the preview",
    );
    await expect(restore).toHaveCount(0);
    await expect(card(ian, "Changed after preview")).toBeVisible();

    const sentBeforeOffline = editorWire.sent.filter((frame) => frame.t === "submit").length;
    await editor.setOffline(true);
    await editorWire.disconnect();
    await expect(yuki.getByLabel("Save state", { exact: true })).toContainText("Offline");
    await editTitle(yuki, "Changed after preview", "Yuki's offline draft");
    await expect(card(yuki, "Yuki's offline draft")).toBeVisible();

    const freshPreview = observePreview(ian);
    await panel(ian).getByRole("button", { name: "Preview again" }).click();
    const freshBaseline = await freshPreview;
    expect(freshBaseline.expectedSeq).toBeGreaterThan(initialBaseline.expectedSeq);
    await expect(restore).toBeVisible();
    const accepted = ian.waitForResponse(
      (res) => res.url().endsWith("/restore") && res.request().method() === "POST",
    );
    await restore.click();
    const restored = await accepted;
    expect(restored.status()).toBe(200);
    expect(restored.request().postDataJSON()).toEqual({
      expectedEpoch: freshBaseline.expectedEpoch,
      expectedSeq: freshBaseline.expectedSeq,
    });
    await expect(card(ian)).toBeVisible();
    await expect(card(viewer)).toBeVisible();
    await expect(viewer.getByRole("status", { name: "Version notice" })).toHaveText(
      "A version was restored",
    );
    await expect(ian.getByRole("status", { name: "Version notice" })).toHaveText(
      "A version was restored",
    );
    await expect(panel(ian).getByRole("heading", { name: "Before restore" })).toBeVisible();
    await panel(ian).getByRole("button", { name: "Restore Before restore" }).click();
    await expect(panel(ian).getByRole("list", { name: "Changed objects" })).toContainText(
      "Changed after preview",
    );
    await expect(panel(ian).getByRole("list", { name: "Changed assets" })).toContainText(
      "Add · estimate.png",
    );

    await editor.setOffline(false);
    await expect(card(yuki)).toBeVisible({ timeout: 15_000 });
    await expect(yuki.getByRole("status", { name: "Version notice" })).toHaveText(
      "A version was restored",
    );
    await expect(card(yuki, "Yuki's offline draft")).toHaveCount(0);
    expect(editorWire.sent.filter((frame) => frame.t === "submit")).toHaveLength(sentBeforeOffline);
    expect(ownerWire.received).toContainEqual(expect.objectContaining({ t: "reset" }));
    const review = yuki.getByRole("button", { name: "Review", exact: true });
    await expect(review).toBeVisible();
    await review.click();
    await expect(
      yuki.getByRole("complementary", { name: "Drafts" }).getByRole("textbox"),
    ).toHaveValue("Yuki's offline draft");
  } finally {
    await Promise.all([owner.close(), editor.close(), reader.close()]);
  }
});

test("TASK-82 A-03 Q-02: phone Versions opens under More with reachable controls", async ({
  browser,
  service,
}, testInfo) => {
  const boardId = await board(service);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const phone = await context.newPage();
  try {
    await join(phone, service, boardId, "ian");
    await expect(
      phone.locator("header.blanco-header").getByRole("button", { name: "Versions" }),
    ).toHaveCount(0);
    await phone.getByRole("button", { name: "More", exact: true }).tap();
    await phone
      .getByRole("dialog", { name: "More" })
      .getByRole("button", { name: "Versions", exact: true })
      .tap({ timeout: 5_000 });
    await create(phone, "Phone baseline");
    await expect(phone.getByRole("status", { name: "Version notice" })).toBeEmpty();
    const input = panel(phone).getByRole("textbox", { name: "Version name" });
    for (const field of await panel(phone).getByRole("button").all()) {
      const size = await field.boundingBox();
      expect(size?.width).toBeGreaterThanOrEqual(44);
      expect(size?.height).toBeGreaterThanOrEqual(44);
    }
    const bounds = await panel(phone).boundingBox();
    expect(bounds?.y).toBeGreaterThan(422);
    await expect(input).toBeInViewport();
    expect((await input.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await axe(phone);
    await phone.screenshot({
      path: testInfo.outputPath("phone-versions.png"),
      animations: "disabled",
    });
  } finally {
    await context.close();
  }
});
