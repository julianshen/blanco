import { expect, test, type Page } from "@playwright/test";
import { color, type as typography } from "@blanco/theme";
import { PNG } from "pngjs";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

const state = (page: Page) =>
  page.evaluate(() => ({
    scene: window.__blancoTest!.snapshot(),
    camera: window.__blancoTest!.camera(),
  }));

async function openBlank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

/* N13: Enter in a section title commits the title instead of storing a trailing newline.
   Fails on 8bcbeb7: the newline is stored and the editor stays open. */
test("N13: Enter commits a section title without a trailing newline", async ({ page }) => {
  await openBlank(page);
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "More", exact: true })
    .click();
  await page
    .getByRole("menu", { name: "More tools" })
    .getByRole("menuitem", { name: "Section", exact: true })
    .click();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await state(page)).scene.nodes.length).toBe(1);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();
  await expect(editor).toHaveValue("Untitled section");
  expect(
    await editor.evaluate((element) => {
      const field = element as HTMLTextAreaElement;
      return [field.selectionStart, field.selectionEnd, field.value.length];
    }),
  ).toEqual([0, "Untitled section".length, "Untitled section".length]);
  await page.keyboard.type("Launch plan");
  // A newline can still reach the field (insertText, paste); Enter must strip it on commit.
  await page.keyboard.insertText("\n");
  await page.keyboard.press("Enter");
  await expect(editor).toBeHidden();
  await expect
    .poll(async () => (await state(page)).scene.nodes[0]!.texts["title"])
    .toBe("Launch plan");
});

test("TASK-131: Escape commits the default section title and one undo removes the section", async ({
  page,
}) => {
  await openBlank(page);
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "More", exact: true })
    .click();
  await page
    .getByRole("menu", { name: "More tools" })
    .getByRole("menuitem", { name: "Section", exact: true })
    .click();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await state(page)).scene.nodes.length).toBe(1);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  await expect
    .poll(async () => (await state(page)).scene.nodes[0]!.texts["title"])
    .toBe("Untitled section");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await state(page)).scene.nodes.length).toBe(0);
});

test("R-29 §3.3: editing preserves the painted frame title's text rectangle", async ({
  page,
}, info) => {
  await openBlank(page);
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "More", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Section", exact: true }).click();
  await page.keyboard.press("Enter");
  const field = page.getByRole("textbox", { name: "Edit text" });
  await expect(field).toBeFocused();
  const box = await field.boundingBox();
  if (!box) throw new Error("Missing title editor");
  await page.screenshot({ path: info.outputPath("desktop-section-title.png") });
  const style = typography.frameTitle;
  await expect(field).toHaveCSS("font-size", String(style.size) + "px");
  await expect(field).toHaveCSS("line-height", String(style.size * style.lineHeight) + "px");
  await expect(field).toHaveCSS("font-weight", String(style.weight));
  await field.press("End");
  const ink = color["action.primary"].slice(1);
  const target = [0, 2, 4].map((offset) => parseInt(ink.slice(offset, offset + 2), 16));
  // One screenshot samples the real textarea, the other samples the committed canvas glyphs.
  const bounds = async () => {
    const png = PNG.sync.read(await page.screenshot({ caret: "hide" }));
    const xs: number[] = [],
      ys: number[] = [];
    for (let y = Math.ceil(box.y) + 1; y < Math.floor(box.y + box.height) - 1; y++) {
      for (let x = Math.ceil(box.x); x < Math.floor(box.x + box.width); x++) {
        const i = (y * png.width + x) * 4;
        if (
          target.every((value, channel) => Math.abs(value - (png.data[i + channel] ?? 255)) < 24)
        ) {
          xs.push(x);
          ys.push(y);
        }
      }
    }
    if (!xs.length) return [];
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  };
  let editing: number[] = [];
  await expect
    .poll(async () => {
      editing = await bounds();
      return editing;
    })
    .toHaveLength(4);
  await field.press("Enter");
  await expect(field).toBeHidden();
  await expect
    .poll(async () => {
      const painted = await bounds();
      return painted.length
        ? Math.max(...painted.map((coord, i) => Math.abs(coord - (editing[i] ?? Infinity))))
        : Infinity;
    })
    .toBeLessThanOrEqual(1);
});

test.describe("390 px phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("R-29 §3.3: the rendered phone frame title keeps its screen font and line box", async ({
    page,
  }, info) => {
    await openBlank(page);
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Section", exact: true }).tap();
    await page.touchscreen.tap(195, 360);
    // Read the public Konva drawing tree. Absolute scale includes both the camera and the
    // title group's compensating transform, so this measures screen units.
    const dimensions = () =>
      page.evaluate(() => {
        interface DrawnTitle {
          text(): string;
          fontSize(): number;
          height(): number;
          getAbsoluteScale(): { y: number };
        }
        const { Konva } = window as Window & {
          Konva?: { stages: { find(selector: string): DrawnTitle[] }[] };
        };
        if (!Konva) return null;
        const title = Konva.stages
          .flatMap((stage) => stage.find("Text"))
          .find((item) => item.text() === "Untitled section");
        if (!title) return null;
        const scale = title.getAbsoluteScale().y;
        return [title.fontSize() * scale, title.height() * scale].map(
          (value) => Math.round(value * 100) / 100,
        );
      });
    await expect
      .poll(dimensions)
      .toEqual([
        typography.frameTitle.size,
        typography.frameTitle.size * typography.frameTitle.lineHeight,
      ]);
    await page.screenshot({ path: info.outputPath("phone-section-selected.png") });
  });
});
