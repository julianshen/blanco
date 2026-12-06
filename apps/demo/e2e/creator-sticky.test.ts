import { readFile } from "node:fs/promises";
import type { HttpBodies, SceneNode } from "@blanco/model";
import { expect, test, type Page } from "@playwright/test";
import { PNG } from "pngjs";
import type {} from "../src/index";
import { launchSharedServer } from "./shared-server-process.test";
import { identity, rawSubmit, request } from "./shared-server-wire.test";

function sticky(id: string, x: number, body: string): SceneNode {
  return {
    id,
    type: "core.sticky",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x, y: 140, w: 160, h: 160, r: 0 },
    props: { color: id === "first" ? "yellow" : "green" },
    texts: { body },
    assetIds: [],
  };
}

async function picture(page: Page, format: "SVG" | "PNG", shared = false): Promise<Buffer> {
  if (shared) {
    await page.getByRole("button", { name: "Board actions", exact: true }).click();
    await page
      .getByRole("menuitem", { name: "Export PNG or SVG", exact: true })
      .click({ timeout: 5_000 });
  } else {
    await page.getByRole("button", { name: "Export", exact: true }).click();
  }
  const ready = page.waitForEvent("download");
  await page.getByRole("button", { name: format, exact: true }).click();
  await page.getByRole("button", { name: "Download", exact: true }).click();
  return readFile(await (await ready).path());
}

test("R-28 G-14 G-15: creator footers by two members render in the shared canvas", async ({
  page,
}, info) => {
  const service = await launchSharedServer();
  try {
    const ian = await identity(service.server, "ian");
    const yuki = await identity(service.server, "yuki");
    const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
      token: ian.token,
      key: "creator-board",
      body: { title: "Research notes" },
    });
    const invite = await request<HttpBodies["createInviteResponse"]>(
      service.server,
      `/boards/${boardId}/invites`,
      {
        token: ian.token,
        key: "creator-invite",
        body: { role: "editor", expiresAt: Date.now() + 60_000 },
      },
    );
    await request<HttpBodies["redeemInviteResponse"]>(service.server, "/invites/redeem", {
      token: yuki.token,
      key: "creator-redeem",
      body: { secret: invite.secret },
    });
    const first = sticky("first", 160, "What did we learn?");
    const second = sticky(
      "second",
      380,
      "Write a concise summary for the team. Then list what we learned, what questions remain, and which ideas to test next. Keep each example grounded in what people actually said.",
    );
    for (const [actor, node] of [
      [ian, first],
      [yuki, second],
    ] as const) {
      expect(
        await rawSubmit(service.server, actor.token, boardId, node.id, [{ op: "node.add", node }]),
      ).toContainEqual(expect.objectContaining({ t: "ack" }));
    }
    await page.goto(`${service.origin}/?shared=1&room=${encodeURIComponent(boardId)}&identity=ian`);
    await expect(page.getByRole("status", { name: "Save state", exact: true })).toHaveText(
      "Synced",
      { timeout: 15_000 },
    );
    await expect(page.getByRole("button", { name: "Board outline", exact: true })).toBeVisible();
    const stage = page.locator("[data-blanco-stage]");
    const box = await stage.boundingBox();
    if (!box) throw new Error("Missing shared canvas");
    await expect
      .poll(async () => {
        const png = PNG.sync.read(await page.screenshot({ animations: "disabled" }));
        return inkIn(png, Math.round(box.x) + 176, Math.round(box.y) + 268, 70, 16);
      })
      .toBeGreaterThan(10);
    await page.screenshot({ path: info.outputPath("sticky-creators-1100.png") });
    const svg = (await picture(page, "SVG", true)).toString("utf8");
    expect(svg).toMatch(/>Ian<\/text>/u);
    expect(svg).toMatch(/>Yuki<\/text>/u);
    expect(inkIn(PNG.sync.read(await picture(page, "PNG", true)), 64, 288, 86, 32)).toBeGreaterThan(
      10,
    );
  } finally {
    await service.close();
  }
});

function inkIn(png: PNG, left: number, top: number, width: number, height: number): number {
  let ink = 0;
  for (let y = top; y < top + height; y++) {
    for (let x = left; x < left + width; x++) {
      const index = (y * png.width + x) * 4;
      const r = png.data[index] ?? 255;
      const g = png.data[index + 1] ?? 255;
      const b = png.data[index + 2] ?? 255;
      if (r < 150 && g < 150 && b < 150 && png.data[index + 3] === 255) ink++;
    }
  }
  return ink;
}

test("R-28 G-14 G-15: the local creator footer appears in SVG and PNG downloads", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("button", { name: "Board outline", exact: true })).toBeVisible();
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 160, y: 140, w: 160, h: 160, r: 0 },
      texts: { body: "What did we learn?" },
    });
  });
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]?.createdBy))
    .toBe("demo-user");
  const svg = (await picture(page, "SVG")).toString("utf8");
  expect(svg).toMatch(/>You<\/text>/u);
  const pngBytes = await picture(page, "PNG");
  // At 2×, the first note's footer starts at (64, 288) including the board export margin.
  expect(inkIn(PNG.sync.read(pngBytes), 64, 288, 86, 32)).toBeGreaterThan(10);
  await info.attach("sticky-creator-export", { body: pngBytes, contentType: "image/png" });
});
