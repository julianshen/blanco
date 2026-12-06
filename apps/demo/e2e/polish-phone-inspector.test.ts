import { test, expect } from "@playwright/test";
import { openExample, phoneViewport } from "./demo-example.config";
import type {} from "../src/index";

test.use(phoneViewport);
test("R-29 §5: tapping a core object selects it with a 52 px action bar; Edit opens the full sheet", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 80, y: 180, w: 160, h: 160, r: 0 },
      texts: { body: "Compact" },
    });
  });
  await page.touchscreen.tap(145, 230);
  const actions = page.getByRole("toolbar", { name: "Object actions" });
  await expect(actions).toBeVisible();
  await page.screenshot({ path: info.outputPath("core-tap.png") });
  await expect(actions.getByRole("button", { name: "More selection actions" })).toHaveText(
    "Actions",
    { timeout: 2000 },
  );
  await expect(page.locator(".blanco-phone-sheet")).toHaveCount(0, { timeout: 2000 });
  expect((await actions.boundingBox())?.height).toBe(52);
  await actions.getByRole("button", { name: "Edit", exact: true }).tap();
  await expect(page.locator(".blanco-phone-sheet")).toHaveAttribute("data-height", "full");
});
test("R-29 §9.2: card tap peeks; closing suppresses the next card until Details", async ({
  page,
}, info) => {
  await openExample(page, "Kanban task board", true);
  await page.getByRole("button", { name: "TR-46 Walking time", exact: true }).tap();
  const sheet = page.locator(".blanco-phone-sheet");
  await page.screenshot({ path: info.outputPath("card-tap.png") });
  await expect(sheet).toHaveAttribute("data-height", "peek", { timeout: 2000 });
  await expect(sheet.getByRole("textbox", { name: "Title", exact: true })).toBeHidden();
  await sheet.getByRole("button", { name: "Close inspector", exact: true }).tap();
  await page.getByRole("button", { name: "TR-41 Offline route map", exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await page
    .getByRole("toolbar", { name: "Object actions" })
    .getByRole("button", { name: "Details" })
    .tap();
  await expect(sheet).toHaveAttribute("data-height", "full");
  await expect(sheet.getByRole("textbox", { name: "Title", exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Done", exact: true }).tap();
  await page.getByRole("button", { name: "TR-46 Walking time", exact: true }).tap();
  await expect(sheet).toHaveAttribute("data-height", "peek");
});
