import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256Utf8, type Checkpoint, type HttpBodies } from "@blanco/model";
import { expect, test as base, type Page } from "@playwright/test";
import { createServer } from "vite";
import { launchSharedServer } from "./shared-server-process.test";
import { identity, rawSubmit, request, seedKanban, watchRoom } from "./shared-server-wire.test";

const test = base.extend<{ service: Awaited<ReturnType<typeof launchSharedServer>> }>({
  service: async ({ browserName: _browserName }, run) => {
    const service = await launchSharedServer();
    try {
      await run(service);
    } finally {
      await service.close();
    }
  },
});

test("B-01: the start page creates and opens a real shared board", async ({ page, service }) => {
  await page.goto(service.origin);
  await page.getByRole("link", { name: "Shared board", exact: true }).click({ timeout: 4_000 });
  await page.getByLabel("Board title").fill("Shared planning");
  await page.getByRole("button", { name: "Create shared board" }).click();
  await expect(page.getByRole("heading", { name: "Shared planning" })).toBeVisible();
  await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
  await expect(page.getByLabel("Connection state")).toHaveText("Online");
  await page.getByText("Board links", { exact: true }).click();
  await expect(page.getByRole("link", { name: "Open as Yuki" })).toHaveAttribute(
    "href",
    /identity=yuki/,
  );
});

test("TASK65-05 and TASK65-03: the owner can add, undo and redo the first sticky", async ({
  page,
  service,
}) => {
  const wire = await watchRoom(page);
  await page.goto(service.origin);
  await page.getByRole("link", { name: "Shared board", exact: true }).click();
  await page.getByLabel("Board title").fill("Fresh shared board");
  await page.getByRole("button", { name: "Create shared board" }).click();
  await expect(page.getByRole("heading", { name: "Fresh shared board" })).toBeVisible();
  await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
  expect(wire.received).toContainEqual(
    expect.objectContaining({ t: "welcome", role: "owner", head: 0 }),
  );
  await expect(page.getByText("View only", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await expect
    .poll(() => wire.received.find((frame) => frame.t === "ack"))
    .toMatchObject({ t: "ack", seq: 1, outcome: "applied" });
  await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
  expect(wire.received.filter((frame) => frame.t === "commit")).toEqual([
    expect.objectContaining({
      seq: 1,
      ops: [
        expect.objectContaining({
          op: "node.add",
          node: expect.objectContaining({ type: "core.sticky" }),
        }),
      ],
    }),
  ]);
  const create = wire.received.find((frame) => frame.t === "commit" && frame.seq === 1);
  const add = create?.t === "commit" ? create.ops[0] : undefined;
  if (add?.op !== "node.add") throw new Error("Missing initial sticky commit");
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect
    .poll(() => wire.received.find((frame) => frame.t === "ack" && frame.seq === 2))
    .toMatchObject({ outcome: "applied" });
  expect(wire.received).toContainEqual(
    expect.objectContaining({
      t: "commit",
      seq: 2,
      ops: [{ op: "node.remove", id: add.node.id }],
    }),
  );
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  await expect(redo).toBeEnabled();
  await redo.click();
  await expect
    .poll(() => wire.received.find((frame) => frame.t === "ack" && frame.seq === 3))
    .toMatchObject({ outcome: "applied" });
  await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
  const reset = wire.received.find((frame) => frame.t === "reset" && frame.seq === 3);
  if (reset?.t !== "reset")
    throw new Error("Redo must reset the scene to restore the tombstoned sticky ID");
  const { token } = await identity(service.server, "ian");
  const checkpoint = await request<Checkpoint>(
    service.server,
    reset.stateUrl.slice("/api/v1".length),
    { token },
  );
  expect(checkpoint.scene.nodes).toEqual([add.node]);
});

test("B-01: a demo identity link requires pre-existing server membership", async ({
  page,
  service,
}, testInfo) => {
  const { token } = await identity(service.server, "ian");
  const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
    token,
    key: "owner-only",
    body: { title: "Owner-only planning" },
  });
  const response = page.waitForResponse((item) => item.url().endsWith(`/api/v1/boards/${boardId}`));
  await page.goto(roomUrl(service, boardId, "yuki"));
  await expect(page.getByRole("alert")).toContainText("NOT_FOUND");
  const denied = await response;
  expect(denied.status()).toBe(404);
  const body = await denied.text();
  await testInfo.attach("membership-response", { body, contentType: "application/json" });
});

