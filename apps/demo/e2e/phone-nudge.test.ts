import { expect, test, type Page } from "@playwright/test";
import { size } from "@blanco/theme";
import type {} from "../src/index";
import { phoneViewport } from "./demo-example.config";

test.use(phoneViewport);
const move = (page: Page) => page.getByRole("dialog", { name: "Move by" });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const state = (page: Page) =>
  page.evaluate(() => {
    const board = window.__blancoTest!;
    return { nodes: board.snapshot().nodes, ids: board.selection(), writes: board.writes() };
  });

async function board(page: Page) {
  await page.goto("/");
  await button(page, "Blank board").tap();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.evaluate(() => {
    for (const x of [32, 160, 288])
      window.__blancoTest!.execute("core.node.create", {
        type: "core.sticky",
        pose: { x, y: 160, w: 64, h: 64, r: 0 },
      });
  });
  await expect.poll(async () => (await state(page)).nodes.length).toBe(3);
  const rect = await page.locator("[data-blanco-stage]").boundingBox();
  if (!rect) throw new Error("Missing stage");
  const camera = await page.evaluate(() => window.__blancoTest!.camera());
  const tap = (x: number, y: number) =>
    page.touchscreen.tap(
      rect.x + camera.offsetX + x * camera.zoom,
      rect.y + camera.offsetY + y * camera.zoom,
    );
  await tap(200, 320);
  return tap;
}

async function checkNudge(page: Page, direction: string, dx: number, dy: number) {
  const before = await state(page);
  await move(page)
    .getByRole("button", {
      name: `Nudge ${direction} by ${String(Math.abs(dx || dy))}`,
      exact: true,
    })
    .tap();
  await expect
    .poll(() => state(page))
    .toEqual({
      writes: before.writes + 1,
      ids: before.ids,
      nodes: before.nodes.map((node) =>
        before.ids.includes(node.id)
          ? { ...node, pose: { ...node.pose, x: node.pose.x + dx, y: node.pose.y + dy } }
          : node,
      ),
    });
}

async function openMove(page: Page, multiple: boolean, snapped = false) {
  const tap = await board(page);
  if (multiple) {
    await button(page, "More").tap();
    const snap = page.getByRole("switch", { name: "Snap to grid" });
    await expect(snap).toHaveAttribute("aria-checked", "false");
    if (snapped) await snap.tap();
    await button(page, "Select multiple").tap();
    await tap(64, 192);
    await tap(192, 192);
    await expect(page.getByRole("toolbar", { name: "Selection tools" })).toContainText(
      "2 selected",
    );
  } else {
    await tap(64, 192);
    await button(page, "More selection actions").tap();
  }
  await button(page, "Move by").tap();
  await expect(move(page)).toBeVisible();
}

async function expectNudgeCopy(page: Page, snapped: boolean) {
  const distance = snapped ? "16" : "1";
  await expect
    .soft(move(page).getByRole("group"))
    .toHaveAccessibleName(snapped ? "Nudge by 16 (grid)" : "Nudge by 1");
  const directions = move(page).getByRole("group").getByRole("button");
  await expect.soft(directions).toHaveCount(4);
  for (const [index, direction] of ["left", "right", "up", "down"].entries()) {
    await expect
      .soft(directions.nth(index))
      .toHaveAccessibleName(`Nudge ${direction} by ${distance}`, { timeout: 500 });
  }
}

test("§5 phone single-selection Move by nudges one canvas unit in every direction", async ({
  page,
}, info) => {
  const tap = await board(page);
  await tap(64, 192);
  await button(page, "More selection actions").tap();
  await page.screenshot({ path: info.outputPath("single-selection-actions.png") });
  await button(page, "Move by").tap();
  await page.screenshot({ path: info.outputPath("single-selection-nudge.png") });
  await expectNudgeCopy(page, false);
  const amount = move(page).getByRole("spinbutton").first();
  await amount.fill("7");
  await expect(move(page).locator("form")).toHaveAttribute("data-blanco-pending-text", "true");
  await amount.fill("0");
  expect(info.errors).toHaveLength(0);
  await expect.poll(async () => (await state(page)).ids.length).toBe(1);
  await checkNudge(page, "left", -1, 0);
  await checkNudge(page, "up", 0, -1);
  await checkNudge(page, "right", 1, 0);
  await checkNudge(page, "down", 0, 1);
});

test("§5 phone multi-selection nudge respects snap and moves only the selected IDs together", async ({
  page,
}, info) => {
  await openMove(page, true, true);
  await page.screenshot({ path: info.outputPath("multi-selection-nudge.png") });
  await expectNudgeCopy(page, true);
  expect(info.errors).toHaveLength(0);
  const before = await state(page);
  expect(before.ids).toEqual(before.nodes.slice(0, 2).map(({ id }) => id));
  await checkNudge(page, "right", 16, 0);
});

for (const multiple of [false, true]) {
  const mode = multiple ? "multiple" : "single";
  test(`Move by is the only active action surface for ${mode} selection`, async ({
    page,
  }, info) => {
    await openMove(page, multiple);
    await page.screenshot({ path: info.outputPath(`move-surface-${mode}.png`) });
    const bars = page.locator(
      ".blanco-phone-bar:visible, .blanco-phone-fit:visible, .blanco-phone-selection:visible",
    );
    await expect.soft(bars).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(move(page)).toBeHidden();
    const trigger = button(page, multiple ? "Move by" : "More selection actions");
    await expect(trigger).toBeFocused();
    await trigger.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
  });
}
for (const multiple of [false, true]) {
  const mode = multiple ? "multiple" : "single";
  test(`Move by offset fields align with the directional row and Apply for ${mode} selection`, async ({
    page,
  }, info) => {
    await openMove(page, multiple);
    await page.screenshot({ path: info.outputPath(`move-offset-fields-${mode}.png`) });
    const dialog = move(page);
    const controls = dialog.getByRole("group").getByRole("button");
    const first = await controls.first().boundingBox();
    const last = await controls.last().boundingBox();
    const apply = await dialog.getByRole("button", { name: "Apply", exact: true }).boundingBox();
    if (!first || !last || !apply) throw new Error("Missing Move by controls");
    const boxes = await dialog.getByRole("spinbutton").evaluateAll((inputs) =>
      inputs.map((input) => {
        const label = (input as HTMLInputElement).labels![0]!;
        const range = document.createRange();
        const text = document.createTreeWalker(label, NodeFilter.SHOW_TEXT).nextNode()!;
        range.selectNodeContents(text);
        const labelBox =
          label.querySelector("span")?.getBoundingClientRect() ?? range.getBoundingClientRect();
        const field = input.getBoundingClientRect();
        return { left: field.left, right: field.right, gap: field.top - labelBox.bottom };
      }),
    );
    expect(boxes).toHaveLength(2);
    for (const box of boxes) {
      expect.soft(box.gap).toBe(size.space["2"]);
      expect.soft([box.left, box.right]).toEqual([first.x, last.x + last.width]);
      expect.soft([box.left, box.right]).toEqual([apply.x, apply.x + apply.width]);
    }
  });
}
