import { navigationWorkspace } from "./navigation-workspace.config";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";
import { openExample, phoneViewport } from "./demo-example.config";

const outline = (page: Page) => page.getByRole("dialog", { name: "Board outline" });
const objectList = (page: Page) => page.getByRole("dialog", { name: "Sections" });
const presentation = (page: Page) => page.getByRole("region", { name: "Present sections" });

async function example(page: Page, phone = false) {
  await openExample(page, "Kanban task board", phone);
  await page.evaluate(() => {
    const hook = window.__blancoTest!;
    for (const [title, x, y] of [
      ["Review", 900, 660],
      ["Planning", 900, 200],
      ["Launch", 900, 1100],
    ] as const) {
      hook.execute("core.node.create", {
        type: "core.section",
        pose: { x, y, w: 280, h: 180, r: 0 },
        texts: { title },
      });
      if (title === "Planning") {
        const id = hook.selection()[0];
        if (id === undefined) throw new Error("Missing Planning section");
        hook.execute("core.group.enter", { id });
        hook.execute("core.node.create", {
          type: "core.sticky",
          pose: { x: 20, y: 54, w: 120, h: 80, r: 0 },
          texts: { body: "Review notes" },
        });
        hook.execute("core.group.exit", {});
      }
    }
    hook.execute("core.view.set", {
      camera: { zoom: 0.9, offsetX: 53, offsetY: -31 },
      selection: ["TR-41"],
    });
  });
}

async function view(page: Page) {
  return page.evaluate(() => ({
    camera: window.__blancoTest!.camera(),
    selection: window.__blancoTest!.selection(),
    scene: window.__blancoTest!.snapshot(),
  }));
}

async function frame(
  page: Page,
  x: number,
  y: number,
  width: number,
  height: number,
  navigation = false,
) {
  if (navigation) {
    await expect
      .poll(async () => {
        const area = await navigationWorkspace(page),
          c = (await view(page)).camera;
        return (
          Math.abs((x + width / 2) * c.zoom + c.offsetX - area.centerX) < 1 &&
          Math.abs((y + height / 2) * c.zoom + c.offsetY - area.centerY) < 1 &&
          c.zoom === 1 &&
          width <= area.width &&
          height <= area.height
        );
      })
      .toBe(true);
    return;
  }
  await expect
    .poll(async () => {
      return page.evaluate(
        ({ x, y, width, height }) => {
          const canvas = document.querySelector("[data-blanco-stage]");
          if (!canvas) return null;
          const bounds = canvas.getBoundingClientRect();
          const { zoom, offsetX, offsetY } = window.__blancoTest!.camera();
          return {
            centered:
              Math.abs((x + width / 2) * zoom + offsetX - bounds.width / 2) < 1 &&
              Math.abs((y + height / 2) * zoom + offsetY - bounds.height / 2) < 1,
            fits:
              width * zoom <= bounds.width &&
              height * zoom <= bounds.height &&
              Math.max((width * zoom) / bounds.width, (height * zoom) / bounds.height) > 0.7,
          };
        },
        { x, y, width, height },
      );
    })
    .toEqual({ centered: true, fits: true });
}

async function axe(page: Page, selector: string) {
  const { violations } = await new AxeBuilder({ page })
    .include(selector)
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(violations).toEqual([]);
}

test("TASK-85 E-06 Q-03: desktop grouped list, keyboard focus, jump and section playback", async ({
  page,
}, info) => {
  await example(page);
  const before = await view(page);
  await page.getByRole("button", { name: "Board outline" }).click();
  const list = outline(page);
  expect(
    await list
      .getByRole("group")
      .evaluateAll((groups) => groups.map((group) => group.getAttribute("aria-label"))),
  ).toEqual(["Planning", "Review", "Launch", "Outside sections"]);
  const planning = list.getByRole("group", { name: "Planning", exact: true });
  const jump = planning.getByRole("button", { name: "Section: Planning", exact: true });
  const row = planning.getByRole("button", { name: "Sticky note: Review notes", exact: true });
  await expect(row).toHaveAccessibleDescription(/X 920, Y 254.*Focus object/u);
  await expect(jump).toHaveAccessibleDescription(/X 900, Y 200.*Jump to section/u);
  await axe(page, ".blanco-sections-panel");
  await page.screenshot({ path: info.outputPath("desktop-sections.png"), animations: "disabled" });
  await jump.focus();
  await page.keyboard.press("ArrowDown");
  await expect(row).toBeFocused();
  await page.keyboard.press("Enter");
  await frame(page, 920, 254, 120, 96, true);
  const note = before.scene.nodes.find((node) => node.texts["body"] === "Review notes");
  if (!note) throw new Error("Missing Review notes");
  await expect.poll(async () => (await view(page)).selection).toEqual([note.id]);
  await expect(page.locator("[data-blanco-stage]")).toBeFocused();
  const sectionsButton = await page.getByRole("button", { name: "Board outline" }).boundingBox();
  const insertImage = await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "More", exact: true })
    .boundingBox();
  if (!sectionsButton || !insertImage) throw new Error("Desktop navigation controls were missing");
  expect(insertImage.y).toBeGreaterThanOrEqual(sectionsButton.y + sectionsButton.height);
  await page.getByRole("button", { name: "Back to outline" }).click();
  await list
    .getByRole("group", { name: "Review", exact: true })
    .getByRole("button", { name: "Section: Review", exact: true })
    .press("Enter");
  await frame(page, 900, 660, 280, 180, true);
  await page.getByRole("button", { name: "Back to outline" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  expect(await view(page)).toEqual(before);
  await page.getByRole("button", { name: "Board outline" }).click();
  await list.getByRole("button", { name: "Present", exact: true }).click();
  await expect(presentation(page).getByRole("status")).toHaveText("Section 1 of 3Planning");
  await frame(page, 900, 200, 280, 180);
  await axe(page, ".blanco-sections-present");
  await page.screenshot({ path: info.outputPath("desktop-present.png"), animations: "disabled" });
  await page.keyboard.press("ArrowRight");
  await expect(presentation(page).getByRole("status")).toContainText("Review");
  await frame(page, 900, 660, 280, 180);
  await page.keyboard.press("ArrowLeft");
  await expect(presentation(page).getByRole("status")).toContainText("Planning");
  await presentation(page).getByRole("button", { name: "Exit" }).click();
  expect(await view(page)).toEqual(before);
  await expect(page.getByRole("button", { name: "Board outline" })).toBeFocused();
});

