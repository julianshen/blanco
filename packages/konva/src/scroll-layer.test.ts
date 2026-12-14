// @vitest-environment jsdom
import type Konva from "konva";
import { expect, it, vi } from "vitest";
import { createPanSurface } from "./scroll-layer";

function surfaceFixture() {
  let x = 0;
  const context = { save: vi.fn(), restore: vi.fn(), setTransform: vi.fn(), drawImage: vi.fn() };
  const image = document.createElement("canvas");
  image.width = 1800;
  image.height = 1200;
  const capture = vi.fn(() => image);
  const layer = {
    width: () => 1000,
    height: () => 600,
    x: () => x,
    y: () => 0,
    scaleX: () => 1,
    getCanvas: () => ({ getPixelRatio: () => 1.5 }),
    toCanvas: capture,
    getNativeCanvasElement: () => ({ getContext: () => context }),
  } as unknown as Konva.Layer;
  const surface = createPanSurface(layer);
  return {
    surface,
    capture,
    pan: (next: number) => {
      x = next;
      return surface.draw(200, false);
    },
  };
}

it("B01: DPR 1.5 fractional trackpad motion uses vectors until the gesture settles", () => {
  const { surface, capture, pan } = surfaceFixture();
  expect(pan(0)).toBe(true);
  for (const x of [0.25, 0.5, 0.75, 1, 2, 4]) expect(pan(x)).toBe(false);
  expect(capture).toHaveBeenCalledTimes(1);
  surface.clear();
  expect(pan(6)).toBe(true);
  expect(capture).toHaveBeenCalledTimes(2);
});
