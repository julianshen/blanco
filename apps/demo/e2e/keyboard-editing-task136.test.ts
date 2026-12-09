import { expect, test, type Page } from "@playwright/test";
import { writeNativeFile } from "@blanco/export";
import type { Scene, SceneEdge, SceneNode } from "@blanco/model";
import { canvas, loadBoard } from "./frames-panels-fixture.config";
import type {} from "../src/index";

test.use({ viewport: { width: 1440, height: 900 } });

async function loadScene(page: Page, nodes: SceneNode[], edges: SceneEdge[] = []): Promise<void> {
  const scene: Scene = {
    format: "blanco",
    version: 1,
    id: "task136-fixture",
    title: "TASK-136 fixture",
    assets: [],
    nodes,
    edges,
  };
  const file = writeNativeFile(scene, new Map());
  if (!file.ok) throw new Error(file.problem.message);
  await page.goto("/");
  await page.getByLabel("Import file").setInputFiles({
    name: "task136-fixture.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(file.value),
  });
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await expect(canvas(page)).toBeVisible();
}

async function screenPoint(page: Page, worldX: number, worldY: number) {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error("Canvas bounding box missing");
  const camera = await page.evaluate(() => window.__blancoTest?.camera());
  if (!camera) throw new Error("Camera missing");
  return {
    x: box.x + worldX * camera.zoom + camera.offsetX,
    y: box.y + worldY * camera.zoom + camera.offsetY,
  };
}

test("N1: Delete and Backspace delete selected object in one undoable transaction, never inside editor", async ({
  page,
}, info) => {
  await loadBoard(page);
  const pt = await screenPoint(page, 470, 375);
  await page.mouse.click(pt.x, pt.y);
  await expect.poll(() => page.evaluate(() => window.__blancoTest?.selection())).toEqual(["left"]);

  await page.keyboard.press("Delete");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.map((n) => n.id)))
    .toEqual(["right"]);
  await page.screenshot({ path: info.outputPath("N1-delete-backspace.png") });

  await page.keyboard.press("ControlOrMeta+z");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(2);

  // Focus via keyboard traversal and delete with Backspace
  await canvas(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('[data-blanco-keyboard-object="left"]')).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.map((n) => n.id)))
    .toEqual(["right"]);

  // Inside text editor, Backspace edits text instead of deleting the node
  const rightPt = await screenPoint(page, 1310, 405);
  await page.mouse.dblclick(rightPt.x, rightPt.y);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect(editor).toHaveValue("Second not");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.map((n) => n.id)))
    .toEqual(["right"]);
});

test("N8: Cmd/Ctrl+D duplicates; Cmd/Ctrl+C, X, V copy, cut, and paste with real clipboard without covering original", async ({
  page,
  context,
}, info) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const nodes: SceneNode[] = [
    {
      id: "n1",
      type: "core.rect",
      v: 1,
      parentId: null,
      order: "a",
      pose: { x: 200, y: 200, w: 120, h: 80, r: 0 },
      props: { fill: "surface.panel", stroke: "border.strong" },
      texts: { label: "Alpha" },
      assetIds: [],
    },
    {
      id: "n2",
      type: "core.rect",
      v: 1,
      parentId: null,
      order: "b",
      pose: { x: 460, y: 200, w: 120, h: 80, r: 0 },
      props: { fill: "surface.panel", stroke: "border.strong" },
      texts: { label: "Beta" },
      assetIds: [],
    },
  ];
  const edges: SceneEdge[] = [
    {
      id: "e1",
      type: "core.connector",
      v: 1,
      order: "a",
      a: { kind: "bound", target: "n1", portId: "e", fallback: { x: 320, y: 240 } },
      b: { kind: "bound", target: "n2", portId: "w", fallback: { x: 460, y: 240 } },
      props: { startArrow: "none", endArrow: "arrow" },
      texts: {},
    },
  ];
  await loadScene(page, nodes, edges);

  // Cmd/Ctrl+D duplicates a single selected node
  const n1Pt = await screenPoint(page, 260, 240);
  await page.mouse.click(n1Pt.x, n1Pt.y);
  await page.keyboard.press("ControlOrMeta+d");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(3);

  // Undo duplicate so we have clean 2 nodes + 1 edge, then select all, Copy, Paste
  await page.keyboard.press("ControlOrMeta+z");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(2);

  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+c");
  await page.keyboard.press("ControlOrMeta+v");

  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(4);
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().edges.length))
    .toBe(2);

  // Verify pasted nodes do not cover original nodes and connector endpoints were remapped
  const afterPaste = await page.evaluate(() => window.__blancoTest?.snapshot());
  expect(afterPaste).toBeTruthy();
  if (!afterPaste) return;
  const origIds = new Set(["n1", "n2"]);
  const pastedNodes = afterPaste.nodes.filter((n) => !origIds.has(n.id));
  const origNodes = afterPaste.nodes.filter((n) => origIds.has(n.id));
  for (const p of pastedNodes) {
    for (const o of origNodes) {
      const overlaps =
        p.pose.x < o.pose.x + o.pose.w &&
        p.pose.x + p.pose.w > o.pose.x &&
        p.pose.y < o.pose.y + o.pose.h &&
        p.pose.y + p.pose.h > o.pose.y;
      expect(overlaps).toBe(false);
    }
  }
  const pastedEdge = afterPaste.edges.find((e) => e.id !== "e1");
  expect(pastedEdge?.a.kind).toBe("bound");
  expect(pastedEdge?.b.kind).toBe("bound");
  if (pastedEdge?.a.kind === "bound" && pastedEdge.b.kind === "bound") {
    expect(origIds.has(pastedEdge.a.target)).toBe(false);
    expect(origIds.has(pastedEdge.b.target)).toBe(false);
  }

  await page.screenshot({ path: info.outputPath("N8-copy-paste.png") });

  // Cut and Paste
  await page.keyboard.press("Escape");
  await page.mouse.click(n1Pt.x, n1Pt.y);
  await expect.poll(() => page.evaluate(() => window.__blancoTest?.selection())).toEqual(["n1"]);
  await page.keyboard.press("ControlOrMeta+x");
  await expect
    .poll(() =>
      page.evaluate(() => window.__blancoTest?.snapshot().nodes.some((n) => n.id === "n1")),
    )
    .toBe(false);
  await page.keyboard.press("ControlOrMeta+v");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(4);
});

