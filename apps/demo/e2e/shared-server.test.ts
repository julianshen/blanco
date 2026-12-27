import { size } from "@blanco/theme";
import AxeBuilder from "@axe-core/playwright";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { fileURLToPath } from "node:url";
import {
  sha256Hex,
  sha256Utf8,
  type Checkpoint,
  type HttpBodies,
  type PresenceFrame,
  type SceneNode,
  type ServerFrame,
} from "@blanco/model";
import { workshopShapes } from "@blanco/plugin-workshop/rules";
import { readNativeFile } from "@blanco/export";
import { expect, test as base, type Page, type Response } from "@playwright/test";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { createServer } from "vite";
import {
  copyEmptyDatabase,
  createFixtureDirectory,
  launchSharedServer,
  removeFixtureDirectory,
  startFixtureProcess,
} from "./shared-server-process.test";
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
  await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Board links", exact: true }).click();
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
  await page.keyboard.press("Enter");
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
  await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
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
    await removeFixtureDirectory(cacheDir);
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

async function membersFixture(service: Service, key = "create-members-fixture"): Promise<string> {
  const { token } = await identity(service.server, "ian");
  const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
    token,
    key,
    body: { title: "Shared planning" },
  });
  await service.stop();
  await service.provisionMembers(boardId);
  await service.start();
  return boardId;
}

function workshopSeed(): readonly SceneNode[] {
  const make = (
    type: string,
    id: string,
    order: string,
    props: SceneNode["props"],
    texts: SceneNode["texts"] = {},
  ): SceneNode => {
    const shape = workshopShapes.find((candidate) => candidate.type === `blanco.workshop.${type}`);
    if (!shape) throw new Error(`Unknown Workshop shape ${type}`);
    const defaults = shape.defaults();
    return {
      ...defaults,
      type: shape.type,
      id,
      order,
      v: shape.v,
      parentId: null,
      assetIds: [],
      props: { ...defaults.props, ...props },
      texts: { ...defaults.texts, ...texts },
    };
  };
  return [
    make("theme", "theme", "a", {}, { title: "Walking in the rain" }),
    make("sticky", "idea-a", "b", { themeId: "theme" }, { body: "Offline checklist" }),
    make("sticky", "idea-b", "c", { themeId: "theme" }, { body: "Share a route" }),
    make("round", "round", "d", { budgetPerMember: 1 }, { title: "Which idea should we test?" }),
    make("candidate", "candidate-a", "e", { roundId: "round", ideaId: "idea-a" }),
    make("candidate", "candidate-b", "f", { roundId: "round", ideaId: "idea-b" }),
  ];
}

test("TASK-89 R-25 U-02 R-19 C-04: Workshop Undo frees a point and respects a closed round", async ({
  browser,
  service,
}, info) => {
  for (const surface of ["desktop", "phone"] as const) {
    const room = await membersFixture(service, `workshop-${surface}`);
    const { token } = await identity(service.server, "ian");
    const setup = await rawSubmit(
      service.server,
      token,
      room,
      "seed-workshop",
      workshopSeed().map((node) => ({ op: "node.add", node })),
    );
    expect(setup.at(-1)).toMatchObject({ t: "ack" });
    const isPhone = surface === "phone";
    const member = await browser.newPage(
      isPhone
        ? {
            viewport: { width: 390, height: 844 },
            hasTouch: true,
            isMobile: true,
          }
        : {},
    );
    const facilitator = await browser.newPage();
    const openWorkshop = (page: Page, actor: string) =>
      page.goto(
        `${service.origin}/e2e/workshop-shared.html?room=${encodeURIComponent(room)}&identity=${actor}`,
      );
    const round = member.getByLabel("Voting round", { exact: true });
    const points = round.getByLabel("Points remaining");
    const undo = async () => {
      if (isPhone) {
        const more = member.getByRole("button", { name: "More", exact: true });
        const box = await more.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
        await more.tap();
      }
      const actions = isPhone
        ? member.getByRole("dialog", { name: "More tools", exact: true })
        : member;
      const button = actions.getByRole("button", { name: "Undo", exact: true });
      await expect(button).toBeEnabled();
      if (isPhone) {
        const box = await button.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
        await button.tap();
      } else await button.click();
    };
    const voteFor = async (name: string) => {
      if (isPhone) {
        await member.getByRole("button", { name, exact: true }).tap();
        const sheet = member.getByRole("dialog", { name: `Workshop sticky: ${name}`, exact: true });
        await sheet.getByRole("button", { name: "Expand sheet" }).tap();
        await sheet.getByRole("button", { name: "+1 vote", exact: true }).tap({ timeout: 5_000 });
        await sheet.getByRole("button", { name: "Submit", exact: true }).tap({ timeout: 5_000 });
        await sheet.getByRole("button", { name: "Done", exact: true }).tap({ timeout: 5_000 });
      } else {
        await member.getByRole("button", { name: `+1, vote for ${name}`, exact: true }).click();
      }
      await expect(points).toHaveText("Points remaining: 0");
      await expect(member.getByLabel("Save state")).toHaveText("Synced");
    };
    try {
      const wire = await watchRoom(member);
      await openWorkshop(member, "yuki");
      await openWorkshop(facilitator, "ian");
      await expect(points).toHaveText("Points remaining: 1");
      await voteFor("Offline checklist");
      await undo();
      await expect(points).toHaveText("Points remaining: 1");
      await expect(member.getByLabel("Votes for Offline checklist")).toHaveText("0 votes");
      await member.screenshot({ path: info.outputPath(`workshop-${surface}-vote-undo.png`) });
      await voteFor("Share a route");
      await facilitator.getByRole("button", { name: "End round", exact: true }).click();
      await expect(round.getByRole("button", { name: "Round closed" })).toBeDisabled();
      await undo();
      await expect
        .poll(() => wire.received.filter((frame) => frame.t === "ack").at(-1))
        .toMatchObject({
          outcome: "noop",
          skipped: [{ id: "candidate-b", field: "Vote", reason: "Voting round is closed" }],
        });
      await expect(
        member.getByText("Nothing was undone. Vote · Voting round is closed", {
          exact: true,
        }),
      ).toBeVisible();
      await expect(points).toHaveText("Points remaining: 0");
      await expect(member.getByLabel("Votes for Share a route")).toHaveText("1 vote");
      await member.screenshot({ path: info.outputPath(`workshop-${surface}-closed-skip.png`) });
    } finally {
      await Promise.all([member.close(), facilitator.close()]);
    }
  }
});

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

async function moveHistoryCard(page: Page, column: "In Review" | "Backlog"): Promise<void> {
  await card(page).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Move to", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Column" }).selectOption({ label: column });
  await inspector.getByRole("button", { name: "Last", exact: true }).click();
  await expect(page.getByRole("region", { name: column }).locator(card(page))).toBeVisible();
  await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
}

async function expectRestoredHeaderToFit(page: Page): Promise<void> {
  const header = page.locator("header.blanco-header");
  await expect(header.getByRole("status", { name: "Save state" })).toHaveText("Synced");
  await expect(page.getByRole("status", { name: "Version notice" })).toHaveText(
    "A version was restored",
  );
  await expect(page.getByRole("status", { name: "Undo history" })).toBeVisible();
  await expect(header.getByRole("button", { name: "Comments", exact: true })).toBeVisible();
  await expect(header.getByRole("button", { name: "Vera", exact: true })).toBeVisible();
  await expect(header.getByRole("button", { name: "Yuki", exact: true })).toBeVisible();
  const controls = await header.locator(":is(h1, button, output, summary):visible").all();
  const bounds = await Promise.all(
    controls.map(async (control) => {
      const name = (await control.getAttribute("aria-label")) ?? (await control.innerText());
      const box = await control.boundingBox();
      if (!box) throw new Error(`Missing bounds for ${name}`);
      return { name, ...box };
    }),
  );
  const overlaps: string[] = [];
  for (const [index, first] of bounds.entries()) {
    for (const second of bounds.slice(index + 1)) {
      if (
        first.x < second.x + second.width &&
        second.x < first.x + first.width &&
        first.y < second.y + second.height &&
        second.y < first.y + first.height
      )
        overlaps.push(`${first.name} overlaps ${second.name}`);
    }
  }
  expect(overlaps).toEqual([]);
}

