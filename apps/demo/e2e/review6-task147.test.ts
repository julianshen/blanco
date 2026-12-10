import { expect, test } from "@playwright/test";
import { projectNode, waitForCameraSettled } from "./camera-projection.config";
import { phoneViewport, saveState } from "./demo-example.config";

for (const phone of [false, true]) {
  test.describe(phone ? "phone" : "desktop", () => {
    test.use(
      phone
        ? { ...phoneViewport, hasTouch: true, isMobile: true }
        : { viewport: { width: 1440, height: 900 } },
    );

    test("Move to frame reveals an oversized member without shrinking it", async ({
      page,
    }, info) => {
      await page.goto("/");
      await page.getByRole("button", { name: "Blank board" }).click();
      await expect(saveState(page)).toHaveText("Saved locally");
      const { frame, member } = await page.evaluate(() => {
        const board = window.__blancoTest!;
        board.execute("core.node.create", {
          type: "core.section",
          exact: true,
          pose: { x: 2600, y: 1500, w: 500, h: 1800, r: 0 },
          texts: { title: "Destination" },
        });
        const frame = board.selection()[0]!;
        board.execute("core.node.create", {
          type: "core.rect",
          exact: true,
          pose: { x: 90, y: 150, w: 180, h: 1500, r: 0 },
        });
        const member = board.selection()[0]!;
        board.execute("core.view.set", {
          camera: { zoom: 1, offsetX: 0, offsetY: 0 },
          selection: [member],
        });
        return { frame, member };
      });
      if (phone) {
        await page.getByRole("button", { name: "Move to frame", exact: true }).tap();
        await page
          .getByRole("dialog", { name: "Move to frame" })
          .getByRole("button", { name: "Destination" })
          .tap();
      } else {
        await page.getByRole("button", { name: "Selection actions" }).click();
        await page.getByRole("menuitem", { name: "Destination" }).click();
      }
      await expect
        .poll(() =>
          page.evaluate(
            (id) => window.__blancoTest!.snapshot().nodes.find((n) => n.id === id)?.parentId,
            member,
          ),
        )
        .toBe(frame);
      await expect
        .poll(async () => {
          const b = await projectNode(page, member);
          return b.x >= b.stage.x && b.x + b.width <= b.stage.x + b.stage.width;
        })
        .toBe(true);
      await waitForCameraSettled(page);
      await page.screenshot({ path: info.outputPath("oversized-reveal.png") });
      expect(await page.evaluate(() => window.__blancoTest!.camera().zoom)).toBe(1);
      const box = await projectNode(page, member);
      const header = await page.locator("header.blanco-header").boundingBox();
      expect(box.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1);
      expect(box.y).toBeLessThan(box.stage.height / 2);
    });
  });
}
