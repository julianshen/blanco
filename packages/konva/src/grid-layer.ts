import type { ViewState } from "@blanco/editor";
import { defaultGrid, gridGap } from "@blanco/geometry";
import { color, size } from "@blanco/theme";

const radius = size["canvas.grid.dotSize"] / 2;
const line = size["canvas.grid.lineWidth"];
const maxOverscan = 8 * size["canvas.grid.spacing"];
const start = `calc(50% - ${String(line / 2)}px)`;
const end = `calc(50% + ${String(line / 2)}px)`;
const lines = ["to right", "to bottom"]
  .map(
    (direction) =>
      `linear-gradient(${direction}, transparent ${start}, ${color["canvas.grid.line"]} ${start} ${end}, transparent ${end})`,
  )
  .join(", ");
const dots = `radial-gradient(circle at center, ${color["canvas.dot"]} ${String(radius - 0.25)}px, transparent ${String(radius + 0.25)}px)`;

/** A single compositor-painted background under the Konva canvases. */
export function mountGridLayer(container: HTMLElement): {
  update(view: ViewState): void;
  dispose(): void;
} {
  const layer = container.ownerDocument.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, {
    position: "absolute",
    pointerEvents: "none",
  });
  container.prepend(layer);
  let previousMode: string | undefined;
  let previousGap = 0;
  let previousPhase = "";
  return {
    update({ camera, grid, presentation }: ViewState) {
      const mode = presentation ? "none" : (grid ?? defaultGrid).mode;
      if (mode !== previousMode) {
        layer.dataset["blancoGrid"] = mode;
        layer.style.backgroundImage = mode === "lines" ? lines : mode === "dots" ? dots : "none";
        previousMode = mode;
      }
      if (mode === "none") return;
      const gap = gridGap(camera.zoom, size["canvas.grid.spacing"]);
      const translate = gap <= maxOverscan;
      if (gap !== previousGap) {
        // At high zoom a tile can exceed the viewport. Keep the layer viewport-sized there.
        layer.style.inset = translate ? `-${String(gap)}px` : "0";
        layer.style.willChange = translate ? "transform" : "";
        layer.style.backgroundSize = `${String(gap)}px ${String(gap)}px`;
        if (translate) {
          const origin = `${String(-gap / 2)}px`;
          layer.style.backgroundPosition = `${origin} ${origin}`;
        } else {
          layer.style.transform = "";
        }
        previousGap = gap;
        previousPhase = "";
      }
      // A full tile of overscan lets pan translate the existing pattern without repainting it.
      const offsetX = camera.offsetX % gap;
      const offsetY = camera.offsetY % gap;
      const phase = translate
        ? `translate(${String(offsetX)}px, ${String(offsetY)}px)`
        : `${String(offsetX - gap / 2)}px ${String(offsetY - gap / 2)}px`;
      if (phase !== previousPhase) {
        if (translate) layer.style.transform = phase;
        else layer.style.backgroundPosition = phase;
        previousPhase = phase;
      }
    },
    dispose() {
      layer.remove();
    },
  };
}
