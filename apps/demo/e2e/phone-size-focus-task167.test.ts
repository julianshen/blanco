import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";
import { projectNode } from "./camera-projection.config";
import { phoneViewport, saveState } from "./demo-example.config";

test.use(phoneViewport);

async function blankBoard(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await expect(saveState(page)).toHaveText("Saved locally");
}

test("R5-F TASK-167: phone Size opens without focusing an input; desktop still focuses X", async ({
  page,
}, testInfo) => {
  await blankBoard(page);

  await page.getByRole("button", { name: "Sticky", exact: true }).tap();
  await page.touchscreen.tap(195, 320);
  await page.keyboard.press("Escape");

  const stickyId = await page.evaluate(
    () => window.__blancoTest?.snapshot().nodes.find((n) => n.type === "core.sticky")?.id,
  );
  expect(stickyId).toBeTruthy();
  const stickyBox = await projectNode(page, stickyId!);
  await page.touchscreen.tap(stickyBox.centerX, stickyBox.centerY);

  const bar = page.getByRole("toolbar", { name: "Object actions" });
  await page.screenshot({
    path: testInfo.outputPath("phone-before-size-open.png"),
    animations: "disabled",
  });
  await bar.getByRole("button", { name: "Size", exact: true }).tap();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Position and size" })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("phone-size-open.png"),
    animations: "disabled",
  });

  const focus = await page.evaluate(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return null;
    const dialog = active.closest('[role="dialog"]');
    const tag = active.tagName.toLowerCase();
    return {
      inDialog: !!dialog,
      tag,
      role: active.getAttribute("role"),
      isContentEditable: active.isContentEditable,
    };
  });
  expect(focus).not.toBeNull();
  expect(focus!.inDialog).toBe(true);
  expect(focus!.tag).not.toBe("input");
  expect(focus!.tag).not.toBe("textarea");
  expect(focus!.isContentEditable).toBe(false);

  const widthInput = dialog.getByRole("spinbutton", { name: "W", exact: true });
  await widthInput.tap();
  await expect(widthInput).toBeFocused();
  await widthInput.fill("240");
  await widthInput.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(
        (id) => window.__blancoTest?.snapshot().nodes.find((n) => n.id === id)?.pose.w,
        stickyId!,
      ),
    )
    .toBe(240);
});

test("R5-F TASK-167: desktop Position and size still focuses X", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");

  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");

  await page
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details" })
    .click();
  const toggle = page.getByRole("button", { name: "Position and size" });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();

  await page.getByRole("button", { name: "Selection actions" }).click();
  await page.getByRole("menuitem", { name: "Position and size…" }).click();

  const xInput = page.getByRole("spinbutton", { name: "X", exact: true });
  await expect(xInput).toBeVisible();
  await expect(xInput).toBeFocused();
});