test("B-05: Ian opens and syncs a board directly from an allowlisted demo port", async ({
  page,
  service,
}) => {
  await page.goto(`${service.origin}/?server=${encodeURIComponent(service.server)}`);
  await page.getByLabel("Demo identity").selectOption("ian");
  await page.getByLabel("Board title").fill("Direct reference server");
  const [signedIn] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url() === `${service.server}/api/v1/demo/sessions` &&
        response.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Create shared board" }).click(),
  ]);
  expect(signedIn.status()).toBe(200);
  expect(signedIn.request().postDataJSON()).toEqual({ identity: "ian" });
  await expect(page.getByRole("heading", { name: "Direct reference server" })).toBeVisible();
  await expect(page.getByLabel("Connection state")).toHaveText("Online");
  await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
  const board = new URL(page.url());
  expect(board.origin).toBe(service.origin);
  expect(board.searchParams.get("server")).toBe(service.server);
});

test("B-05: an unlisted demo port shows the shared server connection error", async ({
  page,
  service,
}) => {
  const cacheDir = await mkdtemp(joinPath(tmpdir(), "blanco-unlisted-demo-"));
  try {
    const demo = await createServer({
      root: fileURLToPath(new URL("../", import.meta.url)),
      cacheDir,
      mode: "e2e",
      server: { host: "127.0.0.1", watch: null, hmr: false },
    });
    try {
      await demo.listen(0);
      const [url] = demo.resolvedUrls?.local ?? [];
      if (!url) throw new Error("Missing unlisted demo URL");
      await page.goto(`${url}?server=${encodeURIComponent(service.server)}`);
      await page.getByLabel("Board title").fill("Direct reference server");
      await Promise.all([
        page.waitForEvent("requestfailed", {
          predicate: (request) =>
            request.url() === `${service.server}/api/v1/demo/sessions` &&
            request.method() === "POST",
        }),
        page.getByRole("button", { name: "Create shared board" }).click(),
      ]);
      await expect(page.getByRole("alert")).toHaveText(
        "UNAVAILABLE · Could not reach the shared board server",
      );
    } finally {
      await demo.close();
    }
  } finally {
    await rm(cacheDir, { force: true, recursive: true });
  }
});

type Service = Awaited<ReturnType<typeof launchSharedServer>>;

function roomUrl(service: Service, room: string, actor: string): string {
  return `${service.origin}/?shared=1&room=${encodeURIComponent(room)}&identity=${actor}`;
}

async function fixture(service: Service): Promise<string> {
  const { token } = await identity(service.server, "ian");
  const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
    token,
    key: "create-fixture",
    body: { title: "Shared planning" },
  });
  await service.stop();
  await service.provisionMembers(boardId);
  await service.start();
  await seedKanban(service.server, boardId);
  return boardId;
}

async function join(page: Page, service: Service, room: string, actor: string) {
  const wire = await watchRoom(page);
  await page.goto(roomUrl(service, room, actor));
  await expect(page.getByRole("heading", { name: "Shared planning" })).toBeVisible();
  return wire;
}

function card(page: Page, title = "Walking time") {
  return page.getByRole("button", { name: `TR-46 ${title}`, exact: true });
}

async function editTitle(page: Page, before: string, after: string): Promise<void> {
  await card(page, before).click();
  const input = page
    .getByRole("complementary", { name: "Inspector" })
    .getByLabel("Title", { exact: true });
  await input.fill(after);
  await input.press("Tab");
}

