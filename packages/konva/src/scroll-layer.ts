import type Konva from "konva";

// On small boards an ordinary vector draw already fits one display frame.
const MIN_ITEMS = 32;
// Limit the optional overscan bitmap on high-DPI and unusually large displays.
const MAX_PIXELS = 16 * 1024 * 1024;

export function createPanSurface(layer: Konva.Layer): {
  clear(): void;
  draw(count: number): boolean;
} {
  let backing:
    { image: HTMLCanvasElement; x: number; y: number; pad: number; ratio: number } | undefined;
  function clear(): void {
    if (backing) backing.image.width = backing.image.height = 0;
    backing = undefined;
  }
  return {
    clear,
    draw(count) {
      if (count < MIN_ITEMS) return false;
      const w = layer.width(),
        h = layer.height();
      const ratio = layer.getCanvas().getPixelRatio();
      const pad = Math.ceil((Math.min(w, h) * ratio) / 6);
      if ((w * ratio + 2 * pad) * (h * ratio + 2 * pad) > MAX_PIXELS) return false;
      const x = layer.x() * ratio,
        y = layer.y() * ratio;
      if (backing && (!Number.isInteger(x - backing.x) || !Number.isInteger(y - backing.y))) {
        clear();
        return false;
      }
      if (
        backing?.ratio !== ratio ||
        Math.abs(x - backing.x) > pad ||
        Math.abs(y - backing.y) > pad
      ) {
        clear();
        backing = {
          image: layer.toCanvas({
            x: -pad / ratio,
            y: -pad / ratio,
            width: w + (2 * pad) / ratio,
            height: h + (2 * pad) / ratio,
            pixelRatio: ratio,
          }),
          x,
          y,
          pad,
          ratio,
        };
      }
      const ctx = layer.getNativeCanvasElement().getContext("2d");
      if (!ctx) return false;
      ctx.save();
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = "copy";
        ctx.drawImage(backing.image, x - backing.x - backing.pad, y - backing.y - backing.pad);
      } finally {
        ctx.restore();
      }
      return true;
    },
  };
}
