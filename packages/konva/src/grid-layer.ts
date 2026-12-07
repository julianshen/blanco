import type { ViewState } from "@blanco/editor";
import { defaultGrid, gridGap } from "@blanco/geometry";
import { color, size } from "@blanco/theme";

const radius = size["canvas.grid.dotSize"] / 2;
const line = size["canvas.grid.lineWidth"];
const spacing = size["canvas.grid.spacing"];
const maxOverscan = 8 * spacing;
const start = `calc(50% - ${String(line / 2)}px)`;
const end = `calc(50% + ${String(line / 2)}px)`;
const lines = (stroke: string): string =>
  ["to right", "to bottom"]
    .map(
      (direction) =>
        `linear-gradient(${direction}, transparent ${start}, ${stroke} ${start} ${end}, transparent ${end})`,
    )
    .join(", ");
const minorLines = lines(color["canvas.grid.lineMinor"]);
const majorLines = lines(color["canvas.grid.line"]);
const dots = `radial-gradient(circle at center, ${color["canvas.dot"]} ${String(radius - 0.25)}px, transparent ${String(radius + 0.25)}px)`;

interface GridState {
  gap: number;
  phase: string;
}

function createLayer(doc: Document, attribute: string): HTMLDivElement {
  const element = doc.createElement("div");
  element.setAttribute(attribute, "");
  element.setAttribute("aria-hidden", "true");
  Object.assign(element.style, {
    position: "absolute",
    pointerEvents: "none",
  });
  return element;
}

function place(element: HTMLDivElement, tile: number): void {
  const translate = tile <= maxOverscan * 4;
  element.style.inset = translate ? `-${String(tile)}px` : "0";
  element.style.willChange = translate ? "transform" : "";
  if (!translate) element.style.transform = "";
  element.style.backgroundSize = `${String(tile)}px ${String(tile)}px`;
  if (translate) {
    const origin = `${String(-tile / 2)}px`;
    element.style.backgroundPosition = `${origin} ${origin}`;
  }
}

/**
 * Compositor-painted grid under the Konva canvases: minor lines every 16 cu and major lines
 * every 64 cu, both anchored at the board origin and doubled when the projected gap thins.
 * Dots use one layer. [guideline v2 §3]
 */
export function mountGridLayer(container: HTMLElement): {
  update(view: ViewState): void;
  dispose(): void;
} {
  const doc = container.ownerDocument;
  const minor = createLayer(doc, "data-blanco-grid");
  const major = createLayer(doc, "data-blanco-grid-major");
  container.prepend(major);
  container.prepend(minor);
  const minorState: GridState = { gap: 0, phase: "" };
  const majorState: GridState = { gap: 0, phase: "" };
  let previousMode: string | undefined;

  const advance = (
    element: HTMLDivElement,
    state: GridState,
    tile: number,
    offsetX: number,
    offsetY: number,
  ): void => {
    const phaseOffsetX = offsetX % tile;
    const phaseOffsetY = offsetY % tile;
    if (tile !== state.gap) {
      // At high zoom a tile can exceed the viewport. Keep the layer viewport-sized there.
      place(element, tile);
      state.gap = tile;
      state.phase = "";
    }
    const translate = tile <= maxOverscan * 4;
    const phase = translate
      ? `translate(${String(phaseOffsetX)}px, ${String(phaseOffsetY)}px)`
      : `${String(phaseOffsetX - tile / 2)}px ${String(phaseOffsetY - tile / 2)}px`;
    if (phase !== state.phase) {
      if (translate) element.style.transform = phase;
      else element.style.backgroundPosition = phase;
      state.phase = phase;
    }
  };

  return {
    update({ camera, grid, presentation }: ViewState) {
      const mode = presentation ? "none" : (grid ?? defaultGrid).mode;
      if (mode !== previousMode) {
        minor.dataset["blancoGrid"] = mode;
        minor.style.backgroundImage =
          mode === "lines" ? minorLines : mode === "dots" ? dots : "none";
        major.style.backgroundImage = mode === "lines" ? majorLines : "none";
        major.style.display = mode === "lines" ? "" : "none";
        previousMode = mode;
      }
      if (mode === "none") return;
      const gap = gridGap(camera.zoom, spacing);
      advance(minor, minorState, gap, camera.offsetX, camera.offsetY);
      if (mode === "lines") advance(major, majorState, gap * 4, camera.offsetX, camera.offsetY);
    },
    dispose() {
      minor.remove();
      major.remove();
    },
  };
}
