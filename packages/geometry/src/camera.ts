import type { Point } from "@blanco/model";
import type { CameraView, GeometryResult } from "./types";

/**
 * Converts world coordinates to container-relative CSS pixels
 * (`world * zoom + cameraOffset`). Valid within the package numeric domain
 * (`<= 1e12`, zoom in `[1e-6, 1e6]`). [arch p5; draft]
 */
export function worldToScreen(camera: CameraView, world: Point): Point {
  return {
    x: world.x * camera.zoom + camera.offsetX,
    y: world.y * camera.zoom + camera.offsetY,
  };
}

/**
 * Converts container-relative CSS pixels to world coordinates.
 * Returns `"non-finite"` on non-finite inputs or outputs, and `"zero-zoom"` when
 * `camera.zoom <= 0`. [arch p5; draft]
 */
export function screenToWorld(camera: CameraView, screenCss: Point): GeometryResult<Point> {
  if (
    !Number.isFinite(camera.zoom) ||
    !Number.isFinite(camera.offsetX) ||
    !Number.isFinite(camera.offsetY) ||
    !Number.isFinite(screenCss.x) ||
    !Number.isFinite(screenCss.y)
  ) {
    return { ok: false, error: "non-finite" };
  }
  if (camera.zoom <= 0) {
    return { ok: false, error: "zero-zoom" };
  }
  const x = (screenCss.x - camera.offsetX) / camera.zoom;
  const y = (screenCss.y - camera.offsetY) / camera.zoom;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return { ok: false, error: "non-finite" };
  }
  return { ok: true, value: { x, y } };
}

/**
 * Subtracts `containerTopLeft` from `client` CSS coordinates first, then converts
 * to world coordinates. Returns `"non-finite"` on non-finite inputs or outputs,
 * and `"zero-zoom"` when `camera.zoom <= 0`. [arch p5; draft]
 */
export function clientToWorld(
  camera: CameraView,
  client: Point,
  containerTopLeft: Point,
): GeometryResult<Point> {
  if (
    !Number.isFinite(client.x) ||
    !Number.isFinite(client.y) ||
    !Number.isFinite(containerTopLeft.x) ||
    !Number.isFinite(containerTopLeft.y)
  ) {
    return { ok: false, error: "non-finite" };
  }
  return screenToWorld(camera, {
    x: client.x - containerTopLeft.x,
    y: client.y - containerTopLeft.y,
  });
}

/**
 * Divides CSS-pixel `toleranceCss` by `zoom` to obtain world units.
 * Returns `"non-finite"` on non-finite inputs or outputs, and `"zero-zoom"` when
 * `zoom <= 0`. [arch p5; draft]
 */
export function hitToleranceInWorld(toleranceCss: number, zoom: number): GeometryResult<number> {
  if (!Number.isFinite(toleranceCss) || !Number.isFinite(zoom)) {
    return { ok: false, error: "non-finite" };
  }
  if (zoom <= 0) {
    return { ok: false, error: "zero-zoom" };
  }
  const value = toleranceCss / zoom;
  if (!Number.isFinite(value)) {
    return { ok: false, error: "non-finite" };
  }
  return { ok: true, value };
}
