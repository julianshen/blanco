import { expect, test, type Page } from "@playwright/test";
import { phoneViewport } from "./demo-example.config";
import { projectNode, waitForCameraSettled } from "./camera-projection.config";
import { stationaryTouchEnd } from "./touch-drag";

test.use(phoneViewport);
const camera = (page: Page) => page.evaluate(() => window.__blancoTest!.camera());
const sheet = (page: Page) => page.locator(".blanco-phone-sheet");
async function swipe(page: Page, x: number, y: number, dx: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + dx, y: y + dy }],
    });
    await cdp.send("Input.dispatchTouchEvent", await stationaryTouchEnd());
  } finally {
    await cdp.detach();
  }
}
async function create(page: Page, action: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await page.getByRole("button", { name: action, exact: true }).tap();
  await waitForCameraSettled(page);
}
test("R5-I: changing the sticky colour preserves a manual pan", async ({ page }, info) => {
  await create(page, "Add a sticky");
  const initial = await camera(page);
  await swipe(page, 18, 140, 230, 25);
  await expect.poll(async () => (await camera(page)).offsetX).toBe(initial.offsetX + 230);
  const panned = await camera(page);
  const pink = sheet(page).getByRole("button", { name: "Pink", exact: true });
  await pink.tap();
  await expect(pink).toHaveAttribute("aria-pressed", "true");
  await waitForCameraSettled(page);
  await page.screenshot({ path: info.outputPath("colour-after-pan.png"), animations: "disabled" });
  expect(await camera(page)).toEqual(panned);
  expect(
    await sheet(page).evaluate((el) => el.style.getPropertyValue("--phone-creation-sheet-limit")),
  ).toBe("");
});
test("R5-I: Edit after panning an Add object selection opens an uncapped sheet", async ({
  page,
}) => {
  await create(page, "Add object");
  await expect(sheet(page)).toHaveCount(0);
  const initial = await camera(page);
  await swipe(page, 18, 180, 0, -95);
  await expect.poll(async () => (await camera(page)).offsetY).toBe(initial.offsetY - 95);
  const panned = await camera(page);
  await page
    .getByRole("toolbar", { name: "Object actions" })
    .getByRole("button", { name: "Edit", exact: true })
    .tap();
  await expect(sheet(page)).toBeVisible();
  await waitForCameraSettled(page);
  expect.soft(await camera(page)).toEqual(panned);
  expect(
    await sheet(page).evaluate((el) => el.style.getPropertyValue("--phone-creation-sheet-limit")),
  ).toBe("");
});
test("R5-I: re-opening Edit after explicitly closing the creation inspector preserves the pan", async ({
  page,
}) => {
  await create(page, "Add object");
  const edit = page
    .getByRole("toolbar", { name: "Object actions" })
    .getByRole("button", { name: "Edit", exact: true });
  await edit.tap();
  await sheet(page).getByRole("button", { name: "Close inspector" }).tap();
  await expect(sheet(page)).toHaveCount(0);
  const initial = await camera(page);
  await swipe(page, 18, 180, 210, 0);
  await expect.poll(async () => (await camera(page)).offsetX).toBe(initial.offsetX + 210);
  const panned = await camera(page);
  await edit.tap();
  await expect(sheet(page)).toBeVisible();
  await waitForCameraSettled(page);
  expect(await camera(page)).toEqual(panned);
});
test("R5-I: resizing the open phone sheet retires the creation cap", async ({ page }) => {
  await create(page, "Add a sticky");
  const dialog = sheet(page);
  const cap = () =>
    dialog.evaluate((el) => el.style.getPropertyValue("--phone-creation-sheet-limit"));
  await expect.poll(cap).not.toBe("");
  await page.setViewportSize({ width: 390, height: 644 });
  await expect.poll(cap).toBe("");
});
test("R5-I: swiping the new sticky sheet to full releases its creation cap", async ({ page }) => {
  await create(page, "Add a sticky");
  const dialog = sheet(page);
  await expect(dialog).toHaveAttribute("data-height", "half");
  const handle = await dialog.getByRole("button", { name: "Expand sheet" }).boundingBox();
  if (!handle) throw new Error("Missing sheet handle");
  await swipe(page, handle.x + handle.width / 2, handle.y + handle.height / 2, 0, -90);
  await expect(dialog).toHaveAttribute("data-height", "full");
  expect(
    await dialog.evaluate((el) => el.style.getPropertyValue("--phone-creation-sheet-limit")),
  ).toBe("");
});
test("R5-I Q-05: opening and scrolling the soft keyboard leaves the creation camera alone", async ({
  page,
}) => {
  await create(page, "Add a sticky");
  await sheet(page).getByRole("textbox", { name: "body" }).tap();
  const before = await camera(page);
  await page.evaluate(() => {
    const view = window.visualViewport!;
    Object.defineProperty(view, "height", { configurable: true, value: 440 });
    view.dispatchEvent(new Event("resize"));
    Object.defineProperty(view, "offsetTop", { configurable: true, value: 160 });
    view.dispatchEvent(new Event("scroll"));
  });
  await expect(page.locator(".blanco-phone")).toHaveAttribute("data-keyboard", "true");
  await waitForCameraSettled(page);
  expect(await camera(page)).toEqual(before);
});

