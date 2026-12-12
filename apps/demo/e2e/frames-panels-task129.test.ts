import { expect, test, type Locator, type Page } from "@playwright/test";
import { openExample } from "./demo-example.config";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

import { canvas, loadBoard } from "./frames-panels-fixture.config";
const inspector = (page: Page): Locator => page.getByRole("complementary", { name: "Inspector" });
const bar = (page: Page): Locator => page.getByRole("toolbar", { name: "Selection style" });
const outlineButton = (page: Page) =>
  page.getByRole("button", { name: "Board outline", exact: true });
const outline = (page: Page) => page.getByRole("dialog", { name: "Board outline", exact: true });

const stored = (page: Page) =>
  page.evaluate(() => {
    const board = window.__blancoTest;
    if (!board) throw new Error("Board unavailable");
    return {
      scene: board.snapshot(),
      writes: board.writes(),
      camera: board.camera(),
      selection: board.selection(),
    };
  });

async function clickNode(page: Page, id: string): Promise<void> {
  const { scene, camera } = await stored(page);
  const node = scene.nodes.find((item) => item.id === id);
  const stage = await canvas(page).boundingBox();
  if (!node || !stage) throw new Error("Missing node or canvas");
  const parent = scene.nodes.find((item) => item.id === node.parentId);
  await page.mouse.click(
    stage.x + camera.offsetX + (node.pose.x + (parent?.pose.x ?? 0) + 35) * camera.zoom,
    stage.y + camera.offsetY + (node.pose.y + (parent?.pose.y ?? 0) + 45) * camera.zoom,
  );
}

for (const surface of ["outline", "selection bar"]) {
  test(`G-19 E-02: Move to frame from ${surface} puts the note inside in one write`, async ({
    page,
  }, info) => {
    await loadBoard(page, true);
    const before = (await stored(page)).writes;
    if (surface === "outline") {
      await outlineButton(page).click();
      await outline(page)
        .getByRole("button", { name: "Move Sticky note: First note to frame" })
        .click();
    } else {
      await clickNode(page, "left");
      await bar(page).getByRole("button", { name: "Selection actions", exact: true }).click();
      await page.getByRole("menuitem", { name: "Move to frame…", exact: true }).click();
    }
    await page.getByRole("menuitem", { name: "Planning", exact: true }).click();
    await expect.poll(async () => (await stored(page)).writes).toBe(before + 1);
    const { scene } = await stored(page);
    const note = scene.nodes.find(({ id }) => id === "left");
    const frame = scene.nodes.find(({ id }) => id === "room");
    if (!note || !frame) throw new Error("Missing note or frame");
    expect(note.parentId).toBe(frame.id);
    expect(note.pose.x).toBeGreaterThanOrEqual(0);
    expect(note.pose.y).toBeGreaterThanOrEqual(0);
    expect(note.pose.x + note.pose.w).toBeLessThanOrEqual(frame.pose.w);
    expect(note.pose.y + note.pose.h).toBeLessThanOrEqual(frame.pose.h);
    if (surface === "outline") {
      await expect(
        outline(page)
          .getByRole("group", { name: "Planning" })
          .getByRole("button", { name: "Sticky note: First note", exact: true }),
      ).toBeVisible();
      await outlineButton(page).click();
    }
    await clickNode(page, "left");
    await expect.poll(async () => (await stored(page)).selection).toEqual(["left"]);
    await page.screenshot({
      path: info.outputPath(`frame-after-${surface.replace(" ", "-")}.png`),
    });
  });
}

