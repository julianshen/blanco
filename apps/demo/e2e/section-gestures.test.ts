import { expect, test, type Page } from "@playwright/test";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

interface Pose {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly r: number;
}

interface Node {
  readonly id: string;
  readonly type: string;
  readonly parentId: string | null;
  readonly pose: Pose;
  readonly texts: Readonly<Record<string, string>>;
}

const state = (page: Page) =>
  page.evaluate(() => ({
    scene: window.__blancoTest!.snapshot(),
    camera: window.__blancoTest!.camera(),
    selection: [...window.__blancoTest!.selection()],
  }));

const toScreen = (
  camera: { zoom: number; offsetX: number; offsetY: number },
  p: { readonly x: number; readonly y: number },
): { x: number; y: number } => ({
  x: p.x * camera.zoom + camera.offsetX,
  y: p.y * camera.zoom + camera.offsetY,
});

async function openBlank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}

interface Seed {
  readonly section: Node;
  readonly member: Node;
  readonly outsider: Node;
}

async function seed(page: Page): Promise<Seed> {
  await expect.poll(() => page.evaluate(() => Boolean(window.__blancoTest))).toBe(true);
  await page.evaluate(() => {
    const t = window.__blancoTest!;
    t.execute("core.node.create", {
      type: "core.section",
      pose: { x: 144, y: 287, w: 480, h: 320, r: 0 },
      texts: { title: "Ideas" },
    });
    const section = window
      .__blancoTest!.snapshot()
      .nodes.find(({ type }) => type === "core.section")!;
    t.execute("core.node.create", {
      type: "core.sticky",
      pose: { x: 264, y: 407, w: 160, h: 160, r: 0 },
      texts: { body: "Member" },
    });
    // Membership: the create command takes the parent from the view, so adopt explicitly.
    t.execute("core.node.moveToFrame", {
      id: window.__blancoTest!.snapshot().nodes.find(({ type }) => type === "core.sticky")!.id,
      parent: section.id,
    });
    t.execute("core.node.create", {
      type: "core.rect",
      pose: { x: 760, y: 400, w: 120, h: 90, r: 0 },
    });
  });
  const scene = (await state(page)).scene;
  return {
    section: scene.nodes.find(({ type }) => type === "core.section")!,
    member: scene.nodes.find(({ type }) => type === "core.sticky")!,
    outsider: scene.nodes.find(({ type }) => type === "core.rect")!,
  };
}

const centre = (pose: Pose): { x: number; y: number } => ({
  x: pose.x + pose.w / 2,
  y: pose.y + pose.h / 2,
});

/** World position of a member pose (sections are axis-aligned in this suite). */
const worldPose = (section: Node, member: Node): Pose => ({
  x: section.pose.x + member.pose.x,
  y: section.pose.y + member.pose.y,
  w: member.pose.w,
  h: member.pose.h,
  r: 0,
});

/* N3: section members can be dragged like any object. Fails on 8bcbeb7: the member does not
   move at all. */
test("N3: a section member can be dragged within its section", async ({ page }) => {
  await openBlank(page);
  const { section, member } = await seed(page);
  const cam = (await state(page)).camera;
  const at = toScreen(cam, {
    x: worldPose(section, member).x + 40,
    y: worldPose(section, member).y + 40,
  });
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 80, at.y - 40, { steps: 5 });
  await page.mouse.up();
  const after = (await state(page)).scene.nodes.find(({ id }) => id === member.id)!;
  expect(after.parentId).toBe(member.parentId);
  expect(after.pose.x).toBeCloseTo(member.pose.x + 80, 6);
  expect(after.pose.y).toBeCloseTo(member.pose.y - 40, 6);
});

/* N3 + N6: dragging a member out of the section releases it to the board. Fails on 8bcbeb7:
   the member cannot be dragged out. */
test("N3: dragging a member out of its section releases it", async ({ page }) => {
  await openBlank(page);
  const { section, member } = await seed(page);
  const cam = (await state(page)).camera;
  const from = toScreen(cam, centre(worldPose(section, member)));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 320, from.y + 180, { steps: 6 });
  await page.mouse.up();
  const after = (await state(page)).scene.nodes.find(({ id }) => id === member.id)!;
  expect(after.parentId).toBeNull();
  // The pose is board-local at the dropped world position (conversion keeps it).
  expect(after.pose.x).toBeCloseTo(section.pose.x + member.pose.x + 320, 6);
  expect(after.pose.y).toBeCloseTo(section.pose.y + member.pose.y + 180, 6);
});

/* N6: dropping an object on a section adopts it (G-19), and the outline agrees. Fails on
   8bcbeb7: the object stays on the board and the outline keeps it outside. */