test("N9: Sticky toolbar insert opens editor immediately and typing never fires tool shortcuts", async ({
  page,
}, info) => {
  await loadBoard(page);
  await page.getByRole("button", { name: /Sticky note/ }).click();
  await page.keyboard.press("Enter");
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();

  await page.keyboard.type("rtvn");
  await expect(editor).toHaveValue("rtvn");
  await page.screenshot({ path: info.outputPath("N9-sticky-edit-focus.png") });
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(3);
  await expect(page.getByRole("button", { name: /Select/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("N10: Holding Space while dragging pans with any tool and restores previous tool; Space in editor types a space", async ({
  page,
}, info) => {
  await loadBoard(page);
  await page.getByRole("button", { name: /^Text/ }).click();
  await expect(page.getByRole("button", { name: /^Text/ })).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: info.outputPath("N10-space-pan.png") });
  await canvas(page).focus();
  const before = await page.evaluate(() => window.__blancoTest?.camera());
  if (!before) throw new Error("Missing camera");

  await page.keyboard.down("Space");
  await page.mouse.move(700, 450);
  await page.mouse.down();
  await page.mouse.move(820, 510);
  await page.mouse.up();
  await page.keyboard.up("Space");

  const after = await page.evaluate(() => window.__blancoTest?.camera());
  expect(after?.offsetX).not.toBe(before.offsetX);
  expect(after?.offsetY).not.toBe(before.offsetY);
  await expect(page.getByRole("button", { name: /^Text/ })).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: info.outputPath("N10-space-pan.png") });

  // Space inside text editor types a space instead of panning
  await page.getByRole("button", { name: /Select/ }).click();
  const pt = await screenPoint(page, 470, 375);
  await page.mouse.dblclick(pt.x, pt.y);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeFocused();
  await page.keyboard.press("Space");
  await expect(editor).toHaveValue("First note ");
});

test("N14 and shortcut sheet: Escape closes editor first, then clears selection; ? lists working shortcuts", async ({
  page,
}, info) => {
  await loadBoard(page);
  const pt = await screenPoint(page, 470, 375);
  await page.mouse.dblclick(pt.x, pt.y);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await expect(editor).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__blancoTest?.selection())).toEqual(["left"]);

  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__blancoTest?.selection())).toEqual([]);

  await page.keyboard.press("?");
  const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(help).toBeVisible();
  await expect(help.getByText("Delete selection")).toBeVisible();
  await expect(help.getByText("Duplicate selection")).toBeVisible();
  await expect(help.getByText("Copy selection")).toBeVisible();
  await expect(help.getByText("Cut selection")).toBeVisible();
  await expect(help.getByText("Paste")).toBeVisible();
  await expect(help.getByText("Pan temporarily")).toBeVisible();
  await page.screenshot({ path: info.outputPath("N14-shortcut-sheet.png") });
});
