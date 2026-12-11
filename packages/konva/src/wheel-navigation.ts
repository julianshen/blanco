import { size } from "@blanco/theme";
import type { GridPreferences } from "@blanco/geometry";
type WheelInput = Pick<
  WheelEvent,
  "deltaX" | "deltaY" | "deltaMode" | "ctrlKey" | "metaKey" | "shiftKey"
>;
export function wheelNavigation(
  mode: GridPreferences["wheel"],
  event: WheelInput,
  pageHeight: number,
): { factor: number } | { dx: number; dy: number } {
  const unit = event.deltaMode === 1 ? size.space["4"] : event.deltaMode === 2 ? pageHeight : 1;
  const x = event.deltaX * unit,
    y = event.deltaY * unit;
  const modified = event.ctrlKey || event.metaKey;
  const pinch =
    event.ctrlKey &&
    (!Number.isInteger(event.deltaY) || (event.deltaMode === 0 && Math.abs(event.deltaY) < 50));
  if (mode === "mouse") {
    if (modified && !pinch) return { dx: 0, dy: -y };
    if (!pinch && event.shiftKey) return { dx: -(x || y), dy: 0 };
  } else if (!modified) return { dx: -x, dy: -y };
  return { factor: Math.exp(-Math.max(-1000, Math.min(1000, y)) * 0.002) };
}
