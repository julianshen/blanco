import { GEOMETRY_MIN_ZOOM, GEOMETRY_MAX_ZOOM, type Bounds } from "@blanco/geometry";
import type { Camera, CommandContext } from "./contracts";
const FIT_MARGIN_CSS = 32;
export function clampZoom(zoom: number): number {
  return Math.max(GEOMETRY_MIN_ZOOM, Math.min(GEOMETRY_MAX_ZOOM, zoom));
}
export function fitCamera(
  bounds: Bounds,
  viewport: NonNullable<CommandContext["viewport"]>,
  maxZoom = GEOMETRY_MAX_ZOOM,
): Camera {
  const availW = Math.max(1, viewport.width - 2 * FIT_MARGIN_CSS);
  const availH = Math.max(1, viewport.height - 2 * FIT_MARGIN_CSS);
  const contentW = bounds.maxX - bounds.minX;
  const contentH = bounds.maxY - bounds.minY;
  const zoom = clampZoom(
    Math.min(
      maxZoom,
      contentW > 0 ? availW / contentW : GEOMETRY_MAX_ZOOM,
      contentH > 0 ? availH / contentH : GEOMETRY_MAX_ZOOM,
    ),
  );
  return {
    zoom,
    offsetX: viewport.width / 2 - ((bounds.minX + bounds.maxX) / 2) * zoom,
    offsetY: viewport.height / 2 - ((bounds.minY + bounds.maxY) / 2) * zoom,
  };
}
