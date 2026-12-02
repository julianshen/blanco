import { expect, test } from "@playwright/test";
import { color, size } from "@blanco/theme";
import type {} from "../src/index";

test("R-28 G-14: sticky grows while editing without changing its width, fill, or saved pose", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("button", { name: "Board outline", exact: true })).toBeVisible();
  const starting = await page.evaluate(() => {
    const hook = window.__blancoTest;
    if (!hook) throw new Error("Missing demo board");
    hook.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 330, y: 135 },
      props: { color: "green" },
    });
    return hook.snapshot().nodes[0];
  });
  if (!starting) throw new Error("Missing sticky note");
  expect(starting.pose).toMatchObject({ w: size["sticky.size"], h: size["sticky.size"] });
  await page.mouse.dblclick(starting.pose.x + 20, starting.pose.y + 20);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeFocused();
  const padding = `${String(size["sticky.padding"])}px`;
  await expect(editor).toHaveCSS("padding-top", padding);
  const channels = color["sticky.green"].match(/[a-f\d]{2}/giu)?.map((byte) => parseInt(byte, 16));
  await expect(editor).toHaveCSS("background-color", `rgb(${channels?.join(", ") ?? ""})`);
  const start = await editor.boundingBox();
  if (!start) throw new Error("Missing sticky editor dimensions");
  const body =
    "Start with what we heard. Then write three questions for the next interview, including one that checks whether we have understood the context.";
  await editor.fill(body);
  await expect
    .poll(async () => (await editor.boundingBox())?.height ?? 0)
    .toBeGreaterThan(start.height);
  const grown = await editor.boundingBox();
  expect(grown?.width).toBe(start.width);
  expect(grown?.y).toBe(start.y);
  await editor.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const saved = await page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]);
  expect(saved).toMatchObject({ pose: starting.pose, props: { color: "green" }, texts: { body } });
  await page.screenshot({ path: info.outputPath("sticky-long-text-1100.png") });
});
