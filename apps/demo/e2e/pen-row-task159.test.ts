import { expect, test, type Page } from "@playwright/test";
import { size } from "@blanco/theme";

const dock = (page: Page) => page.getByRole("toolbar", { name: "Board tools" });
const pen = (page: Page) => dock(page).getByRole("button", { name: "Pen", exact: true });
const options = (page: Page) => page.getByRole("region", { name: "Pen options" });
const presets = ["Thin", "Medium", "Thick"];

async function blank(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

test.use({ viewport: { width: 1440, height: 900 } });

test("TASK-159: pen presets show a group label and a visible label on each chip", async ({
  page,
}, info) => {
  await blank(page);
  await pen(page).click();
  const row = options(page);
  await expect(row.getByText("Presets", { exact: true })).toBeVisible();
  for (const [i, label] of presets.entries()) {
    const chip = row.getByRole("button", { name: new RegExp("Preset " + String(i + 1)) });
    await expect(chip).toBeVisible();
    await expect(chip).toContainText(label);
    await expect(chip).toHaveAccessibleName(new RegExp(`^Preset ${String(i + 1)}: .*${label}`));
  }
  await page.screenshot({ path: info.outputPath("pen-row-open.png") });
});

test("TASK-159: editing the current style updates the active preset and keeps it pressed", async ({
  page,
}, info) => {
  await blank(page);
  await pen(page).click();
  const second = options(page).getByRole("button", { name: /Preset 2/ });
  await second.click();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(second).toContainText("Medium · Red");
  await expect(second).toHaveAccessibleName("Preset 2: Medium · Red");
  await options(page).getByRole("button", { name: "Pen style" }).click();
  const dialog = page.getByRole("dialog", { name: "Pen style options" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Thick", exact: true }).click();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(second).toContainText("Thick · Red");
  await expect(second).toHaveAccessibleName("Preset 2: Thick · Red");
  await expect(options(page).getByRole("button", { name: /Preset 1/ })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(options(page).getByRole("button", { name: /Preset 3/ })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.reload();
  await page.getByRole("button", { name: "Pen", exact: true }).click();
  const after = options(page).getByRole("button", { name: /Preset 2/ });
  await expect(after).toHaveAttribute("aria-pressed", "true");
  await expect(after).toContainText("Thick · Red");
  await expect(after).toHaveAccessibleName("Preset 2: Thick · Red");
  await page.screenshot({ path: info.outputPath("pen-row-edited.png") });
});

for (const tool of ["Pen", "Highlighter"] as const)
  test(`TASK-159: opening the ${tool.toLowerCase()} row does not move the other toolbar buttons`, async ({
    page,
  }) => {
    await blank(page);
    const names = [
      "Select",
      "Sticky note",
      "Text",
      "Shapes",
      tool === "Pen" ? "Highlighter" : "Pen",
      "Eraser",
      "Connector",
      "More",
    ];
    const before = await Promise.all(
      names.map(async (name) => {
        const box = await dock(page).getByRole("button", { name, exact: true }).boundingBox();
        if (!box) throw new Error("Missing " + name);
        return box;
      }),
    );
    await dock(page).getByRole("button", { name: tool, exact: true }).click();
    const row =
      tool === "Pen" ? options(page) : page.getByRole("group", { name: "Highlighter colour" });
    await expect(row).toBeVisible();
    for (const [i, name] of names.entries()) {
      const box = await dock(page).getByRole("button", { name, exact: true }).boundingBox();
      if (!box) throw new Error("Missing " + name);
      expect(box.x).toBeCloseTo(before[i]!.x, 1);
      expect(box.y).toBeCloseTo(before[i]!.y, 1);
      expect(box.height).toBeCloseTo(before[i]!.height, 1);
      expect(box.width).toBeCloseTo(before[i]!.width, 1);
    }
  });

test("TASK-159: Esc closes the pen style popover but keeps the pen tool", async ({
  page,
}, info) => {
  await blank(page);
  await pen(page).click();
  const style = options(page).getByRole("button", { name: "Pen style" });
  await expect(style).toHaveAttribute("aria-haspopup", "dialog");
  await style.click();
  await expect(page.getByRole("dialog", { name: "Pen style options" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("pen-style-open.png") });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Pen style options" })).toHaveCount(0);
  await expect(pen(page)).toHaveAttribute("aria-pressed", "true");
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("TASK-159: phone presets are labelled, at least 44 px and 4 px apart", async ({
    page,
  }, info) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).click();
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Pen", exact: true }).tap();
    const row = page.getByRole("toolbar", { name: "Pen tools" });
    const boxes = [];
    for (const [i, label] of ["Ink", "Red", "Blue"].entries()) {
      const chip = row.getByRole("button", { name: new RegExp("Preset " + String(i + 1)) });
      await expect(chip).toBeVisible();
      await expect(chip).toContainText(label);
      const box = await chip.boundingBox();
      if (!box) throw new Error("Missing preset " + String(i + 1));
      expect(box.width).toBeGreaterThanOrEqual(size["target.min"]);
      expect(box.height).toBeGreaterThanOrEqual(size["target.min"]);
      boxes.push(box);
    }
    for (let i = 1; i < boxes.length; i++)
      expect(boxes[i]!.x - (boxes[i - 1]!.x + boxes[i - 1]!.width)).toBeGreaterThanOrEqual(4);
    const label = await row.getByRole("status").boundingBox();
    if (!label) throw new Error("Missing pen status");
    expect(Math.abs(label.y - boxes[0]!.y)).toBeLessThan(1);
    await page.screenshot({ path: info.outputPath("phone-pen-row.png") });
  });
});
