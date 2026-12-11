import { unionBounds, type Bounds, type CameraView } from "@blanco/geometry";
import { size } from "@blanco/theme";
export function visibleWorld(
  camera: CameraView,
  viewport: { width: number; height: number },
): Bounds {
  return {
    minX: -camera.offsetX / camera.zoom,
    minY: -camera.offsetY / camera.zoom,
    maxX: (viewport.width - camera.offsetX) / camera.zoom,
    maxY: (viewport.height - camera.offsetY) / camera.zoom,
  };
}
export function mapTransform(
  content: Bounds | null,
  view: Bounds,
): { scale: number; x: number; y: number } {
  const extent = content ? (unionBounds([content, view]) ?? view) : view;
  const w = extent.maxX - extent.minX,
    h = extent.maxY - extent.minY;
  const pad = size.space["2"],
    width = size["minimap.width"],
    height = size["minimap.height"];
  const scale = Math.min((width - pad * 2) / Math.max(1, w), (height - pad * 2) / Math.max(1, h));
  return {
    scale,
    x: (width - w * scale) / 2 - extent.minX * scale,
    y: (height - h * scale) / 2 - extent.minY * scale,
  };
}
export function mapToWorld(
  map: ReturnType<typeof mapTransform>,
  x: number,
  y: number,
): { x: number; y: number } {
  return { x: (x - map.x) / map.scale, y: (y - map.y) / map.scale };
}
export function centreDelta(
  camera: CameraView,
  viewport: { width: number; height: number },
  point: { x: number; y: number },
): { dx: number; dy: number } {
  return {
    dx: viewport.width / 2 - camera.offsetX - point.x * camera.zoom,
    dy: viewport.height / 2 - camera.offsetY - point.y * camera.zoom,
  };
}
export function mapPanStep(key: string, shift: boolean): { dx: number; dy: number } | null {
  const n = size["target.min"] * (shift ? 10 : 1);
  switch (key) {
    case "ArrowRight":
      return { dx: -n, dy: 0 };
    case "ArrowLeft":
      return { dx: n, dy: 0 };
    case "ArrowDown":
      return { dx: 0, dy: -n };
    case "ArrowUp":
      return { dx: 0, dy: n };
    default:
      return null;
  }
}
