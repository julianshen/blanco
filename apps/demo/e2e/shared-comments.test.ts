import AxeBuilder from "@axe-core/playwright";
import { exportSvg } from "@blanco/export";
import type { Checkpoint, HttpBodies } from "@blanco/model";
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

async function room(service: Service, kanban = false) {
  const { token } = await identity(service.server, "ian");
  const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
    token,
    key: "comments-fixture-room",
    body: { title: "Shared comments" },
  });
  await service.stop();
  await service.provisionMembers(boardId);
  await service.start();
  if (kanban) await seedKanban(service.server, boardId);
  const owner = await identity(service.server, "ian");
  return { boardId, token: owner.token };
}

async function openRoom(page: Page, service: Service, boardId: string, actor: string) {
  const wire = await watchRoom(page);
  await page.goto(
    `${service.origin}/?shared=1&room=${encodeURIComponent(boardId)}&identity=${actor}`,
  );
  await expect(page.getByRole("heading", { name: "Shared comments" })).toBeVisible();
  await expect.poll(() => wire.received.some((frame) => frame.t === "ready")).toBe(true);
  return wire;
}

function discussion(page: Page) {
  return page.getByRole("dialog", { name: /^(Comments|Thread|New comment)$/u });
}

function card(page: Page, name = "TR-46 Walking time") {
  return page.getByRole("button", { name, exact: true });
}

function pin(page: Page) {
  return page.getByRole("button", { name: /^Open thread/u });
}

async function writeFirst(page: Page, body: string) {
  const panel = discussion(page);
  await panel.getByRole("textbox", { name: "Comment", exact: true }).fill(body);
  await panel.getByRole("button", { name: "Post comment", exact: true }).click();
  await expect(panel.getByText(body, { exact: true })).toBeVisible();
}

async function reply(page: Page, body: string) {
  const panel = discussion(page);
  await panel.getByRole("textbox", { name: "Reply", exact: true }).fill(body);
  await panel.getByRole("button", { name: "Post reply", exact: true }).click();
  await expect(panel.getByText(body, { exact: true })).toBeVisible();
}

async function frozenExport(service: Service, boardId: string, token: string, key: string) {
  const path = `/boards/${boardId}`;
  const { version } = await request<{ version: { versionId: string } }>(
    service.server,
    `${path}/versions`,
    {
      token,
      key,
      body: { name: key },
    },
  );
  const { stateUrl } = await request<{ stateUrl: string }>(
    service.server,
    `${path}/versions/${version.versionId}/preview`,
    { token },
  );
  const state = await request<Checkpoint>(service.server, stateUrl.slice("/api/v1".length), {
    token,
  });
  const rendered = exportSvg({
    scene: state.scene,
    shape: () => undefined,
    scope: { kind: "board" },
    fallback: "placeholder",
  });
  if (!rendered.ok) throw new Error(rendered.problem.message);
  return rendered.value.svg;
}