test("N6: dropping an object on a section adopts it and the outline agrees", async ({ page }) => {
  await openBlank(page);
  const { section, outsider } = await seed(page);
  const cam = (await state(page)).camera;
  const from = toScreen(cam, centre(outsider.pose));
  // Drop so the object's centre lands inside the section.
  const dropWorld = { x: section.pose.x + 240, y: section.pose.y + 200 };
  const drop = toScreen(cam, dropWorld);
  await page.mouse.move(from.x, from.y);
  // Measure the exact drop point when converting to section-local coordinates.
  await page.keyboard.down("Alt");
  await page.mouse.down();
  await page.mouse.move(drop.x, drop.y, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  const after = (await state(page)).scene.nodes.find(({ id }) => id === outsider.id)!;
  expect(after.parentId).toBe(section.id);
  // The world position is preserved: the pose is now section-local.
  expect(section.pose.x + after.pose.x + after.pose.w / 2).toBeCloseTo(dropWorld.x, 6);
  expect(section.pose.y + after.pose.y + after.pose.h / 2).toBeCloseTo(dropWorld.y, 6);

  // The outline groups the adopted member under the section.
  await page.getByRole("button", { name: "Board outline" }).click();
  const outline = page.getByRole("dialog", { name: "Board outline" });
  await expect(outline).toBeVisible();
  const sectionGroup = outline.getByRole("group", { name: /Ideas/u });
  await expect(sectionGroup.getByText(/Rectangle/u).first()).toBeVisible();
});

test("K2: resizing from the top left keeps a member fixed until and after release", async ({
  page,
}) => {
  await openBlank(page);
  const { section, member } = await seed(page);
  const { x, y } = section.pose;
  await page.mouse.click(x + 70, y - 12);
  await expect.poll(async () => (await state(page)).selection).toEqual([section.id]);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const writes = await page.evaluate(() => window.__blancoTest!.writes());
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 48, y - 36, { steps: 8 });
  const preview = await page.evaluate(() => window.__blancoTest!.preview()?.nodes);
  const previewSection = preview?.find((n) => n.id === section.id);
  const previewMember = preview?.find((n) => n.id === member.id) ?? member;
  expect(previewSection && worldPose(previewSection, previewMember)).toEqual(
    worldPose(section, member),
  );
  await page.mouse.up();
  const nodes = (await state(page)).scene.nodes;
  const resized = nodes.find((n) => n.id === section.id)!;
  expect(resized.pose.x).toBe(x - 48);
  expect(
    worldPose(
      resized,
      nodes.find((n) => n.id === member.id)!,
    ),
  ).toEqual(worldPose(section, member));
  await expect.poll(() => page.evaluate(() => window.__blancoTest!.writes())).toBe(writes + 1);

  await page.screenshot({ path: test.info().outputPath(`K2-resize.png`) });
  await page.keyboard.press("ControlOrMeta+z");
  expect((await state(page)).scene.nodes.find((n) => n.id === section.id)?.pose).toEqual(
    section.pose,
  );
  expect((await state(page)).scene.nodes.find((n) => n.id === member.id)?.pose).toEqual(
    member.pose,
  );
});

test("K11: Undo of a duplicate that required a pan restores the previous camera", async ({
  page,
}) => {
  await openBlank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.section",
      // The original fits. The 16-unit displacement puts the copy below the viewport.
      pose: { x: 120, y: 150, w: 1200, h: 744, r: 0 },
    });
  });
  await page.mouse.click(300, 138);
  const before = await state(page);
  await page.keyboard.press("ControlOrMeta+d");
  await expect.poll(async () => (await state(page)).scene.nodes.length).toBe(2);
  expect((await state(page)).camera).not.toEqual(before.camera);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await state(page)).scene.nodes.length).toBe(1);
  await expect.poll(async () => (await state(page)).camera).toEqual(before.camera);
  await page.screenshot({ path: test.info().outputPath(`K11-undo.png`) });
});

test("K11: a section copy fits near the right edge without panning", async ({ page }) => {
  await openBlank(page);
  await page.evaluate(() => {
    window.__blancoTest!.execute("core.node.create", {
      type: "core.section",
      pose: { x: 710, y: 150, w: 705, h: 600, r: 0 },
    });
  });
  await page.mouse.click(750, 138);
  const before = await state(page);
  await page.keyboard.press("ControlOrMeta+d");
  await expect.poll(async () => (await state(page)).scene.nodes.length).toBe(2);
  const after = await state(page);
  expect(after.camera).toEqual(before.camera);
  const copy = after.scene.nodes.find((n) => n.id !== before.scene.nodes[0]!.id)!;
  expect(copy.pose).toMatchObject({ x: 726, y: 166 });
  expect(copy.pose.x).toBeGreaterThan(723);
  expect(copy.pose.x + copy.pose.w).toBeLessThanOrEqual(1440);
  await page.screenshot({ path: test.info().outputPath(`K11-fit.png`) });
});
