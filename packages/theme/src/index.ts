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
