import { expect, test } from "@playwright/test";
import { color } from "@blanco/theme";
import { phoneViewport } from "./demo-example.config";

test.use(phoneViewport);

test("phone controls use the board action colour for native tap feedback", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  const ink = color["action.primary"];
  const rgb = [1, 3, 5]
    .map((offset) => Number.parseInt(ink.slice(offset, offset + 2), 16))
    .join(", ");
  const highlight = `rgba(${rgb}, 0.2)`;
  const more = page
    .getByRole("toolbar", { name: "Phone tools" })
    .getByRole("button", { name: "More", exact: true });
  await expect(more).toHaveCSS("-webkit-tap-highlight-color", highlight);
  await more.tap();
  const multiple = page
    .getByRole("dialog", { name: "More tools" })
    .getByRole("button", { name: "Select multiple" });
  await expect(multiple).toHaveCSS("-webkit-tap-highlight-color", highlight);
  await multiple.tap();
  await expect(
    page.getByRole("toolbar", { name: "Selection tools" }).getByRole("button", { name: "Done" }),
  ).toHaveCSS("-webkit-tap-highlight-color", highlight);
});
