import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const state = (page: Page) =>
  page.evaluate(() => ({
    scene: window.__blancoTest!.snapshot(),
    camera: window.__blancoTest!.camera(),
  }));

async function openBlank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await expect.poll(() => page.evaluate(() => Boolean(window.__blancoTest))).toBe(true);
}

/* M10: Fit stays visible and at least 44 × 44 px while something is selected (hard rule 12).
   Fails on 256b871: the selection bar hides the Fit control entirely. */
test("M10: the phone Fit control stays 44 px tall while a sticky is selected", async ({ page }) => {
  await openBlank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 100, y: 300, w: 160, h: 160, r: 0 },
    });
  });
  await page.touchscreen.tap(180, 380);
  const sheet = page.getByRole("dialog", { name: /Sticky/u });
  await expect(sheet).toBeHidden();
  const fit = page.getByRole("button", { name: "Fit", exact: true });
  const checkFit = async () => {
    await expect(fit).toBeVisible();
    const box = await fit.boundingBox();
    if (!box) throw new Error("Missing Fit button");
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await expect
      .poll(() =>
        fit.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }),
      )
      .toBe(true);
  };
  await checkFit();
  await page.getByRole("button", { name: "Edit", exact: true }).tap();
  await sheet.getByRole("button", { name: "Done" }).tap();
  await expect(sheet).toBeHidden();
  await checkFit();
});

/* M10: after Move to frame the camera keeps the moved object visible. Fails on 256b871: the
   camera does not follow, so the object lands outside the view. */
test("M10: phone Move to frame keeps the moved object visible", async ({ page }) => {
  await openBlank(page);
  await page.evaluate(() => {
    const t = window.__blancoTest!;
    t.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 100, y: 300, w: 160, h: 160, r: 0 },
    });
    t.execute("core.node.create", {
      type: "core.section",
      pose: { x: 2600, y: 1500, w: 480, h: 320, r: 0 },
      texts: { title: "Actions" },
    });
  });
  const camera = (await state(page)).camera;
  const stickySeed = (await state(page)).scene.nodes.find(({ type }) => type === "core.sticky")!;
  await page.touchscreen.tap(
    (stickySeed.pose.x + stickySeed.pose.w / 2) * camera.zoom + camera.offsetX,
    (stickySeed.pose.y + stickySeed.pose.h / 2) * camera.zoom + camera.offsetY,
  );
  const sheet = page.getByRole("dialog", { name: /Sticky/u });
  await page.getByRole("button", { name: "Edit", exact: true }).tap();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Done" }).tap();
  await expect(sheet).toBeHidden();
  await page
    .locator(".blanco-phone-selection")
    .getByRole("button", { name: "Move to frame" })
    .tap();
  const menu = page.getByRole("dialog", { name: "Move to frame" });
  await expect(menu.getByRole("button", { name: /Actions/u })).toBeVisible();
  await menu.getByRole("button", { name: /Actions/u }).tap();
  await expect
    .poll(
      async () =>
        (await state(page)).scene.nodes.find(({ type }) => type === "core.sticky")!.parentId,
    )
    .not.toBeNull();
  // The moved sticky is on screen, inside the area between header and dock.
  const sticky = (await state(page)).scene.nodes.find(({ type }) => type === "core.sticky")!;
  const section = (await state(page)).scene.nodes.find(({ type }) => type === "core.section")!;
  await expect
    .poll(async () => {
      const c = (await state(page)).camera;
      const x = (section.pose.x + sticky.pose.x) * c.zoom + c.offsetX,
        y = (section.pose.y + sticky.pose.y) * c.zoom + c.offsetY;
      const top = await page.locator("header.blanco-header").boundingBox(),
        bottom = await page.locator(".blanco-phone-fit").boundingBox();
      return !!(
        top &&
        bottom &&
        x >= 0 &&
        x + sticky.pose.w * c.zoom <= 390 &&
        y >= top.y + top.height &&
        y + sticky.pose.h * c.zoom <= bottom.y
      );
    })
    .toBe(true);
});

/* M10: at Fit zoom a text block large enough on screen is drawn as text, not placeholder
   bars. Fails on 256b871: the summary level replaces it with a sunken bar. */
