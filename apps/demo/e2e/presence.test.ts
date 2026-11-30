import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type {} from "./presence-page";

test("C-07: real shared sessions show remote overlays and clear them on close without changing exports", async ({
  page,
}) => {
  await page.goto("/e2e/presence.html");
  const alice = page.getByRole("region", { name: "Alice view" });
  const bob = page.getByRole("region", { name: "Bob view" });
  const remoteAvatar = bob.getByRole("button", { name: "Alice" });
  await expect(remoteAvatar).toBeVisible();
  const exportBoard = () => page.evaluate(() => window.__presenceProbe?.());
  const before = await exportBoard();
  expect(before?.png.length).toBeGreaterThan(0);
  const overlay = bob.locator(".konvajs-content canvas").last();
  const pixels = () =>
    overlay.evaluate((el: HTMLCanvasElement) => {
      const data = el.getContext("2d")?.getImageData(0, 0, el.width, el.height).data;
      return data ? data.filter((v, i) => i % 4 === 3 && v > 0).length : 0;
    });
  await expect.poll(pixels).toBe(0);
  const source = alice.getByRole("region", { name: "Whiteboard" });
  await source.click({ position: { x: 40, y: 40 } });
  // This point is beyond the card in the destination view. It proves cursor pixels were painted.
  await source.hover({ position: { x: 150, y: 40 } });
  const cursorPixels = () =>
    overlay.evaluate((el: HTMLCanvasElement) =>
      el
        .getContext("2d")
        ?.getImageData(145, 35, 40, 45)
        .data.some((value, i) => i % 4 === 3 && value > 0),
    );
  await expect.poll(cursorPixels).toBe(true);
  await page.getByRole("button", { name: "Join Yuki" }).hover();
  // Leaving Alice's canvas removes the cursor. The selection outline remains visible.
  await expect.poll(cursorPixels).toBe(false);
  expect(await pixels()).toBeGreaterThan(10);
  expect(await exportBoard()).toEqual(before);
  await page.getByRole("button", { name: "Close Alice" }).click();
  await expect(remoteAvatar).toHaveCount(0);
  await expect.poll(pixels).toBe(0);
});

test("Q-02: a 390px header with two live avatars meets 44px targets and passes axe", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/e2e/presence.html");
  await page.getByRole("button", { name: "Join Yuki" }).click();
  const bob = page.getByRole("region", { name: "Bob view" });
  for (const name of ["Alice", "Yuki"]) {
    const avatar = bob.getByRole("button", { name });
    await expect(avatar).toBeVisible();
    const bounds = await avatar.boundingBox();
    expect(bounds?.width).toBeGreaterThanOrEqual(44);
    expect(bounds?.height).toBeGreaterThanOrEqual(44);
  }
  const scan = await new AxeBuilder({ page })
    .include("header")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(scan.violations).toEqual([]);
});

test("E-01: Follow aligns different viewport sizes and manual pan or Escape releases the camera", async ({
  page,
}) => {
  await page.goto("/e2e/presence.html");
  const alice = page.getByRole("region", { name: "Alice view" });
  const bob = page.getByRole("region", { name: "Bob view" });
  const view = (which: typeof alice) =>
    which.evaluate((area) => {
      const camera = area.querySelector("[data-presence-camera]")?.textContent;
      const canvas = area.querySelector("[data-blanco-stage]");
      if (!camera || !canvas) throw new Error("Missing camera probe");
      const { offsetX, offsetY, zoom } = JSON.parse(camera) as {
        offsetX: number;
        offsetY: number;
        zoom: number;
      };
      return {
        x: (canvas.clientWidth / 2 - offsetX) / zoom,
        y: (canvas.clientHeight / 2 - offsetY) / zoom,
        zoom,
      };
    });
  const follow = async (): Promise<void> => {
    await bob.getByRole("button", { name: "Alice", exact: true }).click();
    await bob.getByRole("button", { name: "Follow", exact: true }).click();
    await expect(bob.getByText("Following Alice")).toBeVisible();
  };
  await follow();
  await expect.poll(() => view(bob)).toEqual(await view(alice));
  await alice.getByRole("button", { name: "Pan view" }).click();
  await expect.poll(() => view(bob)).toEqual(await view(alice));
  await bob.getByRole("button", { name: "Pan view" }).click();
  await expect(bob.getByText("Following Alice")).toHaveCount(0);
  expect(await view(bob)).not.toEqual(await view(alice));
  await follow();
  await bob.getByRole("button", { name: "Pan view" }).press("Escape");
  await expect(bob.getByText("Following Alice")).toHaveCount(0);
});
