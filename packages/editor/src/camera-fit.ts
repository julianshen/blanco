import type { Bounds } from "@blanco/geometry";
import { canvasMetrics } from "@blanco/model";
import type { Camera, CommandContext } from "./contracts";
const FIT_MARGIN_CSS = 32;
export function clampZoom(zoom: number): number {
  return Math.max(canvasMetrics.zoomMin, Math.min(canvasMetrics.zoomMax, zoom));
}
export function fitCamera(
  bounds: Bounds,
  viewport: NonNullable<CommandContext["viewport"]>,
  maxZoom: number = canvasMetrics.zoomMax,
): Camera {
  const availW = Math.max(1, viewport.width - 2 * FIT_MARGIN_CSS);
  const availH = Math.max(1, viewport.height - 2 * FIT_MARGIN_CSS);
  const contentW = bounds.maxX - bounds.minX;
  const contentH = bounds.maxY - bounds.minY;
  const zoom = clampZoom(
    Math.min(
      maxZoom,
      contentW > 0 ? availW / contentW : maxZoom,
      contentH > 0 ? availH / contentH : maxZoom,
    ),
  );
  return {
    zoom,
    offsetX: viewport.width / 2 - ((bounds.minX + bounds.maxX) / 2) * zoom,
    offsetY: viewport.height / 2 - ((bounds.minY + bounds.maxY) / 2) * zoom,
  };
}

/** Clamp a camera's zoom while keeping the view centre under the same world point. */
export function clampCamera(
  camera: Camera,
  viewport: NonNullable<CommandContext["viewport"]>,
): Camera {
  const zoom = clampZoom(camera.zoom);
  if (zoom === camera.zoom) return camera;
  const centreX = viewport.width / 2;
  const centreY = viewport.height / 2;
  return {
    zoom,
    offsetX: centreX - ((centreX - camera.offsetX) / camera.zoom) * zoom,
    offsetY: centreY - ((centreY - camera.offsetY) / camera.zoom) * zoom,
  };
}