test("R-25 C-04 T-03 T-06 TR-46 T4: shared Undo survives reload and tabs and skips superseded placement", async ({
  browser,
  service,
}, info) => {
  const room = await fixture(service);
  const ian = await browser.newPage();
  const yuki = await browser.newPage();
  const third = await browser.newPage();
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const undo = (page: Page) => page.getByRole("button", { name: /^Undo/ });
  const redo = (page: Page) => page.getByRole("button", { name: /^Redo/ });
  const canvas = (page: Page) => page.getByRole("button", { name: "Show canvas", exact: true });
  const diagram = (page: Page) => page.getByRole("button", { name: "Show diagram", exact: true });
  const more = (page: Page) => page.getByRole("button", { name: "More", exact: true });
  const acceptance = (page: Page) =>
    page
      .getByRole("complementary", { name: "Inspector" })
      .getByRole("textbox", { name: "Acceptance text" });
  const addedText = "卡片顯示步行時間";
  try {
    const wire = await join(ian, service, room, "ian");
    await join(yuki, service, room, "yuki");
    const { token } = await identity(service.server, "ian");
    const path = `/boards/${room}`;
    const { version } = await request<HttpBodies["createVersionResponse"]>(
      service.server,
      `${path}/versions`,
      {
        token,
        body: { name: "Before edits" },
        key: "task88-version",
      },
    );

    await moveHistoryCard(ian, "In Review");
    const move = wire.sent.find(
      (frame) =>
        frame.t === "submit" &&
        frame.txn.ops.some((op) => op.op === "domain.run" && op.command === "blanco.kanban.move"),
    );
    if (move?.t !== "submit") throw new Error("Missing first placement submit");
    await card(yuki).click();
    await acceptance(yuki).fill(addedText);
    await acceptance(yuki).press("Tab");
    await card(ian).click();
    await expect(acceptance(ian)).toHaveValue(addedText);

    await ian.reload();
    await canvas(ian).click();
    await expect(undo(ian)).toBeEnabled();
    await ian.screenshot({
      path: info.outputPath("desktop-history-enabled.png"),
      animations: "disabled",
    });
    await undo(ian).click();
    await expect
      .poll(() => wire.sent.filter((frame) => frame.t === "submit").at(-1))
      .toMatchObject({
        t: "submit",
        txn: { ops: [{ op: "history.undo", txnId: move.txn.id, expectedRevision: 2 }] },
      });
    await expect(redo(ian)).toBeEnabled();
    await diagram(ian).click();
    await expect(ian.getByRole("region", { name: "In Progress" }).locator(card(ian))).toBeVisible();
    await card(ian).click();
    await expect(acceptance(ian)).toHaveValue(addedText);

    await join(phone, service, room, "ian");
    await moveHistoryCard(ian, "In Review");
    await canvas(ian).click();
    await expect(redo(ian)).toBeDisabled();
    await more(phone).tap();
    await expect(undo(phone)).toBeEnabled();
    await phone.screenshot({
      path: info.outputPath("phone-history-enabled.png"),
      animations: "disabled",
    });
    await undo(phone).tap();
    await expect(redo(ian)).toBeEnabled();
    const selectionBar = ian.locator("[data-blanco-selection-bar]");
    await expect(selectionBar).toBeVisible();
    await expect
      .poll(
        async () => {
          const [bar, toggle] = await Promise.all([
            selectionBar.boundingBox(),
            diagram(ian).boundingBox(),
          ]);
          return (
            !!bar &&
            !!toggle &&
            (bar.x + bar.width <= toggle.x ||
              toggle.x + toggle.width <= bar.x ||
              bar.y + bar.height <= toggle.y ||
              toggle.y + toggle.height <= bar.y)
          );
        },
        { message: "The selection bar clears Show diagram after remote Undo" },
      )
      .toBe(true);
    await diagram(ian).click();
    await expect(ian.getByRole("region", { name: "In Progress" }).locator(card(ian))).toBeVisible();

    const share = await openShare(ian);
    await share.getByLabel("Role for Vera", { exact: true }).selectOption("editor");
    const roleSaved = ian.waitForResponse(
      (response) =>
        response.url().includes(`${path}/members/`) &&
        response.request().method() === "PATCH" &&
        response.ok(),
    );
    await share.getByRole("button", { name: "Save role for Vera" }).click();
    await roleSaved;
    await ian.keyboard.press("Escape");
    await join(third, service, room, "viewer");
    await moveHistoryCard(ian, "In Review");
    await expect(
      third.getByRole("region", { name: "In Review" }).locator(card(third)),
    ).toBeVisible();
    await moveHistoryCard(third, "Backlog");
    await expect(ian.getByRole("region", { name: "Backlog" }).locator(card(ian))).toBeVisible();
    await canvas(ian).click();
    await undo(ian).click();
    await expect(
      ian.getByText("Nothing was undone. Position · A newer transaction changed this field", {
        exact: true,
      }),
    ).toBeVisible();
    await diagram(ian).click();
    await expect(ian.getByRole("region", { name: "Backlog" }).locator(card(ian))).toBeVisible();

    const { expectedEpoch, expectedSeq } = await request<HttpBodies["previewRestoreResponse"]>(
      service.server,
      `${path}/versions/${version.versionId}/preview`,
      { token },
    );
    await request<HttpBodies["restoreVersionResponse"]>(
      service.server,
      `${path}/versions/${version.versionId}/restore`,
      { token, body: { expectedEpoch, expectedSeq }, key: "task88-restore" },
    );
    const restoredCopy = "Undo starts fresh after a version is restored.";
    await expect(ian.getByText(restoredCopy, { exact: true })).toBeVisible();
    await canvas(ian).click();
    await expect(undo(ian)).toBeDisabled();
    await expect(redo(ian)).toBeDisabled();
    await expectRestoredHeaderToFit(ian);
    await ian.screenshot({
      path: info.outputPath("desktop-history-unavailable.png"),
      animations: "disabled",
    });
    await expect(phone.getByText(restoredCopy, { exact: true })).toBeVisible();
    await more(phone).tap();
    await expect(undo(phone)).toBeDisabled();
    await expect(redo(phone)).toBeDisabled();
    await phone.screenshot({
      path: info.outputPath("phone-history-unavailable.png"),
      animations: "disabled",
    });
  } finally {
    await Promise.all([ian.close(), yuki.close(), third.close(), phone.close()]);
  }
});

