import { color, MIN_TEXT_CONTRAST, type ColorToken } from "@blanco/theme";

function rgb(hex: string): readonly number[] {
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255);
}

function luminance(hex: string): number {
  const weights = [0.2126, 0.7152, 0.0722];
  return rgb(hex).reduce((sum, channel, index) => {
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return sum + linear * (weights[index] ?? 0);
  }, 0);
}

const MIN_STICKY_BORDER_CONTRAST = 1.15;

/** WCAG relative-luminance contrast ratio between two `#rrggbb` colours. */
export function contrastRatio(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/**
 * Strongest legible ink for an arbitrary fill. `text.primary` and `text.onPrimary` win when one
 * reaches 4.5:1; otherwise the last-resort `text.onCustomLight` is used. [guideline v2 §3.1]
 */
export function readableInk(background: string): string {
  const primary = contrastRatio(color["text.primary"], background);
  const onPrimary = contrastRatio(color["text.onPrimary"], background);
  if (Math.max(primary, onPrimary) >= MIN_TEXT_CONTRAST)
    return primary >= onPrimary ? color["text.primary"] : color["text.onPrimary"];
  return color["text.onCustomLight"];
}

/** Sticky and image resting border: only when the fill is nearly invisible on the panel. */
export function stickyNeedsBorder(fill: string): boolean {
  return contrastRatio(fill, color["surface.panel"]) < MIN_STICKY_BORDER_CONTRAST;
}

function blend(front: string, back: string, alpha: number): string {
  const behind = rgb(back);
  return (
    "#" +
    rgb(front)
      .map((value, index) => {
        const channel = value * alpha + (behind[index] ?? 0) * (1 - alpha);
        return Math.round(channel * 255)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}

export function styleColor(value: unknown, fallback: ColorToken): string {
  if (typeof value !== "string") return color[fallback];
  if (value.length === 7 && /^#[0-9a-f]{6}$/u.test(value)) return value;
  return Object.hasOwn(color, value) ? color[value as ColorToken] : color[fallback];
}

export function stickyFill(value: unknown): string {
  return styleColor(
    typeof value === "string" && !value.startsWith("#") ? `sticky.${value}` : value,
    "sticky.yellow",
  );
}

interface ClosedFill {
  readonly fill: string;
  readonly visible: boolean;
  readonly opacity: number;
  readonly effective: string;
  readonly hatch: boolean;
  readonly ink: string;
  /** True when the variable backing needs an opaque fill: hatching or transparency. */
  readonly patch: boolean;
}

export function closedFill(props: Readonly<Record<string, unknown>>): ClosedFill {
  const fill = styleColor(props["fill"], "surface.panel");
  const pattern = props["fillPattern"];
  const amount = props["fillOpacity"];
  const opacity = amount === 25 || amount === 50 || amount === 75 ? amount / 100 : 1;
  const visible =
    pattern === "solid" || pattern === "hatch" || (pattern !== "none" && props["fill"] !== null);
  const effective = visible
    ? blend(fill, color["surface.canvas"], opacity)
    : color["surface.canvas"];
  const ink = readableInk(effective);
  return {
    fill,
    visible,
    opacity,
    effective,
    hatch: pattern === "hatch",
    ink,
    patch: visible && (pattern === "hatch" || opacity < 1),
  };
}

export const hatchSize = 8;

export function hatchLine(fill: string): string {
  return blend(readableInk(fill), fill, 0.28);
}
