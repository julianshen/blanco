import { expect, type Locator, type Page } from "@playwright/test";
import { writeNativeFile } from "@blanco/export";
import type { Scene, SceneNode } from "@blanco/model";
import type {} from "../src/index";
export const canvas = (page: Page): Locator =>
  page.getByRole("region", { name: "Whiteboard", exact: true });
function shape(id: string, label: string, x: number, y: number, frame = false): SceneNode {
  return {
    id,
    type: frame ? "core.section" : "core.sticky",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x, y, w: frame ? 360 : 160, h: frame ? 310 : 160, r: 0 },
    props: frame ? {} : { color: "yellow" },
    texts: frame ? { title: label } : { body: label },
    assetIds: [],
  };
}

export async function loadBoard(page: Page, includeFrame = false): Promise<void> {
  const scene: Scene = {
    format: "blanco",
    version: 1,
    id: "focus-fixture",
    title: "Panel fixture",
    assets: [],
    edges: [],
    nodes: [
      shape("left", "First note", 390, 295),
      ...(includeFrame ? [shape("room", "Planning", 660, 300, true)] : []),
      shape("right", "Second note", 1230, includeFrame ? 465 : 325),
    ],
  };
  const file = writeNativeFile(scene, new Map());
  if (!file.ok) throw new Error(file.problem.message);
  await page.goto("/");
  await page.getByLabel("Import file").setInputFiles({
    name: "panel-fixture.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(file.value),
  });
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await expect(canvas(page)).toBeVisible();
}