for (const surface of ["desktop", "phone"] as const) {
  test(`TASK-90 C-06 T-07 hard rules 8 and 9: offline overflow and resume on ${surface}`, async ({
    browser,
  }, info) => {
    const service = await launchSharedServer({ pendingTransactionLimit: 2 });
    const phone = surface === "phone";
    const page = await browser.newPage(
      phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {},
    );
    const edit = async (before: string, after: string): Promise<void> => {
      if (!phone) {
        await editTitle(page, before, after);
        return;
      }
      await card(page, before).tap();
      const sheet = page.getByRole("dialog", { name: /^Kanban card:/u });
      await sheet.getByRole("button", { name: "Expand sheet" }).tap();
      const title = sheet.getByRole("textbox", { name: "Title", exact: true });
      await title.fill(after);
      await title.press("Tab");
      await sheet.getByRole("button", { name: "Done", exact: true }).tap();
    };
    const notice = page.getByText("Too many unsent changes. Save an editable file to keep them.", {
      exact: true,
    });
    const save = page.getByRole("button", { name: "Save editable file", exact: true });
    const state = page.getByLabel("Save state", { exact: true });
    try {
      const room = await fixture(service);
      const wire = await join(page, service, room, "ian");
      await expect(state).toHaveText("Synced");
      await page.context().setOffline(true);
      await wire.disconnect();
      await expect(state).toContainText("Offline");

      await edit("Walking time", "First offline edit");
      await expect(card(page, "First offline edit")).toBeVisible();
      await edit("First offline edit", "Second offline edit");
      await expect(card(page, "Second offline edit")).toBeVisible();
      await expect(state).toHaveText("Offline · Pending sync · 2 changes");
      await expect(notice).toBeVisible();
      await edit("Second offline edit", "Refused offline edit");
      await expect(card(page, "Second offline edit")).toBeVisible();
      await expect(card(page, "Refused offline edit")).toHaveCount(0);
      expect(wire.sent.filter(({ t }) => t === "submit")).toHaveLength(0);

      if (phone) {
        const box = await save.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
      await page.screenshot({ path: info.outputPath(`overflow-${surface}.png`) });
      const download = page.waitForEvent("download");
      if (phone) await save.tap();
      else await save.click();
      const file = await download;
      expect(file.suggestedFilename()).toBe("Shared planning.blanco");
      const path = await file.path();
      if (!path) throw new Error("Missing editable file download");
      const exported = readNativeFile(new Uint8Array(await readFile(path)));
      if (!exported.ok) throw new Error(exported.problem.message);
      expect(
        exported.value.scene.nodes.find((node) => node.props["taskId"] === "TR-46")?.texts["title"],
      ).toBe("Second offline edit");

      if (!phone) wire.holdAcks();
      await page.context().setOffline(false);
      if (!phone) {
        await page.reload();
        await expect(state).toHaveText("Pending sync · 2 changes", { timeout: 15_000 });
        await expect(notice).toBeVisible();
        await expect(card(page, "Second offline edit")).toBeVisible();
        wire.forwardAcks();
        await wire.disconnect();
      }
      await expect(state).toHaveText("Synced", { timeout: 15_000 });
      await expect(notice).toHaveCount(0);
      await edit("Second offline edit", "Editing resumed");
      await expect(card(page, "Editing resumed")).toBeVisible();
      await expect(state).toHaveText("Synced");
      const transactions = wire.sent.flatMap((frame) =>
        frame.t === "submit" ? [frame.txn.id] : [],
      );
      expect(new Set(transactions).size).toBe(3);
      expect(
        wire.received.flatMap((frame) =>
          frame.t === "commit" && frame.seq > 1 ? [frame.txnId] : [],
        ),
      ).toContain(transactions.at(-1));
    } finally {
      await page.close();
      await service.close();
    }
  });
}

test("R8-J: reload a shared sticky before its ACK and sync the original transaction", async ({
  page,
  service,
}) => {
  const { token } = await identity(service.server, "ian");
  const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
    token,
    key: "sticky-reload",
    body: { title: "Shared planning" },
  });
  const wire = await join(page, service, boardId, "ian");
  const state = page.getByLabel("Save state", { exact: true });
  await expect(state).toHaveText("Synced");
  wire.holdAcks();
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  const acks = () => wire.received.filter((frame) => frame.t === "ack");
  await expect.poll(acks).toHaveLength(1);
  await expect(state).toHaveText("Pending sync · 1 change");
  const original = wire.sent.find((frame) => frame.t === "submit");
  expect(original?.txn).toMatchObject({
    description: "Create object",
    ops: [{ op: "node.add", node: { type: "core.sticky" } }],
  });

  // The first ACK was dropped. Only a fresh receipt can clear the restored outbox.
  wire.forwardAcks();
  await page.reload();
  await expect(state).toHaveText("Synced");
  expect(wire.sent.filter((frame) => frame.t === "submit")).toEqual([original, original]);
  expect(acks()).toEqual([acks()[0], acks()[0]]);
  expect(acks()[0]).toMatchObject({ txnId: original?.txn.id, seq: 1, outcome: "applied" });
  expect(
    await request<HttpBodies["board"]>(service.server, `/boards/${boardId}`, { token }),
  ).toMatchObject({ head: 1 });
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
    await expect(state).toHaveText("Offline · Pending sync · 1 change");
    expect(wire.sent.filter((frame) => frame.t === "submit")).toHaveLength(0);
    wire.holdAcks();
    await ian.context().setOffline(false);
    await expect(card(yuki, "Edited offline")).toBeVisible();
    await expect.poll(() => wire.received.filter((frame) => frame.t === "ack")).toHaveLength(1);
    await expect(state).toHaveText("Pending sync · 1 change");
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
    await ian.getByRole("button", { name: "Board actions", exact: true }).click();
    await ian.getByRole("menuitem", { name: "Board links", exact: true }).click();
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

async function ownerOnlyBoard(service: Service): Promise<string> {
  const { token } = await identity(service.server, "ian");
  const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
    token,
    key: "task-71-board",
    body: { title: "Shared planning" },
  });
  return boardId;
}

