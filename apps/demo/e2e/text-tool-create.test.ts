import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

async function openBlank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

interface State {
  readonly scene: {
    readonly nodes: readonly {
      readonly id: string;
      readonly type: string;
      readonly pose: {
        readonly x: number;
        readonly y: number;
        readonly w: number;
        readonly h: number;
      };
      readonly texts: Readonly<Record<string, string>>;
    }[];
  };
  readonly camera: { zoom: number; offsetX: number; offsetY: number };
  readonly selection: readonly string[];
  readonly writes: number;
}

const state = (page: Page): Promise<State> =>
  page.evaluate(() => ({
    scene: window.__blancoTest!.snapshot(),
    camera: window.__blancoTest!.camera(),
    selection: [...window.__blancoTest!.selection()],
    writes: window.__blancoTest!.writes(),
  }));

const toScreen = (
  camera: { zoom: number; offsetX: number; offsetY: number },
  world: { readonly x: number; readonly y: number },
): { x: number; y: number } => ({
  x: world.x * camera.zoom + camera.offsetX,
  y: world.y * camera.zoom + camera.offsetY,
});

const chooseTextTool = async (page: Page): Promise<void> => {
  await page
    .getByRole("toolbar", { name: "Board tools" })
    .getByRole("button", { name: "Text", exact: true })
    .click();
  await expect(
    page
      .getByRole("toolbar", { name: "Board tools" })
      .getByRole("button", { name: "Text", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
};

/* G-17, guide p6: the desktop Text tool places a text block with the caret ready, drag sets the
   wrapping width, Enter re-opens a selected block, and the tool returns to Select after the
   commit (single use). Fails on 5245901: a click with the Text tool creates nothing. */
test("G-17: the Text tool creates on click, keeps Enter, and returns to Select", async ({
  page,
}) => {
  await openBlank(page);
  await chooseTextTool(page);
  await page.mouse.click(700, 450);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();
  await page.keyboard.type("Hello board");
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  const created = await page.evaluate(() =>
    window.__blancoTest!.snapshot().nodes.find(({ type }) => type === "core.text"),
  );
  expect(created?.texts["body"]).toBe("Hello board");
  expect(created!.pose.w).toBeLessThan(130);
  expect(created!.pose.w).toBeGreaterThan(55);
  expect(created!.pose.h).toBeLessThan(40);
  expect(created?.pose.x).toBeCloseTo(700 - 120, 6);
  expect(created?.pose.y).toBeCloseTo(450 - 24, 6);
  await expect(
    page
      .getByRole("toolbar", { name: "Board tools" })
      .getByRole("button", { name: "Text", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(
    page
      .getByRole("toolbar", { name: "Board tools" })
      .getByRole("button", { name: "Select", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");

  await page.screenshot({ path: test.info().outputPath(`K13-text.png`) });
  // Enter on the selected text block edits it again.
  await page.keyboard.press("Enter");
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
});

test("G-17: dragging with the Text tool sets the wrapping width", async ({ page }) => {
  await openBlank(page);
  await chooseTextTool(page);
  await page.mouse.move(600, 400);
  await page.mouse.down();
  await page.mouse.move(900, 460, { steps: 6 });
  await page.mouse.up();
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeVisible();
  await page.keyboard.type("Wrapped");
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  const created = await page.evaluate(() =>
    window.__blancoTest!.snapshot().nodes.find(({ type }) => type === "core.text"),
  );
  expect(created?.pose.x).toBe(600);
  expect(created?.pose.y).toBe(400);
  expect(created?.pose.w).toBeCloseTo(300, 6);
  expect(created?.pose.h).toBeCloseTo(60, 6);
  expect(created?.texts["body"]).toBe("Wrapped");
});

test("G-17, hard rule 7: Escape during IME composition stays with the text", async ({ page }) => {
  await openBlank(page);
  await chooseTextTool(page);
  await page.mouse.click(700, 450);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeVisible();
  await editor.evaluate((element) => {
    element.dispatchEvent(new CompositionEvent("compositionstart", { data: "" }));
  });
  await editor.fill("雨天の案");
  await page.keyboard.press("Escape");
  await expect(editor).toBeVisible();
  await expect(
    page
      .getByRole("toolbar", { name: "Board tools" })
      .getByRole("button", { name: "Text", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await editor.evaluate((element) => {
    element.dispatchEvent(new CompositionEvent("compositionend", { data: "雨天の案" }));
  });
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  const created = await page.evaluate(() =>
    window.__blancoTest!.snapshot().nodes.find(({ type }) => type === "core.text"),
  );
  expect(created?.texts["body"]).toBe("雨天の案");
});

test("G-17: clicking an existing object with the Text tool edits it", async ({ page }) => {
  await openBlank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 500, y: 350, w: 160, h: 160, r: 0 },
      texts: { body: "Existing note" },
    });
  });
  await expect.poll(async () => (await state(page)).scene.nodes.length).toBe(1);
  await chooseTextTool(page);
  const camera = (await state(page)).camera;
  const at = toScreen(camera, { x: 580, y: 430 });
  await page.mouse.click(at.x, at.y);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeVisible();
  await expect(editor).toHaveValue("Existing note");
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
});

test("K13: a long click-created text block wraps at the maximum width and grows taller", async ({
  page,
}) => {
  await openBlank(page);
  await chooseTextTool(page);
  await page.mouse.click(700, 450);
  await page.keyboard.type("Plan the next sprint together. ".repeat(5));
  await page.keyboard.press("Escape");
  const text = (await state(page)).scene.nodes.find((n) => n.type === "core.text")!;
  expect(text.pose.w).toBeLessThanOrEqual(240);
  expect(text.pose.h).toBeGreaterThan(80);
});
