import { size } from "@blanco/theme";
import { expect, test } from "@playwright/test";

for (const { width, hasTouch, target } of [
  { width: 1100, hasTouch: false, target: size["target.desktop"] },
  { width: 1023, hasTouch: false, target: size["target.min"] },
  { width: 1100, hasTouch: true, target: size["target.min"] },
]) {
  const pointer = hasTouch ? "coarse" : "fine";
  test.describe(`${String(width)} px with a ${pointer} pointer`, () => {
    test.use({ viewport: { width, height: 760 }, hasTouch });

    test("Q-02, hard rule 12, R-27: tool rail icon targets match the pointer and viewport", async ({
      page,
    }) => {
      await page.goto("/");
      await page.getByRole("button", { name: "Blank board" }).click();

      const rail = page.getByRole("toolbar", { name: "Board tools" });
      await expect(rail.getByRole("button", { name: "Shapes", exact: true })).toBeVisible();
      expect(await page.evaluate((kind) => matchMedia(`(pointer: ${kind})`).matches, pointer)).toBe(
        true,
      );

      for (const button of await rail.getByRole("button").all()) {
        expect(
          await button.boundingBox(),
          (await button.getAttribute("aria-label")) ?? undefined,
        ).toMatchObject({ width: target, height: target });
      }
    });
  });
}
