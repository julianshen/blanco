import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";
import { waitForCameraSettled } from "./camera-projection.config";
import { phoneViewport } from "./demo-example.config";

const trigger = (page: Page) => page.getByRole("button", { name: "Board outline", exact: true });
const outline = (page: Page) => page.getByRole("dialog", { name: "Board outline", exact: true });
const row = (page: Page, name: string) => outline(page).getByRole("button", { name, exact: true });
const group = (page: Page, name: string) => outline(page).getByRole("group", { name, exact: true });

async function seed(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(trigger(page)).toBeVisible();
  return page.evaluate(() => {
    const hook = window.__blancoTest;
    if (!hook) throw new Error("Missing demo board");
    function create(type: string, x: number, y: number, w: number, h: number, label: string) {
      hook?.execute("core.node.create", {
        type,
        pose: { x, y, w, h, r: 0 },
        texts: type === "core.section" ? { title: label } : { body: label },
      });
      const id = hook?.selection()[0];
      if (!id) throw new Error(`Failed to create ${label}`);
      return id;
    }
    const feedback = create("core.section", 700, 370, 340, 300, "Feedback");
    const planning = create("core.section", 630, 120, 280, 210, "Planning");
    hook.execute("core.group.enter", { id: planning });
    const lower = create("core.sticky", 40, 100, 100, 80, "Lower note");
    const upper = create("core.sticky", 40, 30, 100, 80, "Upper note");
    const overlapping = create("core.sticky", 40, 30, 100, 80, "Overlapping note");
    hook.execute("core.group.exit", {});
    const loose = create("core.sticky", 350, 280, 100, 80, "Loose note");
    hook.execute("core.select.clear", {});
    return { feedback, planning, lower, upper, overlapping, loose };
  });
}

const selection = (page: Page) => page.evaluate(() => window.__blancoTest?.selection());
const camera = (page: Page) => page.evaluate(() => window.__blancoTest?.camera());
const writes = (page: Page) => page.evaluate(() => window.__blancoTest?.writes() ?? 0);
const parent = (page: Page, id: string) =>
  page.evaluate(
    (id) => window.__blancoTest?.snapshot().nodes.find((node) => node.id === id)?.parentId,
    id,
  );

test("R-28 G-02 Q-03 Q-04: keyboard outline reads by position and selects overlapping objects", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  const { planning, upper, overlapping } = await seed(page);
  await page.getByRole("link", { name: "Your boards" }).focus();
  await page.keyboard.press("Tab");
  await expect(trigger(page)).toBeFocused();
  await page.keyboard.press("Enter");
  const search = outline(page).getByRole("searchbox", { name: "Search outline" });
  await expect(search).toBeFocused();
  await expect(
    group(page, "Planning").getByRole("button", { name: "Sticky note: Upper note", exact: true }),
  ).toHaveAccessibleDescription(/Sticky note.*Frame: Planning/u);
  await expect(outline(page).locator("[data-blanco-outline-row]")).toHaveText([
    /Planning/u,
    /Upper note/u,
    /Overlapping note/u,
    /Lower note/u,
    /Feedback/u,
    /Loose note/u,
  ]);
  await page.screenshot({ path: info.outputPath("outline-1100.png"), animations: "disabled" });
  const before = await camera(page);
  await page.keyboard.press("ArrowDown");
  await expect(row(page, "Section: Planning")).toBeFocused();
  await page.keyboard.press("Enter");
  await waitForCameraSettled(page);
  await expect.poll(() => camera(page)).not.toEqual(before);
  await expect.poll(() => selection(page)).toEqual([planning]);
  await page.getByRole("button", { name: "Back to outline" }).press("Enter");

  await expect(search).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(row(page, "Sticky note: Upper note")).toBeFocused();
  await page.keyboard.press("Enter");
  await waitForCameraSettled(page);
  await expect.poll(() => selection(page)).toEqual([upper]);
  await page.getByRole("button", { name: "Back to outline" }).press("Enter");
  await outline(page).getByRole("searchbox").fill("Overlapping");
  await expect(row(page, "Sticky note: Upper note")).toHaveCount(0);
  await outline(page).getByRole("searchbox").press("Enter");
  await waitForCameraSettled(page);
  await expect.poll(() => selection(page)).toEqual([overlapping]);
  await page.getByRole("button", { name: "Back to outline" }).press("Enter");
  await expect(search).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(outline(page).getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(trigger(page)).toBeFocused();
});