test("Q-04: the right-edge selection bar stays clickable beside Details", async ({
  page,
}, info) => {
  await loadBoard(page);
  await clickNode(page, "right");
  // The old build opened the inspector automatically. Use Details to open it on R-29.
  if (!(await inspector(page).isVisible()))
    await bar(page).getByRole("button", { name: "Details" }).click();
  await expect(inspector(page)).toBeVisible();
  const panel = await inspector(page).boundingBox();
  const tools = await bar(page).boundingBox();
  if (!panel || !tools) throw new Error("Missing selection bar or inspector");
  expect(
    tools.x + tools.width <= panel.x ||
      tools.x >= panel.x + panel.width ||
      tools.y + tools.height <= panel.y ||
      tools.y >= panel.y + panel.height,
  ).toBe(true);
  for (const name of ["Fill", "Selection actions"]) {
    await bar(page).getByRole("button", { name, exact: true }).click({ timeout: 3500 });
    await expect(page.getByRole("menu", { name, exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
  }
  await bar(page).getByRole("button", { name: "Details" }).click();
  await page.screenshot({ path: info.outputPath("right-edge-tools.png") });
});

test("R-29 E-02: a sticky uses Details and closing the inspector suppresses later cards", async ({
  page,
}) => {
  await loadBoard(page);
  await clickNode(page, "right");
  await expect(inspector(page)).toHaveCount(0);
  await bar(page).getByRole("button", { name: "Details" }).click();
  await expect(inspector(page).getByRole("textbox", { name: "body", exact: true })).toHaveValue(
    "Second note",
  );
  await inspector(page).getByRole("button", { name: "Close inspector" }).click();
  await clickNode(page, "left");
  await expect(inspector(page)).toHaveCount(0);

  await openExample(page, "Kanban task board");
  const first = page.getByRole("button", { name: "TR-41 Offline route map", exact: true });
  const second = page.getByRole("button", { name: /TR-46.*Walking time/ }).first();
  await first.click();
  await expect(inspector(page)).toBeVisible();
  await inspector(page).getByRole("button", { name: "Close inspector" }).click();
  await second.click();
  await expect(inspector(page)).toHaveCount(0);
  await bar(page).getByRole("button", { name: "Details" }).click();
  await expect(inspector(page)).toBeVisible();
});

test("Q-04: outline toggles and Search switches surfaces with focus", async ({ page }) => {
  await loadBoard(page);
  const search = page.getByRole("button", { name: "Search", exact: true });
  await outlineButton(page).click();
  await expect(outline(page).getByRole("searchbox")).toBeFocused();
  await expect(search).toBeEnabled();
  await search.click();
  await expect(outline(page)).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: /search board/i })).toBeFocused();
  await outlineButton(page).click();
  await expect(outline(page).getByRole("searchbox")).toBeFocused();
  await outlineButton(page).click();
  await expect(outline(page)).toHaveCount(0);
  await expect(outlineButton(page)).toBeFocused();

  await clickNode(page, "right");
  await bar(page).getByRole("button", { name: "Details" }).click();
  await outlineButton(page).click();
  await outline(page).getByRole("button", { name: "Sticky note: First note", exact: true }).click();
  const outlineBack = page.getByRole("button", { name: "Back to outline" });
  await expectUncovered(outlineBack, page);
  await outlineBack.click();

  await search.click();
  await page.getByRole("combobox", { name: /search board/i }).fill("Second note");
  await page.getByRole("option", { name: /Second note/ }).click();
  const searchBack = page.getByRole("button", { name: "Back", exact: true });
  await expectUncovered(searchBack, page);
  await searchBack.click();
});

async function expectUncovered(button: Locator, page: Page): Promise<void> {
  await expect(button).toBeVisible();
  const chip = await button.boundingBox();
  if (!chip) throw new Error("Missing Back button");
  for (const panel of await page
    .locator(
      ".blanco-header-identity, .blanco-header-actions, .blanco-dock, .blanco-desktop-inspector, .blanco-selection-bar",
    )
    .all()) {
    const bounds = await panel.boundingBox();
    if (!bounds) continue;
    expect(
      chip.x + chip.width <= bounds.x ||
        chip.x >= bounds.x + bounds.width ||
        chip.y + chip.height <= bounds.y ||
        chip.y >= bounds.y + bounds.height,
    ).toBe(true);
  }
}

test("Q-04 WCAG 2.2 2.4.11: Tab passes chrome and objects in Outline and Details", async ({
  page,
}) => {
  await loadBoard(page);
  await clickNode(page, "right");
  if (!(await inspector(page).isVisible()))
    await bar(page).getByRole("button", { name: "Details" }).click();
  await outlineButton(page).click();
  await expect(outline(page)).toBeVisible();
  await expect(inspector(page)).toHaveCount(0);
  await expectTabCoverage(page, "Close");
  await bar(page).getByRole("button", { name: "Details" }).click();
  await expect(outline(page)).toHaveCount(0);
  await expect(inspector(page)).toBeVisible();
  await expectTabCoverage(page, "Close inspector");
});

async function expectTabCoverage(page: Page, panelCloseLabel: string): Promise<void> {
  await expect(bar(page)).toBeVisible();
  const visited = new Set<string>();
  const controls = new Set<string>();
  for (let step = 0; step < 80; step++) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => {
      const active = document.activeElement;
      if (!active || active === document.body) return null;
      const bounds = active.getBoundingClientRect();
      const groups = [
        ...document.querySelectorAll(
          ".blanco-header-identity, .blanco-header-actions, .blanco-dock, .blanco-zoom-tools, .blanco-history-tools, .blanco-sections-panel, .blanco-desktop-inspector, .blanco-selection-bar",
        ),
      ];
      const covered = groups
        .filter((group) => {
          if (group.contains(active)) return false;
          const b = group.getBoundingClientRect();
          return (
            b.width > 0 &&
            b.height > 0 &&
            b.left <= bounds.left &&
            b.top <= bounds.top &&
            b.right >= bounds.right &&
            b.bottom >= bounds.bottom
          );
        })
        .map((group) => group.className);
      return {
        key: active.getAttribute("aria-label") ?? active.textContent.trim(),
        object: active.getAttribute("data-blanco-keyboard-object"),
        covered,
      };
    });
    if (!focused) continue;
    expect(focused.covered, focused.key).toEqual([]);
    expect(focused.key).not.toMatch(/\{[\s\S]*\}/);
    if (focused.object) visited.add(focused.object);
    if (focused.key === "Details" || focused.key === panelCloseLabel) controls.add(focused.key);
    if (visited.size === 2 && controls.size === 2) break;
  }
  expect([...visited]).toEqual(["left", "right"]);
  expect(controls).toEqual(new Set(["Details", panelCloseLabel]));
}
