import { size, type as typography } from "@blanco/theme";

import { fitLabelLines, textWidth } from "@blanco/geometry";
export { fitLabelLines, textWidth, wrapText } from "@blanco/geometry";

/** Rect around a centred, wrapped label, grown by `grow` on every side for a contrast patch. */
export function labelPatch(
  value: string,
  boxWidth: number,
  boxHeight: number,
  fontSize: number,
  padding: number,
  grow = size["label.patchGrow"],
): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  const inner = Math.max(0, boxWidth - 2 * padding);
  const lines = fitLabelLines(
    value,
    inner,
    boxHeight - 2 * padding,
    fontSize,
    fontSize * typography.note.lineHeight,
  );
  const width = Math.max(1, ...lines.map((line) => textWidth(line, fontSize)));
  const height = Math.max(1, lines.length) * fontSize * typography.note.lineHeight;
  return {
    x: (boxWidth - width) / 2 - grow,
    y: (boxHeight - height) / 2 - grow,
    width: width + 2 * grow,
    height: height + 2 * grow,
  };
}
