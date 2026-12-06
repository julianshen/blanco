import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readNativeFile, writeNativeFile } from "@blanco/export";
import type { Scene } from "@blanco/model";
import { readFile } from "node:fs/promises";
import type {} from "../src/board-views";
import type {} from "../src/index";
import { openExample, phoneViewport, saveState } from "./demo-example.config";

test.describe("ER tables", () => {
  for (const phone of [false, true]) {
    test.describe(phone ? "phone" : "desktop", () => {
      if (phone) test.use(phoneViewport);

      test("A-06: uses its plugin UI and keeps an added field after reload", async ({ page }) => {
        await openExample(page, "ER tables", phone);
        if (phone) {
          const position = await page.evaluate(() => {
            const camera = window.__blancoTest?.camera();
            if (!camera) throw new Error("Missing demo camera");
            return { x: 36 * camera.zoom + camera.offsetX, y: 92 * camera.zoom + camera.offsetY };
          });
          await page.getByRole("region", { name: "Whiteboard" }).tap({ position });
        } else {
          await page.evaluate(() => {
            window.__blancoTest?.execute("core.select.set", { ids: ["customers"] });
          });
        }
        await expect
          .poll(() => page.evaluate(() => window.__blancoTest?.selection()))
          .toEqual(["customers"]);
        const panel = phone
          ? page.getByRole("dialog")
          : page.getByRole("complementary", { name: "Inspector" });
        if (phone) await panel.getByRole("button", { name: "Expand sheet" }).tap();
        const form = panel.getByRole("form", { name: "Add field" });
        const action = form.getByRole("button", { name: "Add field" });
        await expect(action).toBeVisible();
        if (phone) {
          const box = await action.boundingBox();
          expect(box?.width).toBeGreaterThanOrEqual(44);
          expect(box?.height).toBeGreaterThanOrEqual(44);
        }
        const baseline = await page.evaluate(() => window.__blancoTest?.writes());
        if (baseline === undefined) throw new Error("Missing demo transaction counter");
        await form.getByRole("textbox", { name: "Field name" }).fill("new_column");
        await action.click();
        await expect
          .poll(() => page.evaluate(() => window.__blancoTest?.writes()))
          .toBe(baseline + 1);

        const fields = () =>
          page.evaluate(
            () =>
              window.__blancoTest?.snapshot().nodes.find(({ id }) => id === "customers")?.props[
                "fields"
              ],
          );
        await expect(saveState(page)).toHaveText("Saved locally");
        expect(JSON.stringify(await fields())).toContain('"name":"new_column"');
        const scan = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        await page.reload();
        await expect(saveState(page)).toHaveText("Saved locally");
        expect(JSON.stringify(await fields())).toContain('"name":"new_column"');
        expect(
          scan.violations.map(({ id, nodes }) => ({
            id,
            targets: nodes.map(({ target }) => target),
          })),
        ).toEqual([]);
      });
    });
  }
});

test("hard rules 3 and 4: example plugin registration belongs to each split view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openExample(page, "Organization chart");
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Split view", exact: true }).click();
  const left = page.getByRole("region", { name: "Left view" });
  const right = page.getByRole("region", { name: "Right view" });
  await left.locator('[data-org-position="platform"]').click();
  await right.locator('[data-org-position="product"]').click();

  async function checkViews() {
    const view = await page.evaluate(() => {
      const plugins = (side: "left" | "right") =>
        window.__blancoSplitViews
          ?.get(side)?.()
          .plugins.filter(({ id }) => id === "blanco.org");
      return {
        left: window.__blancoSplitViews?.get("left")?.().view.selection,
        right: window.__blancoSplitViews?.get("right")?.().view.selection,
        leftPlugins: plugins("left"),
        rightPlugins: plugins("right"),
      };
    });
    expect(view).toEqual({
      left: ["platform"],
      right: ["product"],
      leftPlugins: [{ id: "blanco.org", state: "active" }],
      rightPlugins: [{ id: "blanco.org", state: "active" }],
    });
  }

  await checkViews();
  for (const pane of [left, right]) {
    await expect(
      pane
        .getByRole("complementary", { name: "Inspector" })
        .getByRole("button", { name: "Change manager" }),
    ).toHaveCount(1);
  }
  await right.getByRole("button", { name: "Board actions", exact: true }).click();
  await right.getByRole("menuitem", { name: "Close right view", exact: true }).click();
  await expect(right).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__blancoSplitViews?.has("right"))).toBe(false);
  await expect(left.getByRole("button", { name: "Change manager" })).toBeVisible();
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Split view", exact: true }).click();
  await right.locator('[data-org-position="product"]').click();
  await checkViews();
});

test("P-05: the real demo inspector still opens core fields and unknown raw data", async ({
  page,
}) => {
  await page.goto("/");
  const scene: Scene = {
    format: "blanco",
    version: 1,
    id: "placeholder-fixture",
    title: "Placeholder fixture",
    edges: [],
    assets: [],
    nodes: [
      {
        id: "future",
        type: "future.unknown",
        v: 7,
        order: "h",
        parentId: null,
        assetIds: [],
        pose: { x: 100, y: 200, w: 150, h: 80, r: 0 },
        props: { opaque: ["preserve", 17] },
        texts: { title: "Future object" },
      },
      {
        id: "sticky",
        type: "core.sticky",
        v: 1,
        order: "k",
        parentId: null,
        assetIds: [],
        pose: { x: 400, y: 200, w: 160, h: 120, r: 0 },
        props: {},
        texts: { body: "Editable core note" },
      },
    ],
  };
  const archive = writeNativeFile(scene, new Map());
  if (!archive.ok) throw new Error(archive.problem.message);
  await page.getByLabel("Import file").setInputFiles({
    name: "placeholder.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(archive.value),
  });
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.select.set", { ids: ["future"] });
  });
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details" })
    .click();
  await expect(inspector.getByText(/Unknown object type: future.unknown/)).toBeVisible();
  await expect(inspector.getByLabel("Raw data")).toContainText("preserve");
  await page.evaluate(() => {
    window.__blancoTest?.execute("core.select.set", { ids: ["sticky"] });
  });
  await expect(inspector.getByRole("textbox", { name: "body", exact: true })).toHaveValue(
    "Editable core note",
  );
});

test("D-04: Sequence editable export preserves the stored document", async ({ page }) => {
  await openExample(page, "Sequence diagram");
  const projected = await page.evaluate(() =>
    window.__blancoTest?.snapshot().nodes.find(({ id }) => id === "request"),
  );
  expect(projected?.props["sequenceDisplayArrow"]).toBeDefined();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "Editable file (.blanco)" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const archive = readNativeFile(await readFile(await download.path()));
  if (!archive.ok) throw new Error(archive.problem.message);
  const request = archive.value.scene.nodes.find(({ id }) => id === "request");
  expect(request?.props).toMatchObject({ fromParticipantId: "app", toParticipantId: "api" });
  expect(request?.props["sequenceDisplayArrow"]).toBeUndefined();
  expect(request?.pose.y).toBe(230);
});