test("TASK-80: Ian and Yuki share a card pin, keep a composing reply, and export the same scene", async ({
  browser,
  service,
}, testInfo) => {
  const { boardId, token } = await room(service, true);
  const ianContext = await browser.newContext({ viewport: { width: 1100, height: 760 } });
  const yukiContext = await browser.newContext({ viewport: { width: 1100, height: 760 } });
  const ian = await ianContext.newPage();
  const yuki = await yukiContext.newPage();
  try {
    await openRoom(ian, service, boardId, "ian");
    const yukiWire = await openRoom(yuki, service, boardId, "yuki");
    const before = await frozenExport(service, boardId, token, "Before comments");

    await ian.getByRole("button", { name: "More", exact: true }).click();
    await ian.getByRole("menuitem", { name: "Comment", exact: true }).click();
    await card(ian).click();
    await writeFirst(ian, "Check the walking-time estimate");
    await pin(yuki).click();
    const draft = discussion(yuki).getByRole("textbox", { name: "Reply", exact: true });
    const original = await draft.elementHandle();
    await draft.focus();
    await draft.dispatchEvent("compositionstart", { data: "中" });
    await draft.fill("中");
    await reply(ian, "I checked the route length");
    await expect(discussion(yuki).getByText("I checked the route length")).toBeVisible();
    expect(
      await original.evaluate((element) => ({
        connected: element.isConnected,
        focused: element.ownerDocument.activeElement === element,
      })),
    ).toEqual({ connected: true, focused: true });
    await expect(draft).toHaveValue("中");
    await draft.dispatchEvent("compositionend", { data: "中" });
    await reply(yuki, "The estimate looks right");
    await expect(discussion(ian).getByText("The estimate looks right")).toBeVisible();
    expect(
      await new AxeBuilder({ page: ian })
        .include(".demo-comment-panel")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze(),
    ).toMatchObject({ violations: [] });
    const screenshot = testInfo.outputPath("desktop-comments.png");
    await ian.screenshot({ path: screenshot, animations: "disabled" });
    await testInfo.attach("desktop-comments", { path: screenshot, contentType: "image/png" });

    expect(await frozenExport(service, boardId, token, "After comments")).toBe(before);
    await yukiContext.setOffline(true);
    await yukiWire.disconnect();
    await expect(yuki.getByLabel("Save state", { exact: true })).toContainText("Offline");
    await draft.fill("Still writing");
    await reply(ian, "Added while Yuki was offline");
    await expect(discussion(yuki).getByText("Added while Yuki was offline")).toHaveCount(0);
    await yukiContext.setOffline(false);
    await expect(discussion(yuki).getByText("Added while Yuki was offline")).toBeVisible({
      timeout: 15_000,
    });
    await expect(draft).toBeFocused();
    await expect(draft).toHaveValue("Still writing");

    await discussion(yuki).getByRole("button", { name: "More actions for Yuki" }).click();
    await discussion(yuki).getByRole("button", { name: "Edit", exact: true }).click();
    await discussion(yuki)
      .getByRole("textbox", { name: "Edit comment" })
      .fill("Estimate confirmed");
    await discussion(yuki).getByRole("button", { name: "Save comment" }).click();
    await expect(discussion(ian).getByText("Estimate confirmed")).toBeVisible();
    await expect(
      discussion(ian).getByRole("button", { name: "More actions for Yuki" }),
    ).toHaveCount(0);
    await discussion(yuki).getByRole("button", { name: "More actions for Yuki" }).click();
    await discussion(yuki).getByRole("button", { name: "Delete", exact: true }).click();
    await expect(discussion(ian).getByText("Estimate confirmed")).toHaveCount(0);
    expect(before).not.toContain("Check the walking-time estimate");
    await ian.getByRole("button", { name: "Close comments" }).click();
    await yuki.getByRole("button", { name: "Close comments" }).click();
    const initial = await pin(yuki).boundingBox();
    const source = await card(ian).boundingBox();
    const destination = await card(ian, "TR-38 Map legend").boundingBox();
    if (!initial || !source || !destination) throw new Error("The pin or cards were not laid out");
    await ian.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
    await ian.mouse.down();
    await ian.mouse.move(destination.x + destination.width / 2, destination.y + 5, { steps: 8 });
    await ian.mouse.up();
    await expect(
      yuki
        .getByRole("region", { name: "In Review" })
        .getByRole("button", { name: "TR-46 Walking time" }),
    ).toBeVisible();
    await expect
      .poll(async () => (await pin(yuki).boundingBox())?.x ?? initial.x)
      .not.toBeCloseTo(initial.x, 0);

    const moved = await pin(yuki).boundingBox();
    const result = await rawSubmit(service.server, token, boardId, "delete-pinned-card", [
      { op: "node.remove", id: "TR-46" },
    ]);
    expect(result).toContainEqual(expect.objectContaining({ t: "ack" }));
    await yuki.getByRole("button", { name: "Comments", exact: true }).click();
    await expect(discussion(yuki).getByText("Object deleted", { exact: true })).toBeVisible();
    const deletedPin = yuki.getByRole("button", { name: /^Open thread.*Object deleted$/u });
    expect(await deletedPin.boundingBox()).toEqual(moved);
    expect(yukiWire.received).toContainEqual(
      expect.objectContaining({ t: "resource.changed", kind: "thread" }),
    );
  } finally {
    await Promise.all([ianContext.close(), yukiContext.close()]);
  }
});