const cap = (page: Page) =>
  sheet(page).evaluate((el) => el.style.getPropertyValue("--phone-creation-sheet-limit"));
const selected = (page: Page) => page.evaluate(() => window.__blancoTest!.selection());
const edit = (page: Page) =>
  page
    .getByRole("toolbar", { name: "Object actions" })
    .getByRole("button", { name: "Edit", exact: true });

test("R5-I: Edit reveals a sticky dragged down after closing its creation sheet", async ({
  page,
}) => {
  await create(page, "Add a sticky");
  await sheet(page).getByRole("button", { name: "Close inspector" }).tap();
  const [id] = await selected(page);
  const before = await projectNode(page, id!);
  const oldCamera = await camera(page);
  await swipe(page, before.centerX, before.centerY, 0, 610 - before.centerY);
  await expect.poll(async () => (await projectNode(page, id!)).centerY).toBeGreaterThan(590);
  expect(await camera(page)).toEqual(oldCamera);
  await edit(page).tap();
  await expect(sheet(page)).toBeVisible();
  await expect
    .poll(async () => {
      const box = await projectNode(page, id!);
      return box.y + box.height - (await sheet(page).boundingBox())!.y;
    })
    .toBeLessThanOrEqual(1);
});

test("R5-I: changing the selection retires a pending creation before Edit", async ({ page }) => {
  await create(page, "Add object");
  const [id] = await selected(page);
  const box = await projectNode(page, id!);
  // A host can change the selection without changing the phone tool or its target.
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.select.set", { ids: [] });
  });
  await expect.poll(() => selected(page)).toEqual([]);
  await page.touchscreen.tap(box.centerX, box.centerY);
  await expect.poll(() => selected(page)).toEqual([id]);
  await edit(page).tap();
  await expect(sheet(page)).toBeVisible();
  expect(await cap(page)).toBe("");
});

test("R5-I: Edit reveals an existing sticky after a pan", async ({ page }) => {
  await create(page, "Add a sticky");
  const [id] = await selected(page);
  await sheet(page).getByRole("button", { name: "Close inspector" }).tap();
  await page.touchscreen.tap(18, 150);
  await expect.poll(() => selected(page)).toEqual([]);
  const box = await projectNode(page, id!);
  await page.touchscreen.tap(box.centerX, box.centerY);
  await expect.poll(() => selected(page)).toEqual([id]);
  const before = await camera(page);
  const dy = Math.round(610 - box.centerY);
  await swipe(page, 18, 150, 0, dy);
  await expect.poll(async () => (await camera(page)).offsetY).toBe(before.offsetY + dy);
  await expect.poll(async () => (await projectNode(page, id!)).centerY).toBeGreaterThan(590);
  await edit(page).tap();
  await expect(sheet(page)).toBeVisible();
  await expect
    .poll(async () => {
      const sticky = await projectNode(page, id!);
      return sticky.y + sticky.height - (await sheet(page).boundingBox())!.y;
    })
    .toBeLessThanOrEqual(1);
});

async function expectStableSheetHeight(page: Page) {
  await expect
    .poll(() =>
      sheet(page).evaluate(async (el) => {
        const height = el.getBoundingClientRect().height;
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              resolve();
            }),
          ),
        );
        return (
          height === el.getBoundingClientRect().height &&
          el
            .getAnimations()
            .every((animation) => animation.playState !== "running" && !animation.pending)
        );
      }),
    )
    .toBe(true);
}

