import { expect, test, type Page } from "@playwright/test";
import { size } from "@blanco/theme";
import type {} from "../src/index";
import { projectNode } from "./camera-projection.config";
import { phoneViewport, saveState } from "./demo-example.config";

test.use(phoneViewport);

async function blankBoard(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).tap();
  await expect(saveState(page)).toHaveText("Saved locally");
}

async function assertBarFitsAndTargets(page: Page): Promise<void> {
  const bar = page.getByRole("toolbar", { name: "Object actions" });
  await expect(bar).toBeVisible();
  const barBox = await bar.boundingBox();
  expect(barBox).not.toBeNull();
  expect(barBox!.x).toBeGreaterThanOrEqual(0);
  expect(barBox!.x + barBox!.width).toBeLessThanOrEqual(390);

  const fit = page.getByRole("button", { name: "Fit", exact: true });
  await expect(fit).toBeVisible();
  const fitBox = await fit.boundingBox();
  expect(fitBox).not.toBeNull();

  const buttons = await bar.getByRole("button").all();
  const boxes = [];
  const subpixelTolerance = 0.5;
  for (const button of buttons) {
    const box = await button.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x, "inside the left edge").toBeGreaterThanOrEqual(barBox!.x);
    expect(box!.x + box!.width).toBeLessThanOrEqual(barBox!.x + barBox!.width);
    const disjointFromFit =
      box!.x + box!.width <= fitBox!.x - 1 || box!.x >= fitBox!.x + fitBox!.width;
    expect(disjointFromFit, "clear of Fit").toBe(true);
    boxes.push(box!);
  }
  boxes.sort((a, b) => a.x - b.x);
  for (let i = 1; i < boxes.length; i++) {
    const previous = boxes[i - 1]!;
    const gap = boxes[i]!.x - (previous.x + previous.width);
    expect(gap).toBeGreaterThanOrEqual(size.space["1"] - subpixelTolerance);
  }
}

test("B10 TASK-158: Link and Size on phone selection bar, Move to frame conditional, and 44x44 spacing", async ({
  page,
}, info) => {
  await blankBoard(page);
  const href = new URL("/task158-link", page.url()).href;

  // 1. Place a sticky on a board with no frames -> Link & Size visible, Move to frame hidden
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
  const linkButton = bar.getByRole("button", { name: "Link", exact: true });
  const sizeButton = bar.getByRole("button", { name: "Size", exact: true });
  await expect(linkButton).toBeVisible();
  await expect(sizeButton).toBeVisible();
  await expect(bar.getByRole("button", { name: "Move to frame" })).toHaveCount(0);
  await assertBarFitsAndTargets(page);
  await page.screenshot({ path: info.outputPath("phone-bar-sticky.png"), animations: "disabled" });

  // 2. Tapping Link opens the link dialog; add URL and verify it saves
  await linkButton.tap();
  const urlInput = page.getByRole("textbox", { name: "URL", exact: true });
  await expect(urlInput).toBeVisible();
  await urlInput.fill(href);
  await urlInput.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(
        (id) => window.__blancoTest?.snapshot().nodes.find((n) => n.id === id)?.props["link"],
        stickyId!,
      ),
    )
    .toEqual({ kind: "url", href });

  // 3. Tapping Size opens Position and size; change W, apply, and verify width changed
  await sizeButton.tap();
  await expect(page.getByRole("heading", { name: "Position and size" })).toBeVisible();
  const widthInput = page.getByRole("spinbutton", { name: "W", exact: true });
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

  // 4. Add a shape and a frame -> Move to frame becomes available and bar still fits 390px
  const frameAndShape = await page.evaluate(() => {
    const hook = window.__blancoTest!;
    hook.execute("core.node.create", {
      type: "core.section",
      pose: { x: 40, y: 500, w: 280, h: 200, r: 0 },
      texts: { title: "Target frame" },
    });
    hook.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 120, y: 120, w: 120, h: 80, r: 0 },
      texts: { label: "Shape" },
    });
    return hook.selection()[0]!;
  });
  const shapeBox = await projectNode(page, frameAndShape);
  await page.touchscreen.tap(shapeBox.centerX, shapeBox.centerY);
  const moveToFrame = bar.getByRole("button", { name: "Move to frame", exact: true });
  await expect(moveToFrame).toBeVisible();
  await expect(moveToFrame).toHaveAttribute("title", "Move to frame");
  await assertBarFitsAndTargets(page);
  await page.screenshot({ path: info.outputPath("phone-bar-shape.png"), animations: "disabled" });

  // 5. Select a line/connector -> bar fits 390px
  const edgeId = await page.evaluate(() => {
    const hook = window.__blancoTest!;
    hook.execute("core.edge.connect", {
      a: { kind: "point", x: 100, y: 260 },
      b: { kind: "point", x: 260, y: 260 },
      type: "core.connector",
    });
    return hook.snapshot().edges[0]?.id;
  });
  expect(edgeId).toBeTruthy();
  await page.evaluate(
    (id) => window.__blancoTest?.execute("core.select.set", { ids: [id] }),
    edgeId!,
  );
  await assertBarFitsAndTargets(page);
  await page.screenshot({ path: info.outputPath("phone-bar-line.png"), animations: "disabled" });
});