test("TASK-85 arch p9: phone Next and Previous frame sections; deletion skips the active section", async ({
  browser,
  baseURL,
}, info) => {
  if (!baseURL) throw new Error("Playwright baseURL is required");
  const context = await browser.newContext({ ...phoneViewport, baseURL });
  const page = await context.newPage();
  try {
    await example(page, true);
    const before = await view(page);
    const priorSheet = page.getByRole("dialog", { name: /Offline route map/u });
    await expect(priorSheet).toBeVisible();
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Object list", exact: true }).tap();
    await expect(
      objectList(page).getByRole("group", { name: "Planning", exact: true }),
    ).toBeVisible();
    await axe(page, ".blanco-sections-panel");
    await page.screenshot({ path: info.outputPath("phone-sections.png"), animations: "disabled" });
    await objectList(page).getByRole("button", { name: "Present", exact: true }).tap();
    const next = presentation(page).getByRole("button", { name: "Next", exact: true });
    const nextBox = await next.boundingBox();
    expect(nextBox?.width).toBeGreaterThanOrEqual(44);
    expect(nextBox?.height).toBeGreaterThanOrEqual(44);
    await next.tap();
    await frame(page, 900, 660, 280, 180);
    await presentation(page).getByRole("button", { name: "Previous", exact: true }).tap();
    await frame(page, 900, 200, 280, 180);
    expect(await view(page)).toMatchObject({ scene: before.scene });
    await next.tap();
    await page.evaluate(() => {
      const hook = window.__blancoTest!;
      const deleted = hook.snapshot().nodes.find((node) => node.texts["title"] === "Review");
      if (!deleted) throw new Error("Missing Review section");
      hook.execute("core.node.delete", { ids: [deleted.id] });
    });
    const afterDeletion = (await view(page)).scene;
    await expect(presentation(page).getByRole("status")).toContainText("Section 2 of 2");
    await expect(presentation(page).getByRole("status")).toContainText("Launch");
    await frame(page, 900, 1100, 280, 180);
    await axe(page, ".blanco-sections-present");
    await page.screenshot({ path: info.outputPath("phone-present.png"), animations: "disabled" });
    await presentation(page).getByRole("button", { name: "Exit" }).tap();
    expect(await view(page)).toEqual({ ...before, scene: afterDeletion });
    await expect(priorSheet.getByRole("heading", { level: 2 })).toBeFocused();
  } finally {
    await context.close();
  }
});

test("TASK-85: desktop Search opens below the board file controls", async ({ page }, info) => {
  await openExample(page, "Kanban task board");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const files = await page.locator("header.blanco-header").boundingBox();
  const search = page.getByRole("dialog", { name: "Search board" });
  const popover = await search.boundingBox();
  if (!files || !popover) throw new Error("Header controls or Search were missing");
  expect(popover.y).toBeGreaterThanOrEqual(files.y + files.height);
  await search.getByRole("combobox").fill("walking");
  await page.screenshot({ path: info.outputPath("desktop-search.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(page.getByRole("group", { name: "Export format" })).toBeVisible();
  await expect
    .poll(async () => {
      const expanded = await page.getByRole("region", { name: "Board files" }).boundingBox();
      const moved = await search.boundingBox();
      return expanded && moved ? moved.y >= expanded.y + expanded.height : false;
    })
    .toBe(true);
});
