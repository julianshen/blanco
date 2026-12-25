import { expect, test, type Locator, type Page } from "@playwright/test";
import type { HttpBodies } from "@blanco/model";
import { launchSharedServer } from "./shared-server-process.test";
import { identity, request, watchRoom } from "./shared-server-wire.test";

const header = (page: Page) => page.locator("header.blanco-header");
const more = (page: Page) =>
  header(page).getByRole("button", { name: "Board actions", exact: true });
const menu = (page: Page) => page.getByRole("menu", { name: "Board actions", exact: true });
const save = (page: Page) => header(page).getByRole("status", { name: "Save state" });

async function oneRow(page: Page) {
  const bar = await header(page).boundingBox();
  expect(bar?.height).toBe(48);
  const controls = await header(page).getByRole("button").all();
  for (const control of controls) {
    const box = await control.boundingBox();
    if (!bar || !box) throw new Error("Header control was not laid out");
    expect(box.y).toBeGreaterThanOrEqual(bar.y);
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height);
  }
}

async function tabThrough(page: Page, controls: readonly Locator[]) {
  let end = 0;
  for (const control of controls) {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
    const box = await control.boundingBox();
    if (!box) throw new Error("Header tab stop was not laid out");
    expect(box.x).toBeGreaterThanOrEqual(end);
    end = box.x + box.width;
  }
}

async function choose(page: Page, label: string) {
  await more(page).click();
  await menu(page).getByRole("menuitem", { name: label, exact: true }).click();
}