test("M10: a text block drawn at Fit zoom shows its text, not a placeholder bar", async ({
  page,
}) => {
  await openBlank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.text",
      pose: { x: 100, y: 300, w: 220, h: 60, r: 0 },
      texts: { body: "Sprint 42 retro" },
    });
  });
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 875, y: 300, w: 80, h: 60, r: 0 },
    });
  });
  await page.touchscreen.tap(60, 500);
  await page.locator(".blanco-phone-fit").tap();
  await expect.poll(async () => (await state(page)).camera.zoom).toBeLessThan(0.4);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const canvas = document.querySelector("canvas");
        const ctx = canvas?.getContext("2d");
        if (!canvas || !ctx) return 0;
        const c = window.__blancoTest!.camera();
        const rect = canvas.getBoundingClientRect();
        const sx = canvas.width / rect.width,
          sy = canvas.height / rect.height;
        const data = ctx.getImageData(
          Math.round((100 * c.zoom + c.offsetX) * sx),
          Math.round((300 * c.zoom + c.offsetY) * sy),
          Math.round(220 * c.zoom * sx),
          Math.round(60 * c.zoom * sy),
        ).data;
        let count = 0;
        for (let i = 0; i < data.length; i += 4)
          if (data[i + 3]! > 20 && data[i]! < 120 && data[i + 1]! < 120 && data[i + 2]! < 120)
            count++;
        return count;
      }),
    )
    .toBeGreaterThan(5);
});

test("M10: opening the inspector reveals the entire sticky above the sheet", async ({ page }) => {
  await openBlank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 240, y: 510, w: 200, h: 160, r: 0 },
    });
  });
  await page.touchscreen.tap(325, 550);
  const sheet = page.getByRole("dialog", { name: /Sticky/u });
  await page.getByRole("button", { name: "Edit", exact: true }).tap();
  await expect(sheet).toBeVisible();
  await expect
    .poll(async () => {
      const box = await sheet.boundingBox(),
        header = await page.locator("header.blanco-header").boundingBox();
      const { camera: c } = await state(page);
      return !!(
        box &&
        header &&
        240 * c.zoom + c.offsetX >= 0 &&
        440 * c.zoom + c.offsetX <= 390 &&
        510 * c.zoom + c.offsetY >= header.y + header.height &&
        670 * c.zoom + c.offsetY <= box.y
      );
    })
    .toBe(true);
});

for (const type of ["core.sticky", "core.text"])
  test(`M10: readable body glyphs at phone Fit on ${type}`, async ({ page }) => {
    await openBlank(page);
    await page.evaluate((type) => {
      window.__blancoTest!.execute("core.node.create", {
        type,
        pose: { x: 100, y: 300, w: 220, h: 60, r: 0 },
        texts: { body: "Sprint 42 retro" },
      });
    }, type);
    await page.evaluate(() => {
      window.__blancoTest!.execute("core.node.create", {
        type: "core.rect",
        pose: { x: 1050, y: 300, w: 80, h: 60, r: 0 },
      });
    });
    await page.touchscreen.tap(60, 500);
    await page.locator(".blanco-phone-fit").tap();
    await expect.poll(async () => (await state(page)).camera.zoom).toBeLessThan(0.4);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const canvas = document.querySelector("canvas");
          const ctx = canvas?.getContext("2d");
          if (!canvas || !ctx) return 0;
          const c = window.__blancoTest!.camera();
          const rect = canvas.getBoundingClientRect();
          const sx = canvas.width / rect.width,
            sy = canvas.height / rect.height;
          const data = ctx.getImageData(
            Math.round((112 * c.zoom + c.offsetX) * sx),
            Math.round((303 * c.zoom + c.offsetY) * sy),
            Math.round(148 * c.zoom * sx),
            Math.round(44 * c.zoom * sy),
          ).data;
          let count = 0;
          for (let i = 0; i < data.length; i += 4)
            if (data[i + 3]! > 20 && data[i]! < 180 && data[i + 1]! < 180 && data[i + 2]! < 180)
              count++;
          return count;
        }),
      )
      .toBeGreaterThan(5);
    await page.screenshot({ path: test.info().outputPath(`M10-${type}.png`) });
  });
