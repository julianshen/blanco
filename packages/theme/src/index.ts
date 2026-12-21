import { breakpoint, color, motion, size, type } from "./tokens";

export { breakpoint, color, motion, size, type };
export { font, shadow } from "./tokens";

/** Token key for `color`. [draft] */
export type ColorToken = keyof typeof color;
/** Token key for `size`. [draft] */
export type SizeToken = keyof typeof size;
/** Token key for `type`. [draft] */
export type TypeToken = keyof typeof type;
/** Token key for `breakpoint`. [draft] */
export type BreakpointToken = keyof typeof breakpoint;
/** Token key for `motion`. [draft] */
export type MotionToken = keyof typeof motion;

/** Returns the hex value of a semantic colour token. [draft] */
export function colorValue(name: ColorToken): string {
  return color[name];
}

/** WCAG minimum contrast ratio for normal-size text. */
export const MIN_TEXT_CONTRAST = 4.5;

/** Minimum contrast between sticky paper and the canvas before adding a border. */
export const MIN_STICKY_BORDER_CONTRAST = size["sticky.borderContrast"];

/** Resolve document connector styling identically for the stage, previews and exports. [B08; draft] */
export function connectorInk(props: Readonly<Record<string, unknown>>): {
  stroke: string;
  width: number;
  dash: number[];
  arrowLength: number;
} {
  const step = props["strokeWidth"];
  const width = size[`pen.width.${step === "thin" || step === "thick" ? step : "medium"}`];
  const token = props["stroke"];
  const stroke =
    typeof token === "string" && Object.hasOwn(color, token)
      ? color[token as ColorToken]
      : color["border.strong"];
  const pattern = props["dash"];
  const dash =
    pattern === "dashed" ? [width * 3, width * 2] : pattern === "dotted" ? [width, width * 2] : [];
  return { stroke, width, dash, arrowLength: (size.space["3"] * width) / size["pen.width.medium"] };
}