for (const width of [1100, 1440]) {
  test(`R-27, product p7, Q-02, Q-04: local header at ${String(width)} px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).click();
    await expect(save(page)).toHaveText("Saved locally");
    await expect(save(page)).toHaveCount(1);
    await expect(header(page).getByRole("group", { name: "Board identity" })).toBeVisible();
    await tabThrough(page, [
      header(page).getByRole("link", { name: "Your boards" }),
      header(page).getByRole("button", { name: "Board outline" }),
      header(page).getByRole("button", { name: "Untitled board" }),
      more(page),
      header(page).getByRole("button", { name: "Search" }),
      header(page).getByRole("button", { name: "Export" }),
    ]);
    await more(page).focus();
    await page.keyboard.press("Enter");
    await expect(menu(page)).toBeVisible();
    await page.screenshot({ path: info.outputPath(`local-${String(width)}-more.png`) });
    await page.keyboard.press("Escape");
    await expect(more(page)).toBeFocused();

    const outline = header(page).getByRole("button", { name: "Board outline" });
    await outline.click();
    const sections = page.getByRole("dialog", { name: "Board outline" });
    await sections.getByRole("button", { name: "Close", exact: true }).click();
    await expect(outline).toBeFocused();
    await choose(page, "Export PNG or SVG");
    await expect(page.getByRole("group", { name: "Export format" })).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await choose(page, "Import .blanco");
    await expect(page.getByLabel("Import .blanco")).toBeVisible();
    await page.getByRole("button", { name: "Close board files" }).click();
    const download = page.waitForEvent("download");
    await choose(page, "Save editable file");
    expect((await download).suggestedFilename()).toMatch(/\.blanco$/u);

    const title = header(page).getByRole("button", { name: "Untitled board" });
    await title.click();
    const input = header(page).getByRole("textbox", { name: "Board title" });
    await input.fill("Discarded title");
    await expect(input).toHaveAttribute("data-blanco-pending-text", "true");
    await input.press("Escape");
    await expect(title).toBeFocused();
    await title.click();
    await input.fill("Planning desk");
    await input.press("Enter");
    await expect(header(page).getByRole("heading", { name: "Planning desk" })).toBeVisible();
    await page.evaluate(() => {
      window.__blancoTest?.delayWrites();
    });
    await page.getByRole("button", { name: "Sticky note", exact: true }).click();
    await page.keyboard.press("Enter");
    await expect(save(page)).toHaveText("Saving…");
    await expect(save(page)).toHaveCount(1);
    await page.evaluate(() => {
      window.__blancoTest?.releaseWrites();
    });
    await expect(save(page)).toHaveText("Saved locally");
    await page.reload();
    await expect(header(page).getByRole("heading", { name: "Planning desk" })).toBeVisible();

    await choose(page, "Split view");
    const left = page.getByRole("region", { name: "Left view" });
    const right = page.getByRole("region", { name: "Right view" });
    await left.getByRole("button", { name: "Board actions", exact: true }).click();
    await expect(left.getByRole("menu", { name: "Board actions", exact: true })).toBeVisible();
    await expect(right.getByRole("menu", { name: "Board actions", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await right.getByRole("button", { name: "Board actions", exact: true }).click();
    await expect(right.getByRole("menu", { name: "Board actions", exact: true })).toBeVisible();
    await expect(left.getByRole("menu", { name: "Board actions", exact: true })).toHaveCount(0);
  });
}

test("R-27, product p7, Q-02, Q-04: shared header actions, save state and access banner", async ({
  browser,
}, info) => {
  const service = await launchSharedServer();
  try {
    const { token } = await identity(service.server, "ian");
    const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
      token,
      key: "header-board",
      body: { title: "Shared planning" },
    });
    const url = `${service.origin}/?shared=1&room=${encodeURIComponent(boardId)}&identity=ian`;
    const owner = await browser.newPage({ viewport: { width: 1100, height: 760 } });
    const wire = await watchRoom(owner);
    await owner.goto(url);
    await expect(save(owner)).toHaveText("Synced");
    await expect(save(owner)).toHaveCount(1);
    const invite = await request<HttpBodies["createInviteResponse"]>(
      service.server,
      `/boards/${boardId}/invites`,
      {
        token,
        key: "header-member",
        body: { role: "editor", expiresAt: Date.now() + 60_000 },
      },
    );
    const guest = await identity(service.server, "yuki");
    await request<HttpBodies["redeemInviteResponse"]>(service.server, "/invites/redeem", {
      token: guest.token,
      key: "header-redeem",
      body: { secret: invite.secret },
    });
    const phone = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    await phone.goto(url.replace("identity=ian", "identity=yuki"));
    await expect(save(phone)).toHaveText("Synced");
    await expect(save(phone)).toHaveCount(1);
    for (const control of await header(phone).getByRole("button").all()) {
      const box = await control.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    await oneRow(phone);
    await expect(header(phone).getByRole("button", { name: "Share" })).toBeVisible();
    await phone.screenshot({ path: info.outputPath("shared-390.png") });
    const mobileMore = phone.getByRole("button", { name: "More", exact: true });
    const mobileMenu = phone.getByRole("dialog", { name: "More tools", exact: true });
    await mobileMore.tap();
    for (const name of ["Search", "Comments"]) {
      await expect(header(phone).getByRole("button", { name, exact: true })).toHaveCount(0);
      const box = await mobileMenu.getByRole("button", { name, exact: true }).boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    await mobileMenu.getByRole("button", { name: "Back" }).tap();
    const boardActions = header(phone).getByRole("button", { name: "Board actions" });
    await boardActions.tap();
    await phone.getByRole("menuitem", { name: "Board links", exact: true }).tap();
    await expect(phone.getByRole("navigation", { name: "Shared board links" })).toBeVisible();
    await phone.getByRole("button", { name: "Close board links" }).tap();
    await expect(boardActions).toBeFocused();

    const avatar = header(owner).getByRole("button", { name: "Yuki", exact: true });
    await expect(avatar).toBeVisible();
    for (const width of [1100, 1440]) {
      await owner.setViewportSize({ width, height: 760 });
      await expect(header(owner).getByRole("group", { name: "Board identity" })).toBeVisible();
      await expect(
        header(owner).getByRole("button", { name: "Versions", exact: true }),
      ).toHaveCount(0);
      const home = header(owner).getByRole("link", { name: "Your boards" });
      if (width === 1100) {
        await owner.keyboard.press("Tab");
        await expect(home).toBeFocused();
      } else await home.focus();
      await tabThrough(owner, [
        header(owner).getByRole("button", { name: "Board outline" }),
        more(owner),
        avatar,
        header(owner).getByRole("button", { name: "Search" }),
        header(owner).getByRole("button", { name: "Comments" }),
        header(owner).getByRole("button", { name: "Share" }),
      ]);
      await more(owner).click();
      await expect(menu(owner).getByRole("menuitem", { name: "Versions" })).toBeVisible();
      await owner.screenshot({ path: info.outputPath(`shared-${String(width)}-more.png`) });
      await owner.keyboard.press("Escape");
    }
    const exported = owner.waitForEvent("download");
    await choose(owner, "Save editable file");
    expect((await exported).suggestedFilename()).toBe("Shared planning.blanco");
    await choose(owner, "Versions");
    await owner
      .getByRole("dialog", { name: "Versions" })
      .getByRole("button", { name: "Close versions" })
      .click();
    await choose(owner, "Activity");
    await owner
      .getByRole("dialog", { name: "Activity" })
      .getByRole("button", { name: "Close activity" })
      .click();
    await choose(owner, "Board links");
    await expect(owner.getByRole("navigation", { name: "Shared board links" })).toBeVisible();
    await owner.getByRole("button", { name: "Close board links" }).click();
    await header(owner).getByRole("button", { name: "Share" }).click();
    await expect(owner.getByRole("dialog", { name: "Share" })).toBeVisible();
    await owner.keyboard.press("Escape");

    wire.holdAcks();
    await owner.getByRole("button", { name: "Sticky note", exact: true }).click();
    await owner.keyboard.press("Enter");
    await expect(save(owner)).toHaveText("Pending sync · 1 change");
    await expect(save(owner)).toHaveCount(1);
    await expect(header(owner).getByRole("status")).toHaveCount(1);
    await expect(header(owner).getByText("Syncing", { exact: true })).toHaveCount(0);
    const demotion = await owner.request.patch(
      `${service.server}/api/v1/boards/${boardId}/members/yuki`,
      {
        headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": "header-demote" },
        data: { role: "viewer" },
      },
    );
    expect(demotion.ok()).toBe(true);
    const banner = phone.getByRole("complementary", { name: "Board access" });
    await expect(banner.getByRole("alert")).toHaveText("Your access changed");
    await expect(phone.getByText("Your access changed", { exact: true })).toHaveCount(1);
    await expect(header(phone).getByText("Your access changed", { exact: true })).toHaveCount(0);
    await banner.getByRole("button", { name: "Dismiss" }).tap();
    await expect(banner).toHaveCount(0);
  } finally {
    await service.close();
  }
});

test.describe("Q-02: local phone header", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("keeps one row with Search and image insertion in their sheets", async ({ page }, info) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).tap();
    await expect(save(page)).toHaveText("Saved locally");
    await expect(save(page)).toHaveCount(1);
    await oneRow(page);
    await expect(header(page).getByRole("button", { name: "Search" })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("local-390.png") });
    await page.getByRole("button", { name: "More", exact: true }).tap();
    const insertImage = page
      .getByRole("dialog", { name: "More tools" })
      .getByRole("button", { name: "Insert image" });
    const box = await insertImage.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
    const chooser = page.waitForEvent("filechooser");
    await insertImage.tap();
    await chooser;
  });
});
