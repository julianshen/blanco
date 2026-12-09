import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

const chinese = "走路時間";

async function blankBoard(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("heading", { name: "Untitled board" })).toBeVisible();
}

test("R-27, product p7: the desktop inspector floats, closes, and hides with no selection", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await blankBoard(page);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector).toHaveCount(0);

  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details" })
    .click();
  await expect(inspector).toBeVisible();
  const box = await inspector.boundingBox();
  expect(box?.width).toBe(320);
  expect(box ? box.x + box.width : 0).toBeLessThan(1100);
  expect(box?.y ?? 0).toBeGreaterThan(48);
  const style = await inspector.evaluate((element) => {
    const computed = getComputedStyle(element);
    return {
      radius: computed.borderRadius,
      shadow: computed.boxShadow,
      background: computed.backgroundColor,
    };
  });
  expect(style.radius).toBe("12px");
  expect(style.shadow).not.toBe("none");
  expect(style.background).toBe("rgb(255, 255, 255)");
  await expect(inspector.getByRole("button", { name: "Close inspector" })).toBeVisible();
  await expect(inspector.getByText("Sticky note", { exact: true })).toBeVisible();
  await expect(inspector).not.toContainText(/[0-9a-f]{8}-[0-9a-f]{4}/);

  await inspector.getByRole("button", { name: "Close inspector" }).click();
  await expect(inspector).toHaveCount(0);
});

test("R-27, product p7: a plugin key is shown before the object name, never the internal id", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.goto("/");
  await page.getByRole("button", { name: /Kanban task board/ }).click();
  await page.getByRole("button", { name: "TR-46 Walking time" }).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector).toContainText("TR-46 · Walking time");
  await expect(inspector).not.toContainText(/[0-9a-f]{8}-[0-9a-f]{4}/);
});

test("R-27, product p7: Position and size is collapsed and commits after opening", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await blankBoard(page);
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details" })
    .click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const toggle = inspector.getByRole("button", { name: "Position and size" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(inspector.getByLabel("X", { exact: true })).toHaveCount(0);

  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const x = inspector.getByLabel("X", { exact: true });
  await expect(x).toBeVisible();
  await x.fill("321");
  await inspector.getByRole("button", { name: "Apply", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const node = window.__blancoTest
          ?.snapshot()
          .nodes.find((item) => item.type === "core.sticky");
        return node?.pose.x;
      }),
    )
    .toBe(321);

  await toggle.focus();
  await page.keyboard.press(" ");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});

test("R-27, product p8: the phone tool bar keeps labels and 44 px targets", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blankBoard(page);
  const toolbar = page.getByRole("toolbar", { name: "Phone tools" });
  for (const label of ["Select", "Sticky", "More"]) {
    const button = toolbar.getByRole("button", { name: label, exact: true });
    await expect(button).toContainText(label);
    const box = await button.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }

  await toolbar.getByRole("button", { name: "More", exact: true }).click();
  await page
    .getByRole("dialog", { name: "More tools" })
    .getByRole("button", { name: "Hand", exact: true })
    .click();
  const pan = toolbar.getByRole("button", { name: "Pan", exact: true });
  await expect(pan).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => pan.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe("rgb(238, 233, 255)");

  await page.setViewportSize({ width: 360, height: 640 });
  for (const label of ["Pan", "Sticky", "More"]) {
    const button = toolbar.getByRole("button", { name: label, exact: true });
    await expect(button).toContainText(label);
    const box = await button.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});

test("Q-05, product p8: Done stays visible at 360 px, full height and 200% text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await blankBoard(page);
  await page
    .getByRole("toolbar", { name: "Phone tools" })
    .getByRole("button", {
      name: "Sticky",
      exact: true,
    })
    .click();
  await page.mouse.click(180, 200);
  const sheet = page.getByRole("dialog");
  await expect(sheet).toHaveAttribute("data-height", "full");
  await page.addStyleTag({
    content:
      "html { font-size: 200%; } .blanco-phone-sheet :is(button, label, input, textarea) { font-size: 2em; }",
  });
  const done = sheet.getByRole("button", { name: "Done" });
  await expect(done).toBeVisible();
  await expect
    .poll(async () => {
      const box = await done.boundingBox();
      return box ? box.y >= 0 && box.y + box.height <= 640 : false;
    })
    .toBe(true);
});

test("R-27, product p7: a Chinese object name still renders in the inspector", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await blankBoard(page);
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details" })
    .click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByLabel("body").fill(chinese);
  await expect
    .poll(() =>
      page.evaluate(async (text) => {
        await document.fonts.load('14px "Noto Sans TC"', text);
        return document.fonts.check('14px "Noto Sans TC"', text);
      }, chinese),
    )
    .toBe(true);
});