test("R-28 G-19 hard rule 12: outline and selection bar move in one transaction and Undo", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { feedback, loose } = await seed(page);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const before = await writes(page);
  await trigger(page).click();
  await page.screenshot({ path: info.outputPath("outline-1440.png"), animations: "disabled" });
  await group(page, "Outside sections")
    .getByRole("button", { name: /Move .*Loose note to frame/u })
    .click();
  await page.getByRole("menuitem", { name: "Feedback", exact: true }).click();
  await expect.poll(() => parent(page, loose)).toBe(feedback);
  await expect(
    group(page, "Feedback").getByRole("button", { name: "Sticky note: Loose note", exact: true }),
  ).toBeVisible();
  await expect.poll(() => writes(page)).toBe(before + 1);

  const undo = page
    .getByRole("toolbar", { name: "History" })
    .getByRole("button", { name: "Undo", exact: true });
  await undo.click();
  await expect.poll(() => parent(page, loose)).toBe(null);
  await expect(
    group(page, "Outside sections").getByRole("button", {
      name: "Sticky note: Loose note",
      exact: true,
    }),
  ).toBeVisible();
  await expect.poll(() => writes(page)).toBe(before + 2);

  await outline(page).getByRole("button", { name: "Close", exact: true }).click();
  await page.evaluate((id) => {
    window.__blancoTest?.execute("core.select.set", { ids: [id] });
  }, loose);
  await page
    .locator("[data-blanco-selection-bar]")
    .getByRole("button", { name: "Selection actions", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Move to frame…", exact: true }).click();
  await page.getByRole("menuitem", { name: "Feedback", exact: true }).click();
  await expect.poll(() => parent(page, loose)).toBe(feedback);
  await expect.poll(() => writes(page)).toBe(before + 3);
  await undo.click();
  await expect.poll(() => parent(page, loose)).toBe(null);
  await expect.poll(() => writes(page)).toBe(before + 4);
});

test("R-28 G-02 Q-03 Q-04: the phone board outline opens as a sheet and offers Present", async ({
  browser,
  baseURL,
}, info) => {
  if (!baseURL) throw new Error("Missing demo base URL");
  const page = await browser.newPage({ ...phoneViewport, baseURL });
  try {
    const { feedback, loose } = await seed(page);
    await trigger(page).tap();
    await expect(outline(page).getByRole("searchbox", { name: "Search outline" })).toBeVisible();
    await expect(group(page, "Planning")).toBeVisible();
    await page.screenshot({ path: info.outputPath("outline-390.png"), animations: "disabled" });
    await group(page, "Outside sections")
      .getByRole("button", { name: /Move .*Loose note to frame/u })
      .tap();
    await outline(page).getByRole("menuitem", { name: "Feedback", exact: true }).tap();
    await expect.poll(() => parent(page, loose)).toBe(feedback);
    await expect(
      group(page, "Feedback").getByRole("button", { name: "Sticky note: Loose note", exact: true }),
    ).toBeVisible();
    await outline(page).getByRole("button", { name: "Present", exact: true }).tap();
    const present = page.getByRole("region", { name: "Present sections" });
    await expect(present.getByRole("status")).toContainText("Planning");
    await present.getByRole("button", { name: "Exit", exact: true }).tap();
    await expect(trigger(page)).toBeFocused();
  } finally {
    await page.close();
  }
});

test("R-28 G-19 hard rule 12: moving a frame carries its contents once", async ({ page }) => {
  const { feedback, planning, upper } = await seed(page);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const before = await writes(page);
  await page.evaluate((frame) => {
    window.__blancoTest?.execute("core.select.set", { ids: [frame] });
  }, planning);
  await page.locator("[data-blanco-stage]").focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(() => writes(page)).toBe(before + 1);
  await expect.poll(() => parent(page, upper)).toBe(planning);
  await trigger(page).click();
  await expect(row(page, "Sticky note: Upper note")).toHaveAccessibleDescription(/X 680, Y 150/u);
  const undo = page
    .getByRole("toolbar", { name: "History" })
    .getByRole("button", { name: "Undo", exact: true });
  await undo.click();
  await expect(row(page, "Sticky note: Upper note")).toHaveAccessibleDescription(/X 670, Y 150/u);
  await expect.poll(() => writes(page)).toBe(before + 2);

  await row(page, "Move Section: Planning to frame").click();
  await outline(page).getByRole("menuitem", { name: "Feedback", exact: true }).click();
  await expect.poll(() => parent(page, planning)).toBe(feedback);
  await expect.poll(() => parent(page, upper)).toBe(planning);
  await expect(row(page, "Section: Planning")).toHaveAccessibleDescription(/Frame: Feedback/u);
  await expect(row(page, "Sticky note: Upper note")).toHaveAccessibleDescription(/X 756, Y 416/u);
  await expect.poll(() => writes(page)).toBe(before + 3);
  await undo.click();
  await expect(row(page, "Section: Planning")).toHaveAccessibleDescription(/No frame/u);
  await expect(row(page, "Sticky note: Upper note")).toHaveAccessibleDescription(/X 670, Y 150/u);
  await expect.poll(() => writes(page)).toBe(before + 4);
});
