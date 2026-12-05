import type {} from "../src/index";
/** Map the fixture sample through the active camera and backing pixel ratio. */
export function sampleImage(canvas: HTMLCanvasElement): number[] {
  const camera = window.__blancoTest?.camera();
  if (!camera) return [];
  const rect = canvas.getBoundingClientRect();
  const x = ((60 * camera.zoom + camera.offsetX) * canvas.width) / rect.width;
  const y = ((60 * camera.zoom + camera.offsetY) * canvas.height) / rect.height;
  const context = canvas.getContext("2d");
  if (!context) return [];
  return Array.from(context.getImageData(Math.floor(x), Math.floor(y), 1, 1).data);
}
