import { expect, test } from "@playwright/test";
import type {} from "../src/index";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

/* R-28 TASK-124a item 7: the phone dock cells and More tools tiles are borderless, and
   every target stays at least 44 px (Q-02). Checked on computed styles in the browser. */
test("R-28 item 7: phone dock buttons and More tools tiles have no border and 44 px targets", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  const toolbar = page.getByRole("toolbar", { name: "Phone tools" });
  await expect(toolbar).toBeVisible();

  const borders = (locator: ReturnType<typeof page.locator>) =>
    locator.evaluateAll((elements) =>
      elements.map((element) => {
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        return {
          top: style.borderTopWidth,
          right: style.borderRightWidth,
          bottom: style.borderBottomWidth,
          left: style.borderLeftWidth,
          height: box.height,
        };
      }),
    );

  const dockButtons = page.locator(".blanco-phone .blanco-phone-dock > button");
  await expect(dockButtons).not.toHaveCount(0);
  for (const border of await borders(dockButtons)) {
    expect(border.top).toBe("0px");
    expect(border.right).toBe("0px");
    expect(border.bottom).toBe("0px");
    expect(border.left).toBe("0px");
    expect(border.height).toBeGreaterThanOrEqual(44);
  }

  await toolbar.getByRole("button", { name: "More", exact: true }).tap();
  const sheet = page.getByRole("dialog", { name: "More tools" });
  await expect(sheet).toBeVisible();
  const tiles = sheet.locator(".blanco-phone-tool");
  expect(await tiles.count()).toBeGreaterThan(0);
  for (const border of await borders(tiles)) {
    expect(border.top).toBe("0px");
    expect(border.right).toBe("0px");
    expect(border.bottom).toBe("0px");
    expect(border.left).toBe("0px");
    expect(border.height).toBeGreaterThanOrEqual(44);
  }
});