async function openShare(page: Page) {
  await page.getByRole("button", { name: "Share", exact: true }).click({ timeout: 4_000 });
  const dialog = page.getByRole("dialog", { name: "Share" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function createInvite(page: Page, role: "editor" | "viewer" | "commenter"): Promise<string> {
  const dialog = page.getByRole("dialog", { name: "Share" });
  await dialog.getByLabel("Invite role").selectOption(role);
  await dialog.getByLabel("Link expiry").selectOption("3600000");
  await dialog.getByRole("button", { name: "Create invite link" }).click();
  const link = dialog.getByLabel("Invite link", { exact: true });
  await expect(link).toHaveValue(/#invite=/);
  return link.inputValue();
}

async function redeemInvite(page: Page, link: string, actor: string): Promise<void> {
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Join shared board" })).toBeVisible();
  await expect(page).toHaveURL((url) => url.hash === "" && !url.searchParams.has("join"));
  await page.getByLabel("Demo identity").selectOption(actor);
  await page.getByRole("button", { name: "Join board" }).click();
}

test("B-01 TASK-71: an invited editor edits and responds to live demotion and removal", async ({
  page,
  browser,
  service,
}) => {
  const room = await ownerOnlyBoard(service);
  await seedKanban(service.server, room);
  await join(page, service, room, "ian");
  await openShare(page);
  const link = await createInvite(page, "editor");
  const guest = await browser.newPage();
  try {
    const wire = await watchRoom(guest);
    await redeemInvite(guest, link, "yuki");
    await expect(guest.getByRole("heading", { name: "Shared planning" })).toBeVisible();
    await expect
      .poll(() => wire.received.find((frame) => frame.t === "welcome"))
      .toMatchObject({
        role: "editor",
      });
    expect(guest.url()).not.toContain("#invite=");
    await editTitle(guest, "Walking time", "Edited by an invited teammate");
    await expect(guest.getByLabel("Save state", { exact: true })).toHaveText("Synced");

    await page.keyboard.press("Escape");
    await expect(card(page, "Edited by an invited teammate")).toBeVisible();
    const dialog = await openShare(page);
    const role = dialog.getByLabel("Role for Yuki", { exact: true });
    await expect(role).toHaveValue("editor");
    await role.selectOption("viewer");
    await dialog.getByRole("button", { name: "Save role for Yuki" }).click();
    await expect(guest.getByText("View only", { exact: true })).toBeVisible();
    await expect(guest.getByText("Your access changed", { exact: true })).toBeVisible();
    await expect(guest.getByRole("textbox", { name: "Title", exact: true })).toHaveCount(0);
    await expect.poll(() => wire.received.filter((frame) => frame.t === "welcome")).toHaveLength(1);
    await dialog.getByRole("button", { name: "Remove Yuki" }).click();
    await expect(guest.getByRole("alert")).toContainText("Your access changed");
    await expect(guest.getByRole("heading", { name: "Shared planning" })).toHaveCount(0);
    await expect(role).toHaveCount(0);
    expect(wire.received).toContainEqual(
      expect.objectContaining({ t: "role.changed", role: null }),
    );
  } finally {
    await guest.close();
  }
});

test("B-01 TASK-71: the link grants viewer and commenter roles independently of demo identity", async ({
  page,
  browser,
  service,
}) => {
  const room = await ownerOnlyBoard(service);
  await seedKanban(service.server, room);
  await join(page, service, room, "ian");
  await openShare(page);
  for (const [role, actor, label] of [
    ["viewer", "yuki", "View only"],
    ["commenter", "viewer", "Comment only"],
  ] as const) {
    const link = await createInvite(page, role);
    const guest = await browser.newPage();
    try {
      await guest.goto(`${service.origin}/?shared=1`);
      await redeemInvite(guest, link, actor);
      await expect(guest.getByText(label, { exact: true })).toBeVisible();
      await card(guest).click();
      await expect(guest.getByRole("textbox", { name: "Title", exact: true })).toHaveCount(0);
      await expect(guest.getByRole("button", { name: "Sticky note", exact: true })).toHaveCount(0);
    } finally {
      await guest.close();
    }
  }
});

test("B-01 TASK-71: expired, revoked and used-up links explain how to get back in", async ({
  page,
  service,
}) => {
  const room = await ownerOnlyBoard(service);
  const { token } = await identity(service.server, "ian");
  const invites = `/boards/${room}/invites`;
  await join(page, service, room, "ian");
  const dialog = await openShare(page);
  const revokedLink = await createInvite(page, "editor");
  await dialog.getByRole("button", { name: "Revoke link for Editor" }).click();
  await expect(dialog.getByRole("button", { name: "Revoke link for Editor" })).toHaveCount(0);
  for (const state of ["expired", "revoked", "used"] as const) {
    let secret: string;
    if (state === "revoked") {
      secret = new URLSearchParams(new URL(revokedLink).hash.slice(1)).get("invite") ?? "";
    } else {
      const created = await request<HttpBodies["createInviteResponse"]>(service.server, invites, {
        token,
        key: state,
        body: { role: "editor", expiresAt: Date.now() + (state === "expired" ? 1500 : 60_000) },
      });
      secret = created.secret;
      if (state === "expired") {
        await expect.poll(() => Date.now()).toBeGreaterThan(created.invite.expiresAt);
      }
    }
    if (state === "used") {
      const guest = await identity(service.server, "viewer");
      await request<HttpBodies["redeemInviteResponse"]>(service.server, "/invites/redeem", {
        token: guest.token,
        key: "consume",
        body: { secret },
      });
    }
    await redeemInvite(page, `${service.origin}/?shared=1&join=1#invite=${secret}`, "yuki");
    await expect(page.getByRole("alert")).toContainText("This link no longer works.");
    await expect(page.getByRole("alert")).toContainText("Ask the board owner for a new link.");
    await expect(page.getByRole("link", { name: "Your boards" })).toBeVisible();
  }
});

test("B-01 Q-02 Q-04 TASK-71: Share fits a phone, copies its link and passes axe", async ({
  page,
  context,
  service,
}, testInfo) => {
  const room = await ownerOnlyBoard(service);
  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await join(page, service, room, "ian");
  const dialog = await openShare(page);
  const link = await createInvite(page, "editor");
  const copy = dialog.getByRole("button", { name: "Copy link", exact: true });
  await copy.click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  const controls = await dialog.locator("button, select, input").all();
  for (const control of controls) {
    const box = await control.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  const box = await dialog.boundingBox();
  expect(box?.width).toBeLessThanOrEqual(390);
  expect(box?.height).toBeLessThanOrEqual(844);
  const scan = await new AxeBuilder({ page }).include(".demo-share-dialog").analyze();
  expect(scan.violations).toEqual([]);
  const screenshot = testInfo.outputPath("share-at-390px.png");
  await dialog.screenshot({
    path: screenshot,
    maskColor: "#eeeef3",
    mask: [
      dialog.getByRole("textbox", { name: "Invite link" }),
      dialog.getByRole("img", { name: "Invite QR code" }),
    ],
  });
  await testInfo.attach("share-at-390px", { path: screenshot, contentType: "image/png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Share", exact: true })).toBeFocused();
});

test("B-01 TASK-71: the rendered QR code decodes to the invite link", async ({ page, service }) => {
  const room = await ownerOnlyBoard(service);
  for (const direct of [false, true]) {
    const url = new URL(roomUrl(service, room, "ian"));
    if (direct) url.searchParams.set("server", service.server);
    await page.goto(url.href);
    await expect(page.getByRole("heading", { name: "Shared planning" })).toBeVisible();
    const dialog = await openShare(page);
    const link = await createInvite(page, "editor");
    const screenshot = await dialog.getByRole("img", { name: "Invite QR code" }).screenshot();
    const { data, width, height } = PNG.sync.read(screenshot);
    const decoded = jsQR(new Uint8ClampedArray(data), width, height);
    expect(decoded?.data).toBe(link);
  }
});

function presenceFrom(frames: readonly ServerFrame[], actor: string): PresenceFrame[] {
  return frames.filter(
    (frame): frame is PresenceFrame => frame.t === "presence.set" && frame.actor.id === actor,
  );
}

test("C-07 S4: each browser sees the other's selection, cursor and avatar", async ({
  browser,
  service,
}, testInfo) => {
  const room = await membersFixture(service);
  const ian = await browser.newPage();
  const yuki = await browser.newPage();
  try {
    const ianWire = await join(ian, service, room, "ian");
    const yukiWire = await join(yuki, service, room, "yuki");
    await ian.getByRole("button", { name: "Sticky note", exact: true }).click();
    await ian.keyboard.press("Enter");
    await expect
      .poll(() =>
        ianWire.sent.find(
          (frame) => frame.t === "submit" && frame.txn.ops.some((op) => op.op === "node.add"),
        ),
      )
      .toBeTruthy();
    const added = ianWire.sent.find(
      (frame) => frame.t === "submit" && frame.txn.ops.some((op) => op.op === "node.add"),
    );
    const nodeId =
      added?.t === "submit" ? added.txn.ops.find((op) => op.op === "node.add") : undefined;
    if (nodeId?.op !== "node.add") throw new Error("Missing inserted sticky");
    await expect
      .poll(
        () =>
          presenceFrom(yukiWire.received, "ian").find((frame) =>
            frame.value?.selection.includes(nodeId.node.id),
          ) !== undefined,
      )
      .toBe(true);
    await expect(ian.locator('[data-blanco-avatar="yuki"]')).toBeVisible();
    await expect(yuki.locator('[data-blanco-avatar="ian"]')).toBeVisible();

    const stage = yuki.locator("[data-blanco-stage]");
    await expect(stage).toHaveCount(1);
    const box = await stage.boundingBox();
    if (!box) throw new Error("The whiteboard has no bounds");
    await yuki.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
    await expect
      .poll(
        () =>
          presenceFrom(ianWire.received, "yuki").find((frame) => frame.value?.cursor !== undefined)
            ?.value?.cursor,
      )
      .toBeTruthy();
    await testInfo.attach("presence-frames", {
      body: JSON.stringify(
        {
          ian: presenceFrom(ianWire.received, "ian"),
          yuki: presenceFrom(yukiWire.received, "yuki"),
        },
        null,
        2,
      ),
      contentType: "application/json",
    });
  } finally {
    await Promise.all([ian.close(), yuki.close()]);
  }
});

test("C-07 S4: two browsers edit one sticky title and converge", async ({
  browser,
  service,
}, testInfo) => {
  const room = await fixture(service);
  const ian = await browser.newPage();
  const yuki = await browser.newPage();
  try {
    const ianWire = await join(ian, service, room, "ian");
    const yukiWire = await join(yuki, service, room, "yuki");
    await editTitle(ian, "Walking time", "Walking time by Ian");
    await expect(card(yuki, "Walking time by Ian")).toBeVisible();
    await editTitle(yuki, "Walking time by Ian", "Walking time by Ian and Yuki");
    await expect(card(ian, "Walking time by Ian and Yuki")).toBeVisible();
    await expect(ian.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    await expect(yuki.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    const operations = [...ianWire.sent, ...yukiWire.sent].flatMap((frame) =>
      frame.t === "submit" ? frame.txn.ops.map((op) => op.op) : [],
    );
    expect(operations).toContain("text.edit");
    expect(operations).not.toContain("text.replaceIf");
    await testInfo.attach("text-client-frames", {
      body: JSON.stringify(
        {
          capabilities: ianWire.received.find((frame) => frame.t === "welcome")?.capabilities,
          operations,
          ian: ianWire.sent,
          yuki: yukiWire.sent,
        },
        null,
        2,
      ),
      contentType: "application/json",
    });
  } finally {
    await Promise.all([ian.close(), yuki.close()]);
  }
});

test("TASK73-V01: the first browser edit of a nonempty live-added card is acked", async ({
  browser,
  service,
}) => {
  const room = await fixture(service);
  const ian = await browser.newPage();
  const yuki = await browser.newPage();
  try {
    const wire = await join(ian, service, room, "ian");
    await join(yuki, service, room, "yuki");
    const { token } = await identity(service.server, "ian");
    const reset = wire.received.find((frame) => frame.t === "reset");
    if (reset?.t !== "reset") throw new Error("Missing checkpoint");
    const checkpoint = await request<Checkpoint>(
      service.server,
      reset.stateUrl.replace(/^\/api\/v1/u, ""),
      { token },
    );
    const existing = checkpoint.scene.nodes.find(({ id }) => id === "TR-46");
    if (!existing) throw new Error("Missing fixture card");
    const title = "New board card";
    const added = await rawSubmit(service.server, token, room, "task73-live-card", [
      {
        op: "node.add",
        node: {
          ...existing,
          id: "TR-AUDIT",
          order: "zz",
          props: { ...existing.props, taskId: "TR-AUDIT" },
          texts: { ...existing.texts, title },
        },
      },
    ]);
    expect(added.filter((frame) => frame.t === "ack" || frame.t === "reject")).toMatchObject([
      { t: "ack" },
    ]);

    await ian.getByRole("button", { name: "TR-AUDIT New board card", exact: true }).click();
    const input = ian
      .getByRole("complementary", { name: "Inspector" })
      .getByLabel("Title", { exact: true });
    await input.press("End");
    await input.pressSequentially(" plus");
    await input.press("Tab");
    await expect.poll(() => wire.sent.some((frame) => frame.t === "submit")).toBe(true);
    const edit = wire.sent.find((frame) => frame.t === "submit");
    if (edit?.t !== "submit") throw new Error("Missing submitted title edit");
    expect(edit.txn.ops).toMatchObject([
      { op: "text.edit", at: { nodeId: "TR-AUDIT", field: "title" }, engine: "yjs-v1" },
    ]);
    await expect
      .poll(() =>
        wire.received.find(
          (frame) => (frame.t === "ack" || frame.t === "reject") && frame.txnId === edit.txn.id,
        ),
      )
      .toMatchObject({ t: "ack" });
    for (const page of [ian, yuki]) {
      await expect(
        page.getByRole("button", { name: "TR-AUDIT New board card plus", exact: true }),
      ).toBeVisible();
      await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    }
  } finally {
    await Promise.all([ian.close(), yuki.close()]);
  }
});

test("C-07 S4: an offline insert and a concurrent online insert merge after reconnect", async ({
  browser,
  service,
}, testInfo) => {
  const room = await fixture(service);
  const ian = await browser.newPage();
  const yuki = await browser.newPage();
  try {
    const ianWire = await join(ian, service, room, "ian");
    const yukiWire = await join(yuki, service, room, "yuki");
    await expect(card(ian)).toBeVisible();
    await yuki.context().setOffline(true);
    await yukiWire.disconnect();
    await expect(yuki.getByLabel("Save state", { exact: true })).toContainText("Offline");

    const appendTitle = async (page: Page, suffix: string): Promise<void> => {
      await card(page).click();
      const input = page
        .getByRole("complementary", { name: "Inspector" })
        .getByLabel("Title", { exact: true });
      await input.press("End");
      await input.pressSequentially(suffix);
      await input.press("Tab");
    };
    await Promise.all([appendTitle(ian, " online"), appendTitle(yuki, " offline")]);
    await expect(card(ian, "Walking time online")).toBeVisible();
    await expect(card(yuki, "Walking time offline")).toBeVisible();
    await expect(yuki.getByLabel("Save state", { exact: true })).toHaveText(
      "Offline · Pending sync · 1 change",
    );

    await yuki.context().setOffline(false);
    await expect(yuki.getByLabel("Save state", { exact: true })).toHaveText("Synced", {
      timeout: 15_000,
    });
    await expect(ian.getByLabel("Save state", { exact: true })).toHaveText("Synced", {
      timeout: 15_000,
    });
    const titles = async (): Promise<string[]> =>
      Promise.all(
        [ian, yuki].map((page) => page.getByRole("button", { name: /^TR-46 / }).innerText()),
      );
    await expect
      .poll(async () => {
        const [left, right] = await titles();
        return left === right ? left?.replace(/\s+/gu, " ") : `${left ?? ""} / ${right ?? ""}`;
      })
      .toMatch(/^TR-46 Walking time (online offline|offline online)$/u);
    const operations = [...ianWire.sent, ...yukiWire.sent].flatMap((frame) =>
      frame.t === "submit" ? frame.txn.ops : [],
    );
    const edits = operations.filter((op) => op.op === "text.edit");
    expect(operations.map((op) => op.op)).toEqual(["text.edit", "text.edit"]);
    expect(new Set(edits.map((op) => op.base)).size).toBe(1);
    await testInfo.attach("concurrent-text-frames", {
      body: JSON.stringify(
        {
          title: (await titles())[0],
          operations,
          ian: ianWire.sent,
          yuki: yukiWire.sent,
        },
        null,
        2,
      ),
      contentType: "application/json",
    });
  } finally {
    await Promise.all([ian.close(), yuki.close()]);
  }
});

test("TASK76-C01: Ian inserts an image and Yuki draws it live", async ({ browser, service }) => {
  const room = await membersFixture(service);
  const ian = await browser.newPage();
  const yuki = await browser.newPage();
  try {
    const sender = await join(ian, service, room, "ian");
    const peer = await join(yuki, service, room, "yuki");
    for (const page of [ian, yuki]) {
      await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    }
    await ian
      .getByRole("toolbar", { name: "Board tools" })
      .getByRole("button", { name: "More", exact: true })
      .click();
    await expect(ian.getByRole("menuitem", { name: "Insert image", exact: true })).toBeVisible();
    await ian.keyboard.press("Escape");
    await selectSharedImage(ian);
    for (const page of [ian, yuki]) {
      await expectSharedImage(page);
      await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    }
    for (const wire of [sender, peer]) {
      expect(wire.sent.filter((frame) => frame.t === "hello")).toHaveLength(1);
      expect(wire.received.filter((frame) => frame.t === "reset")).toHaveLength(1);
    }
    const submitted = sender.sent.filter((frame) => frame.t === "submit");
    expect(submitted).toHaveLength(1);
    const ops = submitted[0]?.txn.ops;
    expect(ops?.map((op) => op.op)).toEqual(["asset.attach", "node.add", "node.assets"]);
    const attachment = ops?.find((op) => op.op === "asset.attach");
    expect(peer.received.find((frame) => frame.t === "commit" && frame.seq === 1)).toMatchObject({
      txnId: submitted[0]?.txn.id,
      assets: [
        {
          id: attachment?.assetId,
          sha256: sha256Hex(sharedPng),
          name: "pixel.png",
          mediaType: "image/png",
          size: sharedPng.length,
          width: 8,
          height: 4,
        },
      ],
    });
  } finally {
    await Promise.all([ian.close(), yuki.close()]);
  }
});

test("TASK76-C01: a reconnecting peer receives asset metadata in catch-up", async ({
  browser,
  service,
}) => {
  test.setTimeout(60_000);
  const room = await membersFixture(service);
  const ian = await browser.newPage();
  const peer = await browser.newPage();
  try {
    const sender = await join(ian, service, room, "ian");
    const replay = await join(peer, service, room, "commenter");
    await expect(peer.getByText("Comment only", { exact: true })).toBeVisible();
    await peer.context().setOffline(true);
    await replay.disconnect();

    await selectSharedImage(ian);
    await expectSharedImage(ian);
    await expect(ian.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    const live = sender.received.find((frame) => frame.t === "commit" && frame.seq === 1);
    if (live?.t !== "commit") throw new Error("Missing live attachment commit");
    expect(live.assets).toHaveLength(1);

    await service.stop();
    await service.start();
    await peer.context().setOffline(false);
    await expect
      .poll(() => replay.received.some((frame) => frame.t === "commit" && frame.seq === 1), {
        timeout: 35_000,
      })
      .toBe(true);
    expect(replay.received.find((frame) => frame.t === "commit" && frame.seq === 1)).toMatchObject({
      txnId: live.txnId,
      assets: live.assets,
    });
    expect(replay.sent.filter((frame) => frame.t === "hello").at(-1)).toMatchObject({
      epoch: 1,
      since: 0,
    });
    expect(replay.received.filter((frame) => frame.t === "reset")).toHaveLength(1);
    await expectSharedImage(peer);
  } finally {
    await Promise.all([ian.close(), peer.close()]);
  }
});

const sharedPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFUlEQVR42mMUP6rJgA0wMeAApEsAAGXMAQ0bvhEpAAAAAElFTkSuQmCC",
  "base64",
);

async function selectSharedImage(page: Page): Promise<void> {
  await page.locator('input[type="file"][aria-label="Insert image file"]').setInputFiles({
    name: "pixel.png",
    mimeType: "image/png",
    buffer: sharedPng,
  });
}

async function expectSharedImage(page: Page): Promise<void> {
  const canvas = page.locator("#board canvas").first();
  await expect
    .poll(async () => {
      return canvas.evaluate((element: HTMLCanvasElement) => {
        // The image can be anywhere in the fitted view. Identify the fixture's
        // opaque green pixels on the scene layer, including lossy WebP previews.
        const data = element
          .getContext("2d")!
          .getImageData(0, 0, element.width, element.height).data;
        let matches = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (
            data[i + 3] === 255 &&
            Math.abs(data[i]! - 23) < 10 &&
            Math.abs(data[i + 1]! - 197) < 10 &&
            Math.abs(data[i + 2]! - 41) < 10 &&
            ++matches >= 4
          )
            return true;
        }
        return false;
      });
    })
    .toBe(true);
}

async function assetStoreServer(origin: string, marker: string, assetDir: string) {
  const database = joinPath(assetDir, "..", "db");
  await copyEmptyDatabase(database);
  const child = startFixtureProcess(
    "backend",
    [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      `import { existsSync } from "node:fs";
      import { createFileAssetStore } from "./src/assets.ts";
      import { startServer } from "./src/server.ts";
      import { PgliteStorage } from "./src/storage.ts";
      class RestrictedNativeStorage extends PgliteStorage {
        createBoard(input) {
          return super.createBoard({ ...input, exportPolicy: { ...input.exportPolicy, native: "owner" } });
        }
      }
      const [origin, marker, assetDir, database] = process.argv.slice(1);
      const store = createFileAssetStore(assetDir);
      const service = await startServer({
        config: {
          port: 0, allowedOrigins: [origin], databaseUrl: database,
          demoIdentityEnabled: true, inviteSecretKey: "asset-store-browser-fixture",
        },
        storage: new RestrictedNativeStorage(database),
        assetStore: {
          ...store,
          async put(key, bytes) {
            if (existsSync(marker)) throw new Error("Fixture object store is offline");
            await store.put(key, bytes);
          },
        },
      });
      process.stdout.write(service.url + "\\n");
      process.once("SIGTERM", () => {
        void service.close().then(() => process.exit(0), () => process.exit(1));
      });`,
      origin,
      marker,
      assetDir,
      database,
    ],
    fileURLToPath(new URL("../../server/", import.meta.url)),
    {},
    /http:\/\/127\.0\.0\.1:\d+(?=\n)/,
  );
  return { server: await child.started, stop: child.stop };
}

test("R-09 TASK76-C02 hard rule 10: upload retry, preview readability and original native policy", async ({
  browser,
  page,
  service,
}, testInfo) => {
  const dir = await createFixtureDirectory();
  const marker = joinPath(dir, "unavailable");
  const guest = await browser.newPage();
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  let backend: Awaited<ReturnType<typeof assetStoreServer>> | undefined;
  try {
    await writeFile(marker, "");
    backend = await assetStoreServer(service.origin, marker, joinPath(dir, "assets"));
    const { server } = backend;
    const { token } = await identity(server, "ian");
    const { boardId } = await request<HttpBodies["board"]>(server, "/boards", {
      token,
      key: "create-upload-outage-fixture",
      body: { title: "Shared planning" },
    });
    const { exportPolicy } = await request<HttpBodies["board"]>(server, `/boards/${boardId}`, {
      token,
    });
    expect(exportPolicy).toMatchObject({ native: "owner", image: "viewer" });
    await seedKanban(server, boardId);
    const viewer = await identity(server, "viewer");
    const invite = await request<HttpBodies["createInviteResponse"]>(
      server,
      `/boards/${boardId}/invites`,
      {
        token,
        key: "asset-preview-viewer",
        body: { role: "viewer", expiresAt: Date.now() + 60_000 },
      },
    );
    await request<HttpBodies["redeemInviteResponse"]>(server, "/invites/redeem", {
      token: viewer.token,
      key: "redeem-asset-preview-viewer",
      body: { secret: invite.secret },
    });
    const url = new URL(roomUrl(service, boardId, "ian"));
    url.searchParams.set("server", server);
    const wire = await watchRoom(page);
    await page.goto(url.href);
    await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    await page
      .getByRole("toolbar", { name: "Board tools" })
      .getByRole("button", { name: "More", exact: true })
      .click();
    await expect(page.getByRole("menuitem", { name: "Insert image", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    const isUpload = (response: Response): boolean =>
      response.request().method() === "PUT" && response.url().endsWith("/content");
    const [failed] = await Promise.all([page.waitForResponse(isUpload), selectSharedImage(page)]);
    expect(failed.status()).toBe(503);
    const failedProblem: unknown = await failed.json();
    expect(failedProblem).toMatchObject({ code: "UNAVAILABLE", retryable: true });
    await expect(page.getByRole("alert")).toContainText("The object store is unavailable");
    await expect(page.getByLabel("Save state", { exact: true })).not.toHaveText("Synced");
    expect(wire.sent.filter((frame) => frame.t === "submit")).toEqual([]);

    await editTitle(page, "Walking time", "Walking time during outage");
    await expect.poll(() => wire.received.some((frame) => frame.t === "ack")).toBe(true);
    await expect(card(page, "Walking time during outage")).toBeVisible();
    await expect(page.getByLabel("Save state", { exact: true })).not.toHaveText("Synced");

    await rm(marker);
    const [retried] = await Promise.all([
      page.waitForResponse(isUpload),
      page.getByRole("button", { name: "Retry upload" }).click(),
    ]);
    expect(retried.url()).toBe(failed.url());
    expect(retried.status()).toBe(204);
    const assetUrl = retried.url().slice(0, -"/content".length);
    const headers = { Authorization: `Bearer ${token}` };
    const read = await fetch(`${assetUrl}?variant=original`, { headers });
    expect((await fetch(`${assetUrl}?variant=preview`, { headers })).status).toBe(200);
    expect((await fetch(`${assetUrl}?variant=original`, { headers })).status).toBe(200);
    const viewerHeaders = { Authorization: `Bearer ${viewer.token}` };
    for (const path of [assetUrl, `${assetUrl}?variant=preview`]) {
      expect((await fetch(path, { headers: viewerHeaders })).status).toBe(200);
    }
    const denied = await fetch(`${assetUrl}?variant=original`, { headers: viewerHeaders });
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({
      code: "PERMISSION_DENIED",
      message: "Export policy denies this image",
    });
    expect((await fetch(`${assetUrl}?variant=unknown`, { headers })).status).toBe(400);
    const other = await request<HttpBodies["board"]>(server, "/boards", {
      token,
      key: "other-upload-outage-board",
      body: { title: "Another room" },
    });
    const crossRoom = new URL(assetUrl);
    crossRoom.pathname = crossRoom.pathname.replace(boardId, other.boardId);
    expect((await fetch(crossRoom, { headers })).status).toBe(404);
    expect(read.status).toBe(200);
    expect(read.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await read.arrayBuffer())).toEqual(sharedPng);
    await expect(page.getByRole("button", { name: "Retry upload" })).toHaveCount(0);
    await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    await expect
      .poll(() => wire.received.find((frame) => frame.t === "commit" && frame.seq === 3))
      .toMatchObject({ assets: [{ name: "pixel.png" }] });
    await page.getByRole("button", { name: "Show canvas", exact: true }).click();
    await expectSharedImage(page);
    const viewerUrl = new URL(url);
    viewerUrl.searchParams.set("identity", "viewer");
    for (const [surface, viewerPage] of [
      ["desktop", guest],
      ["phone", phone],
    ] as const) {
      await viewerPage.goto(viewerUrl.href);
      const canvas = viewerPage.getByRole("button", { name: "Show canvas", exact: true });
      if (surface === "phone") {
        await viewerPage.getByRole("button", { name: "More", exact: true }).tap();
        await canvas.tap();
        const menu = viewerPage.getByRole("dialog", { name: "More tools", exact: true });
        if (await menu.isVisible()) await menu.getByRole("button", { name: "Back" }).tap();
        await expect(menu).toHaveCount(0);
      } else await canvas.click();
      await expectSharedImage(viewerPage);
      await expect(
        viewerPage.getByRole("status").filter({ hasText: "Image unavailable" }),
      ).toHaveCount(0);
      await viewerPage.screenshot({ path: testInfo.outputPath(`preview-image-${surface}.png`) });
    }
    await testInfo.attach("asset-store-retry", {
      body: JSON.stringify({ failed: failedProblem, retried: retried.status(), read: read.status }),
      contentType: "application/json",
    });
  } finally {
    await Promise.all([page.close(), guest.close(), phone.close()]);
    await backend?.stop();
    await removeFixtureDirectory(dir);
  }
});

test.describe("R-29 phone header", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("Share is an accessible 44 px icon action on a synced board", async ({
    page,
    service,
  }, info) => {
    const { token } = await identity(service.server, "ian");
    const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
      token,
      key: "phone-header-board",
      body: { title: "Shared notes" },
    });
    await page.goto(`${service.origin}/?shared=1&room=${encodeURIComponent(boardId)}&identity=ian`);
    const header = page.locator("header.blanco-header");
    const share = header.getByRole("button", { name: "Share", exact: true });
    await share.waitFor();
    await page.screenshot({ path: info.outputPath("phone-share-action.png") });
    await expect(header.getByRole("status", { name: "Save state" })).toHaveText("Synced");
    await expect(share.locator("svg")).toBeVisible();
    const box = await share.boundingBox();
    expect(box?.width).toBe(size["target.min"]);
    expect(box?.height).toBe(size["target.min"]);
    await share.tap();
    await expect(page.getByRole("dialog", { name: "Share", exact: true })).toBeVisible();
  });
});

test("R-29: remote avatars and the canvas cursor name clear the floating phone header", async ({
  browser,
  service,
}, info) => {
  const room = await membersFixture(service, "phone-presence-header");
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    const peer = await join(desktop, service, room, "yuki");
    const receiver = await join(phone, service, room, "ian");
    const stage = phone.getByRole("region", { name: "Whiteboard" });
    await stage.hover({ position: { x: 120, y: 280 } });
    // The desktop header begins below this point. The same canvas point falls behind the phone pill.
    const senderStage = desktop.getByRole("region", { name: "Whiteboard" });
    await senderStage.hover({ position: { x: 160, y: 3 } });
    const avatar = phone.locator('.blanco-phone-presence [data-blanco-avatar="yuki"]');
    await expect(avatar).toBeVisible();
    const header = await phone.locator("header.blanco-header").boundingBox();
    const button = await avatar.boundingBox();
    const screen = await stage.boundingBox();
    if (!header || !button || !screen) throw Error("Missing phone layout");

    const cursor = () => presenceFrom(receiver.received, "yuki").at(-1)?.value?.cursor;
    const camera = () => presenceFrom(peer.received, "ian").at(-1)?.value?.view;
    await expect.poll(cursor).toBeTruthy();
    await expect.poll(camera).toBeTruthy();
    const point = cursor()!;
    const view = camera()!;
    const x = screen.width / 2 + (point.x - view.center.x) * view.zoom;
    const y = screen.height / 2 + (point.y - view.center.y) * view.zoom;
    const headerBottom = header.y + header.height;
    expect(y + screen.y).toBeLessThan(headerBottom);
    expect(x + screen.x).toBeGreaterThan(header.x);
    expect(x + screen.x + 40).toBeLessThan(header.x + header.width);

    const rgb = await avatar.evaluate((el) =>
      getComputedStyle(el).backgroundColor.match(/\d+/g)!.slice(0, 3).map(Number),
    );
    const overlay = stage.locator(".konvajs-content canvas").last();
    // The arrow ends at cursor x+18; pixels past +22 can only belong to Yuki's name chip on this empty board.
    const chipTop = () =>
      overlay.evaluate(
        (canvas: HTMLCanvasElement, { x, rgb }) => {
          const rect = canvas.getBoundingClientRect();
          const sx = canvas.width / rect.width,
            sy = canvas.height / rect.height;
          const left = Math.ceil((x + 22) * sx);
          const width = Math.max(1, Math.floor(7 * sx));
          const context = canvas.getContext("2d");
          if (!context) throw Error("Missing presence canvas context");
          const pixels = context.getImageData(left, 0, width, canvas.height).data;
          for (let i = 0; i < pixels.length; i += 4) {
            if (
              pixels[i + 3]! >= 220 &&
              rgb.every((channel, j) => Math.abs(pixels[i + j]! - channel) <= 4)
            )
              return rect.y + Math.floor(i / 4 / width) / sy;
          }
          return -1;
        },
        { x, rgb },
      );
    await expect.poll(chipTop).toBeGreaterThanOrEqual(0);
    await phone.screenshot({ path: info.outputPath("phone-peer-cursor.png") });
    expect.soft(button.y).toBeGreaterThanOrEqual(headerBottom);
    await expect.poll(chipTop).toBeGreaterThanOrEqual(headerBottom);
  } finally {
    await Promise.all([phone.close(), desktop.close()]);
  }
});

test("X-14: a viewer's object menu offers only Copy and Export selection", async ({
  page,
  service,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await join(page, service, await fixture(service), "viewer");
  const canvas = page.getByRole("button", { name: "Show canvas", exact: true });
  if (await canvas.isVisible()) await canvas.click();
  const stage = page.getByRole("region", { name: "Whiteboard" });
  await stage.focus();
  await stage.press("Control+k");
  const palette = page.getByRole("combobox", { name: "Command palette" });
  await palette.fill("Sticky note");
  await expect(page.getByRole("option")).toHaveCount(1);
  await palette.press("Escape");
  await stage.press("Control+a");
  await stage.press("Shift+F10");
  const menu = page.getByRole("menu", { name: "Canvas actions" });
  await page.screenshot({ path: info.outputPath("context-viewer.png") });
  await expect(menu.getByRole("menuitem")).toHaveCount(2);
  await expect(menu.getByRole("menuitem", { name: /^Copy/ })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Export selection…" }).click();
  await expect(page.getByRole("button", { name: "Selection", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
test("X-04: a shared highlighter and its erasure reach the other board", async ({
  page,
  browser,
  service,
}) => {
  const room = await fixture(service);
  const peer = await browser.newPage();
  try {
    await join(page, service, room, "yuki");
    const wire = await join(peer, service, room, "ian");
    const canvas = page.getByRole("button", { name: "Show canvas", exact: true });
    if (await canvas.isVisible()) await canvas.click();
    const stage = page.getByRole("region", { name: "Whiteboard" });
    await stage.press("Shift+d");
    await page.mouse.move(370, 370);
    await page.mouse.down();
    await page.mouse.move(520, 370, { steps: 10 });
    await page.mouse.up();
    const ops = () => wire.received.flatMap((f) => (f.t === "commit" ? f.ops : []));
    const marker = () =>
      ops().find((o) => o.op === "node.add" && o.node.props["highlighter"] === true);
    await expect.poll(marker).toBeDefined();
    const added = marker();
    if (added?.op !== "node.add") throw Error("Missing highlighter");
    await stage.press("e");
    await page.mouse.click(440, 370);
    await expect
      .poll(ops)
      .toContainEqual(expect.objectContaining({ op: "node.remove", id: added.node.id }));
  } finally {
    await peer.close();
  }
});

test("X-09: a peer receives an object link and the server rejects an unsafe URL", async ({
  browser,
  service,
}) => {
  const room = await membersFixture(service, "object-link");
  const writer = await browser.newPage(),
    peer = await browser.newPage();
  try {
    await join(writer, service, room, "ian");
    const wire = await join(peer, service, room, "yuki");
    await writer.getByRole("button", { name: "Sticky note", exact: true }).click();
    await writer.mouse.click(390, 320);
    await writer.keyboard.press("Escape");
    await writer.mouse.click(390, 320);
    await writer.locator("[data-blanco-stage]").press("Control+Alt+k");
    const field = writer.getByRole("textbox", { name: "URL", exact: true });
    const href = new URL("/reference", service.origin).href;
    await field.fill(href);
    await field.press("Enter");
    const commit = () =>
      wire.received.find(
        (f) =>
          f.t === "commit" && f.ops.some((op) => op.op === "field.set" && op.path[0] === "link"),
      );
    await expect.poll(commit).toBeTruthy();
    await expect(peer.locator("[data-blanco-link-icon]").first()).toBeVisible();
    const frame = commit();
    const op = frame?.t === "commit" && frame.ops.find((op) => op.op === "field.set");
    if (!op) throw new Error("Expected a committed link edit");
    expect(op.value).toEqual({ kind: "url", href });
    const { token } = await identity(service.server, "ian");
    const frames = await rawSubmit(service.server, token, room, "unsafe-link", [
      { ...op, value: { kind: "url", href: "javascript:alert(1)" } },
    ]);
    expect(frames).toContainEqual(
      expect.objectContaining({
        t: "error",
        problem: expect.objectContaining({ code: "VALIDATION" }),
      }),
    );
    // The nested props path passes frame validation and reaches the server rules.
    const nested = await rawSubmit(service.server, token, room, "unsafe-link-href", [
      { ...op, path: ["link", "href"], value: "javascript:alert(1)" },
    ]);
    expect(nested).toContainEqual(
      expect.objectContaining({
        t: "reject",
        problem: expect.objectContaining({ code: "VALIDATION" }),
      }),
    );
  } finally {
    await Promise.all([writer.close(), peer.close()]);
  }
});

test("B09: dragging a sticky on a viewer phone never starts an object move", async ({
  browser,
  service,
}) => {
  const room = await membersFixture(service, "viewer-phone-drag");
  const { token } = await identity(service.server, "ian");
  const pose = { x: 90, y: 230, w: 140, h: 120, r: 0 };
  const frames = await rawSubmit(service.server, token, room, "viewer-phone-sticky", [
    {
      op: "node.add",
      node: {
        type: "core.sticky",
        id: "viewer-note",
        v: 1,
        order: "a",
        parentId: null,
        props: { color: "yellow" },
        texts: { body: "Viewer note" },
        assetIds: [],
        pose,
      },
    },
  ]);
  expect(frames).toContainEqual(expect.objectContaining({ t: "ack" }));
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const wire = await join(page, service, room, "viewer");
    const stage = page.locator("[data-blanco-stage]");
    const labelPosition = () =>
      stage.evaluate((el) => {
        const { Konva } = window as Window & {
          Konva?: {
            stages: {
              find(selector: string): {
                text(): string;
                getClientRect(): { x: number; y: number; width: number; height: number };
              }[];
            }[];
          };
        };
        const label = Konva?.stages
          .flatMap((s) => s.find("Text"))
          .find((t) => t.text() === "Viewer note");
        if (!label) return null;
        const rect = label.getClientRect(),
          bounds = el.getBoundingClientRect();
        return { x: bounds.x + rect.x + rect.width / 2, y: bounds.y + rect.y + rect.height / 2 };
      });
    await expect.poll(labelPosition).not.toBeNull();
    const start = (await labelPosition())!;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ ...start, x: start.x + 60 }],
    });
    await page.evaluate(
      () =>
        new Promise<void>((r) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              r();
            }),
          ),
        ),
    );
    expect(await labelPosition()).toEqual(start);
    const actions = page.getByRole("toolbar", { name: "Object actions" });
    await expect(actions).toHaveCount(0);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect(await labelPosition()).toEqual(start);
    expect(wire.sent.filter((f) => f.t === "submit")).toHaveLength(0);
    await page.touchscreen.tap(start.x, start.y);
    await expect(actions).toBeVisible();
  } finally {
    await page.close();
  }
});

test("B08: a viewer can select a connector without getting line style commands", async ({
  page,
  service,
}) => {
  const room = await membersFixture(service);
  const { token } = await identity(service.server, "ian");
  const frames = await rawSubmit(service.server, token, room, "seed-viewer-connector", [
    {
      op: "edge.put",
      id: "viewer-edge",
      type: "core.connector",
      v: 1,
      a: { kind: "point", x: 0, y: 0 },
      b: { kind: "point", x: 100, y: 0 },
      order: "h",
      props: {},
      texts: {},
    },
  ]);
  expect(frames).toContainEqual(expect.objectContaining({ t: "ack", outcome: "applied" }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await join(page, service, room, "viewer");
  const toggle = page.getByRole("button", { name: "Show canvas", exact: true });
  if (await toggle.isVisible()) await toggle.click();
  const stage = page.getByRole("region", { name: "Whiteboard" });
  await stage.press("Control+a");
  const bar = page.getByRole("toolbar", { name: "Selection style" });
  await expect(bar.getByRole("button", { name: "Delete", exact: true })).toBeDisabled();
  await expect.soft(bar.getByRole("button", { name: /^Colour:/ })).toHaveCount(0);
  await expect.soft(bar.getByRole("button", { name: /^Width:/ })).toHaveCount(0);
  await stage.press("Control+k");
  const palette = page.getByRole("combobox", { name: "Command palette" });
  await palette.fill("Toggle start arrow");
  await expect
    .soft(page.locator('[role="option"][data-command-id="connector.startArrow"]'))
    .toHaveCount(0);
  await palette.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await stage.press("Control+a");
  const phoneBar = page.getByRole("toolbar", { name: "Object actions" });
  await expect(phoneBar).toBeVisible();
  await expect(phoneBar.getByRole("button", { name: "Line style", exact: true })).toHaveCount(0);
});

base(
  "a backend that never becomes ready reports its deadline and output and is stopped",
  async () => {
    const child = startFixtureProcess(
      "backend",
      ["-e", "process.stderr.write('waiting for database')"],
      process.cwd(),
      {},
      /listening/,
      1500,
    );
    try {
      await expect(child.started).rejects.toThrow(
        "backend startup timed out after 1500 ms: waiting for database",
      );
      expect(() => process.kill(child.pid!, 0)).toThrow(expect.objectContaining({ code: "ESRCH" }));
    } finally {
      await child.stop();
    }
  },
);

test("R7-B: re-picking a retryable upload inserts exactly one image", async ({ page, service }) => {
  const room = await membersFixture(service);
  const wire = await join(page, service, room, "ian");
  await page.route(
    "**/content",
    async (route) => {
      await route.fulfill({
        status: 503,
        json: {
          code: "UNAVAILABLE",
          requestId: "retry-file",
          message: "Retry the image",
          retryable: true,
        },
      });
    },
    { times: 1 },
  );
  await selectSharedImage(page);
  await expect(page.getByRole("button", { name: "Retry upload" })).toBeVisible();
  await selectSharedImage(page);
  await expectSharedImage(page);
  await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
  expect(
    wire.sent
      .filter((frame) => frame.t === "submit")
      .flatMap((frame) => frame.txn.ops)
      .filter((op) => op.op === "node.add"),
  ).toHaveLength(1);
});