async function expectTopVisible(page: Page) {
  const [id] = await selected(page);
  const box = await projectNode(page, id!);
  const top = (await sheet(page).boundingBox())!.y;
  expect(box.centerY).toBeLessThanOrEqual(top + 1);
  const header = await page.locator("header.blanco-header").boundingBox();
  for (const side of ["nw", "ne"]) {
    const handle = page.locator('[data-blanco-phone-handle="' + side + '"]');
    await expect(handle).toBeVisible();
    const bounds = (await handle.boundingBox())!;
    expect(bounds.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1);
    if (box.width + bounds.width <= box.stage.width) {
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(box.stage.width + 1);
    }
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(top + 1);
  }
}

test.describe("393 by 659", () => {
  test.use({ viewport: { width: 393, height: 659 } });
  test("R5-I: a limiting cap survives its own transition and releases on swipe to full", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).tap();
    // At 3× the creation limit is lower than the normal half-sheet height.
    await waitForCameraSettled(page);
    await page.evaluate(() => {
      window.__blancoTest!.execute("core.view.zoom", { factor: 3, at: { x: 196, y: 329 } });
    });
    await expect.poll(async () => (await camera(page)).zoom).toBe(3);
    // Separate the uncapped paint from the capped paint. Chromium can otherwise
    // coalesce them, leaving no intermediate sheet heights for the observer.
    const initialStyle = await page.addStyleTag({
      content: ".blanco-phone-sheet { --phone-creation-sheet-limit: 100% !important; }",
    });
    await page.getByRole("button", { name: "Add a sticky", exact: true }).tap();
    await expect(sheet(page)).toHaveAttribute("data-height", "half");
    const initialHeight = (await sheet(page).boundingBox())!.height;
    const requestedCap = parseFloat(await cap(page));
    expect(initialHeight).toBeGreaterThan(requestedCap + 1);
    await initialStyle.evaluate((el) => {
      el.parentNode!.removeChild(el);
    });
    await expectStableSheetHeight(page);
    expect(parseFloat(await cap(page))).toBe(requestedCap);
    expect((await sheet(page).boundingBox())!.height).toBeLessThanOrEqual(requestedCap + 1);
    await expectTopVisible(page);
    const handle = (await sheet(page).getByRole("button", { name: "Expand sheet" }).boundingBox())!;
    await swipe(page, handle.x + handle.width / 2, handle.y + handle.height / 2, 0, -90);
    await expect(sheet(page)).toHaveAttribute("data-height", "full");
    await expect.poll(() => cap(page)).toBe("");
  });
  test("R5-I: colour alone keeps the camera and the active creation cap", async ({ page }) => {
    await create(page, "Add a sticky");
    await expect.poll(() => cap(page)).not.toBe("");
    const before = await camera(page);
    await expectStableSheetHeight(page);
    await expectTopVisible(page);
    const beforeCap = await cap(page);
    expect(beforeCap).not.toBe("");
    const changes = await sheet(page).evaluateHandle((el) => {
      const records: MutationRecord[] = [];
      const observer = new MutationObserver((batch) => records.push(...batch));
      observer.observe(el, {
        attributes: true,
        attributeFilter: ["style"],
        attributeOldValue: true,
      });
      return { records, observer };
    });
    const pink = sheet(page).getByRole("button", { name: "Pink", exact: true });
    await pink.tap();
    await expect(pink).toHaveAttribute("aria-pressed", "true");
    await waitForCameraSettled(page);
    expect(await camera(page)).toEqual(before);
    expect(await cap(page)).toBe(beforeCap);
    expect(
      await changes.evaluate(({ records, observer }) => {
        observer.disconnect();
        return records.some((record) => !record.oldValue?.includes("--phone-creation-sheet-limit"));
      }),
    ).toBe(false);
    await changes.dispose();
  });
});

test("R5-I: two fingers retire the creation only after moving the camera", async ({ page }) => {
  await create(page, "Add a sticky");
  const cdp = await page.context().newCDPSession(page);
  try {
    const fingers = [
      { x: 40, y: 170, id: 1 },
      { x: 80, y: 170, id: 2 },
    ];
    const before = await camera(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers });
    expect(await camera(page)).toEqual(before);
    expect(await cap(page)).not.toBe("");
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: fingers.map((p) => ({ ...p, x: p.x + 30 })),
    });
    await expect.poll(() => cap(page)).toBe("");
    await expect.poll(() => camera(page)).not.toEqual(before);
    await cdp.send("Input.dispatchTouchEvent", await stationaryTouchEnd());
  } finally {
    await cdp.detach();
  }
});
