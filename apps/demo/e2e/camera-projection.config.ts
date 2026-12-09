import type { Page } from "@playwright/test";

export interface ScreenBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly centerY: number;
  readonly stage: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

/** Projects a world-space rectangle onto page/screen coordinates using the stage bounds and camera. */
export async function projectWorldBox(
  page: Page,
  world: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
): Promise<ScreenBox> {
  const projected = await page.evaluate((box) => {
    const hook = window.__blancoTest;
    const stage = document.querySelector<HTMLElement>("[data-blanco-stage]");
    if (!hook || !stage) return null;
    const cam = hook.camera();
    const rect = stage.getBoundingClientRect();
    const x = rect.left + box.x * cam.zoom + cam.offsetX;
    const y = rect.top + box.y * cam.zoom + cam.offsetY;
    const width = box.w * cam.zoom;
    const height = box.h * cam.zoom;
    return {
      x,
      y,
      width,
      height,
      centerX: x + width / 2,
      centerY: y + height / 2,
      stage: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
    };
  }, world);
  if (!projected) throw new Error("Missing stage or __blancoTest for projection");
  return projected;
}

/** Projects a node's world-space bounding box (including parent offsets) onto screen coordinates. */
export async function projectNode(page: Page, nodeId: string): Promise<ScreenBox> {
  const projected = await page.evaluate((id) => {
    const hook = window.__blancoTest;
    const stage = document.querySelector<HTMLElement>("[data-blanco-stage]");
    if (!hook || !stage) return null;
    const nodes = hook.snapshot().nodes;
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const target = byId.get(id);
    if (!target) return null;
    let wx = target.pose.x;
    let wy = target.pose.y;
    let parentId = target.parentId;
    while (parentId) {
      const parent = byId.get(parentId);
      if (!parent) break;
      wx += parent.pose.x;
      wy += parent.pose.y;
      parentId = parent.parentId;
    }
    const cam = hook.camera();
    const rect = stage.getBoundingClientRect();
    const x = rect.left + wx * cam.zoom + cam.offsetX;
    const y = rect.top + wy * cam.zoom + cam.offsetY;
    const width = target.pose.w * cam.zoom;
    const height = target.pose.h * cam.zoom;
    return {
      x,
      y,
      width,
      height,
      centerX: x + width / 2,
      centerY: y + height / 2,
      stage: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
    };
  }, nodeId);
  if (!projected) throw new Error(`Missing node ${nodeId}, stage, or __blancoTest for projection`);
  return projected;
}

/** Waits until the stage camera animation has settled. */
export async function waitForCameraSettled(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__blancoTest?.cameraSettled() === true);
}
