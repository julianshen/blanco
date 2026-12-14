import type Konva from "konva";

// On small boards an ordinary vector draw already fits one display frame.
const MIN_ITEMS = 32;
// Limit the optional overscan bitmap on high-DPI and unusually large displays.
const MAX_PIXELS = 16 * 1024 * 1024;

export function createPanSurface(layer: Konva.Layer): {
  clear(): void;
  draw(count: number, zooming: boolean): boolean;
} {
  let backing:
    | { image: HTMLCanvasElement; x: number; y: number; pad: number; ratio: number; zoom: number }
    | undefined;
  let fractionalPan = false;
  function clear(): void {
    fractionalPan = false;
    if (backing) backing.image.width = backing.image.height = 0;
    backing = undefined;
  }
  return {
    clear,
    draw(count, zooming) {
      if ((!zooming && fractionalPan) || count < MIN_ITEMS) return false;
      const w = layer.width(),
        h = layer.height();
      const ratio = layer.getCanvas().getPixelRatio();
      const pad = Math.ceil((Math.min(w, h) * ratio) / 6);
      if ((w * ratio + 2 * pad) * (h * ratio + 2 * pad) > MAX_PIXELS) return false;
      const x = layer.x() * ratio,
        y = layer.y() * ratio;
      const zoom = layer.scaleX();
      const scale = backing ? zoom / backing.zoom : 1;
      const left = backing ? x - (backing.x + backing.pad) * scale : 0;
      const top = backing ? y - (backing.y + backing.pad) * scale : 0;
      if (backing && !zooming && (!Number.isInteger(left) || !Number.isInteger(top))) {
        clear();
        fractionalPan = true;
        return false;
      }
      if (
        !backing ||
        backing.ratio !== ratio ||
        (!zooming && scale !== 1) ||
        left > 0 ||
        top > 0 ||
        left + backing.image.width * scale < w * ratio ||
        top + backing.image.height * scale < h * ratio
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
          zoom,
        };
      }
      const ctx = layer.getNativeCanvasElement().getContext("2d");
      if (!ctx) return false;
      ctx.save();
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = "copy";
        const factor = zoom / backing.zoom;
        const dx = x - (backing.x + backing.pad) * factor;
        const dy = y - (backing.y + backing.pad) * factor;
        if (factor === 1) ctx.drawImage(backing.image, dx, dy);
        else
          ctx.drawImage(
            backing.image,
            dx,
            dy,
            backing.image.width * factor,
            backing.image.height * factor,
          );
      } finally {
        ctx.restore();
      }
      return true;
    },
  };
}