test("TASK-80: phone Comment is under More and role and authorship govern the thread sheet", async ({
  browser,
  service,
}, testInfo) => {
  const { boardId, token } = await room(service);
  await request<HttpBodies["threadResponse"]>(service.server, `/boards/${boardId}/threads`, {
    token,
    key: "ian-thread",
    body: { anchor: { kind: "point", at: { x: 85, y: 180 } }, body: "Ian's thread" },
  });
  const viewport = { width: 390, height: 844 };
  const phoneContext = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
  const readerContext = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
  const phone = await phoneContext.newPage();
  const reader = await readerContext.newPage();
  try {
    await openRoom(phone, service, boardId, "commenter");
    await expect(phone.getByText("Comment only", { exact: true })).toBeVisible();
    await expect(phone.getByRole("button", { name: "Comment", exact: true })).toHaveCount(0);
    await phone.getByRole("button", { name: "More", exact: true }).tap();
    await phone
      .getByRole("dialog", { name: "More" })
      .getByRole("button", { name: "Comment", exact: true })
      .tap();
    await phone
      .getByRole("button", { name: "Place comment on canvas" })
      .tap({ position: { x: 205, y: 310 }, timeout: 5_000 });
    await writeFirst(phone, "Cora's thread");
    const panel = discussion(phone);
    const resolve = panel.getByRole("button", { name: "Resolve", exact: true });
    const target = await resolve.boundingBox();
    expect(target?.width).toBeGreaterThanOrEqual(44);
    expect(target?.height).toBeGreaterThanOrEqual(44);
    await resolve.tap();
    await expect(panel.getByRole("button", { name: "Reopen" })).toBeVisible();
    await panel.getByRole("button", { name: "Close comments" }).tap();
    const own = phone.getByRole("button", { name: /^Open thread.*Cora's thread$/u });
    const beforePan = await own.boundingBox();
    if (!beforePan) throw new Error("The point pin was not laid out");
    await phone.getByRole("button", { name: "More", exact: true }).tap();
    const more = phone.getByRole("dialog", { name: "More", exact: true });
    await more.getByRole("button", { name: "Pan right", exact: true }).tap();
    await more.getByRole("button", { name: "Back", exact: true }).tap();
    await expect.poll(async () => (await own.boundingBox())?.x).toBe(beforePan.x - 44);
    await own.tap();
    await expect(panel.getByRole("button", { name: "Reopen" })).toBeVisible();
    const screenshot = testInfo.outputPath("phone-comments.png");
    const phoneReply = panel.getByRole("textbox", { name: "Reply", exact: true });
    await phoneReply.tap();
    await expect(phoneReply).toBeFocused();
    await expect(phoneReply).toBeInViewport({ ratio: 1 });
    await expect(panel.getByRole("heading", { name: "Thread" })).toBeInViewport({ ratio: 1 });
    await phone.screenshot({ path: screenshot, animations: "disabled" });
    await testInfo.attach("phone-comments", { path: screenshot, contentType: "image/png" });
    expect(
      await new AxeBuilder({ page: phone })
        .include(".demo-comment-panel")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze(),
    ).toMatchObject({ violations: [] });

    await panel.getByRole("button", { name: "Back to comments" }).tap();
    await panel.getByRole("button", { name: /^Ian's thread/u }).tap();
    await expect(panel.getByRole("button", { name: "Resolve", exact: true })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: /^More actions/u })).toHaveCount(0);

    await openRoom(reader, service, boardId, "viewer");
    await reader.getByRole("button", { name: "More", exact: true }).tap();
    await reader
      .getByRole("dialog", { name: "More" })
      .getByRole("button", { name: "Comments", exact: true })
      .tap();
    await discussion(reader)
      .getByRole("button", { name: /^Cora's thread/u })
      .tap();
    await expect(discussion(reader).getByText("Cora's thread", { exact: true })).toBeVisible();
    await expect(discussion(reader).getByRole("textbox")).toHaveCount(0);
    await expect(discussion(reader).getByRole("button", { name: "Reopen" })).toHaveCount(0);
  } finally {
    await Promise.all([phoneContext.close(), readerContext.close()]);
  }
});