test("T-03, T-06: Ian's card move and Yuki's title edit reach the other browser", async ({
  browser,
  service,
}, testInfo) => {
  const room = await fixture(service);
  const ian = await browser.newPage();
  const yuki = await browser.newPage();
  try {
    const ianWire = await join(ian, service, room, "ian");
    const yukiWire = await join(yuki, service, room, "yuki");
    expect(ianWire.received.slice(0, 3)).toEqual([
      expect.objectContaining({ t: "welcome", epoch: 1, head: 1 }),
      expect.objectContaining({ t: "reset", epoch: 1, seq: 1 }),
      { t: "ready", epoch: 1, seq: 1 },
    ]);
    const square = await card(ian).boundingBox();
    const target = await ian.getByRole("button", { name: "TR-38 Map legend" }).boundingBox();
    if (!square || !target) throw new Error("Kanban cards were not laid out");
    await ian.mouse.move(square.x + square.width / 2, square.y + square.height / 2);
    await ian.mouse.down();
    await ian.mouse.move(target.x + target.width / 2, target.y + 5, { steps: 8 });
    await ian.mouse.up();
    await expect(
      yuki
        .getByRole("region", { name: "In Review" })
        .getByRole("button", { name: "TR-46 Walking time" }),
    ).toBeVisible();
    expect(ianWire.sent.filter((frame) => frame.t === "submit")).toHaveLength(1);
    await editTitle(yuki, "Walking time", "Walking time from Yuki");
    await expect(card(ian, "Walking time from Yuki")).toBeVisible();
    await expect(yuki.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    expect(yukiWire.sent.filter((frame) => frame.t === "submit")).toHaveLength(1);
    await testInfo.attach("collaboration-frames", {
      body: JSON.stringify({ ian: ianWire, yuki: yukiWire }, null, 2),
      contentType: "application/json",
    });
  } finally {
    await Promise.all([ian.close(), yuki.close()]);
  }
});

test("T-03, hard rules 8 and 9: offline editing and lost ack survive a real restart with one commit", async ({
  browser,
  service,
}, testInfo) => {
  const room = await fixture(service);
  const ian = await browser.newPage();
  const yuki = await browser.newPage();
  try {
    const wire = await join(ian, service, room, "ian");
    const observer = await join(yuki, service, room, "yuki");
    await ian.context().setOffline(true);
    await wire.disconnect();
    const state = ian.getByLabel("Save state", { exact: true });
    await expect(state).toContainText("Offline");
    await editTitle(ian, "Walking time", "Edited offline");
    await expect(card(ian, "Edited offline")).toBeVisible();
    await expect(card(yuki)).toBeVisible();
    await expect(state).toContainText("1 changes");
    expect(wire.sent.filter((frame) => frame.t === "submit")).toHaveLength(0);
    wire.holdAcks();
    await ian.context().setOffline(false);
    await expect(card(yuki, "Edited offline")).toBeVisible();
    await expect.poll(() => wire.received.filter((frame) => frame.t === "ack")).toHaveLength(1);
    await expect(state).toHaveText("Pending sync · 1 changes");
    await expect(ian.getByLabel("Connection state")).toHaveText("Syncing");
    const first = wire.sent.find((frame) => frame.t === "submit");
    expect(first).toBeDefined();
    await service.stop();
    await expect(state).toContainText("Offline");
    await expect(yuki.getByLabel("Save state", { exact: true })).toContainText("Offline");
    wire.forwardAcks();
    await service.start();
    await expect(state).toHaveText("Synced", { timeout: 15_000 });
    await expect(yuki.getByLabel("Save state", { exact: true })).toHaveText("Synced", {
      timeout: 15_000,
    });
    await expect(card(yuki, "Edited offline")).toHaveCount(1);
    expect(wire.sent.filter((frame) => frame.t === "submit")).toEqual([first, first]);
    const ack = wire.received.filter((frame) => frame.t === "ack");
    expect(ack).toEqual([ack[0], ack[0]]);
    expect(observer.received.filter((frame) => frame.t === "commit" && frame.seq > 1)).toHaveLength(
      1,
    );
    const { token } = await identity(service.server, "ian");
    expect(
      await request<HttpBodies["board"]>(service.server, `/boards/${room}`, { token }),
    ).toMatchObject({ head: 2 });
    await testInfo.attach("restart-frames", {
      body: JSON.stringify({ ian: wire, yuki: observer }, null, 2),
      contentType: "application/json",
    });
  } finally {
    await Promise.all([ian.close(), yuki.close()]);
  }
});

test("B-01, hard rule 10: viewer and commenter links are read only and the service refuses their writes", async ({
  browser,
  service,
}, testInfo) => {
  const room = await fixture(service);
  const ian = await browser.newPage();
  try {
    await join(ian, service, room, "ian");
    await ian.getByText("Board links", { exact: true }).click();
    for (const [actor, label] of [
      ["viewer", "View only"],
      ["commenter", "Comment only"],
    ] as const) {
      const link = await ian.getByRole("link", { name: `Open as ${actor}` }).getAttribute("href");
      if (!link) throw new Error("Missing role link");
      const visitor = await browser.newPage();
      try {
        await visitor.goto(new URL(link, service.origin).href);
        await expect(visitor.getByText(label, { exact: true })).toBeVisible();
        await expect(visitor.getByLabel("Connection state")).toHaveText(
          `Read-only · ${actor} access`,
        );
        await card(visitor).click();
        await expect(visitor.getByRole("textbox", { name: "Title", exact: true })).toHaveCount(0);
        await expect(visitor.getByRole("button", { name: "Move to" })).toHaveCount(0);
        const { token } = await identity(service.server, actor);
        const frames = await rawSubmit(service.server, token, room, `unauthorized-${actor}`, [
          {
            op: "text.replaceIf",
            at: { nodeId: "TR-46", field: "title" },
            expectedHash: sha256Utf8("Walking time"),
            text: "Forged",
          },
        ]);
        expect(frames).toContainEqual(
          expect.objectContaining({
            t: "reject",
            problem: expect.objectContaining({ code: "PERMISSION_DENIED" }),
          }),
        );
        expect(frames.some((frame) => frame.t === "ack" || frame.t === "commit")).toBe(false);
        await testInfo.attach(`${actor}-rejected-frames`, {
          body: JSON.stringify(frames, null, 2),
          contentType: "application/json",
        });
      } finally {
        await visitor.close();
      }
    }
  } finally {
    await ian.close();
  }
});

test("T-03, C-05: restore resets both browsers and isolates an offline title as a draft", async ({
  browser,
  service,
}, testInfo) => {
  const room = await fixture(service);
  const ian = await browser.newPage();
  const yuki = await browser.newPage();
  const owner = await watchRoom(ian);
  const editor = await watchRoom(yuki);
  try {
    await ian.goto(roomUrl(service, room, "ian"));
    await yuki.goto(roomUrl(service, room, "yuki"));
    await expect(card(ian)).toBeVisible();
    await expect(card(yuki)).toBeVisible();
    const { token } = await identity(service.server, "ian");
    const { version } = await request<{ version: { versionId: string } }>(
      service.server,
      `/boards/${room}/versions`,
      {
        token,
        body: { name: "Before editing" },
        key: "pin-baseline",
      },
    );
    await editTitle(ian, "Walking time", "Later title");
    await expect(card(yuki, "Later title")).toBeVisible();
    await expect(ian.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    await yuki.context().setOffline(true);
    await editor.disconnect();
    await expect(yuki.getByLabel("Save state", { exact: true })).toContainText("Offline");
    await editTitle(yuki, "Later title", "Yuki's offline draft");
    await expect(card(yuki, "Yuki's offline draft")).toBeVisible();
    const path = `/boards/${room}/versions/${version.versionId}`;
    const { expectedEpoch, expectedSeq } = await request<HttpBodies["restoreRequest"]>(
      service.server,
      `${path}/preview`,
      { token },
    );
    const restored = await request<{ epoch: number }>(service.server, `${path}/restore`, {
      token,
      key: "restore-baseline",
      body: { expectedEpoch, expectedSeq },
    });
    await expect(card(ian)).toBeVisible();
    await yuki.context().setOffline(false);
    await expect(card(yuki)).toBeVisible({ timeout: 15_000 });
    for (const wire of [owner, editor]) {
      expect(wire.received).toContainEqual(
        expect.objectContaining({ t: "reset", epoch: restored.epoch }),
      );
      expect(wire.received).toContainEqual(
        expect.objectContaining({ t: "ready", epoch: restored.epoch }),
      );
    }
    expect(
      editor.received.filter((frame) => "epoch" in frame && frame.epoch === restored.epoch),
    ).toEqual([
      expect.objectContaining({ t: "welcome", epoch: restored.epoch, head: 0 }),
      expect.objectContaining({ t: "reset", epoch: restored.epoch, seq: 0 }),
      { t: "ready", epoch: restored.epoch, seq: 0 },
    ]);
    expect(editor.sent.filter((frame) => frame.t === "submit")).toEqual([]);
    await expect(ian.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    await expect(yuki.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    await yuki.getByRole("button", { name: "Review", exact: true }).click({ timeout: 5_000 });
    const drafts = yuki.getByRole("complementary", { name: "Drafts" });
    await expect(drafts.getByText("A version was restored")).toBeVisible();
    await expect(drafts.getByRole("textbox")).toHaveValue("Yuki's offline draft");
  } finally {
    await testInfo.attach("restore-socket-frames", {
      body: JSON.stringify({ owner, editor }, null, 2),
      contentType: "application/json",
    });
    await Promise.all([ian.close(), yuki.close()]);
  }
});
