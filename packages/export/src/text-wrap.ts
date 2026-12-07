import { size, type as typography } from "@blanco/theme";

const CJK =
  /[\u2e80-\u2eff\u3000-\u303f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/u;

function isSpace(ch: string): boolean {
  return /\s/u.test(ch);
}

export function textWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    width += isSpace(ch) ? fontSize * 0.33 : CJK.test(ch) ? fontSize : fontSize * 0.62;
  }
  return width;
}

/**
 * Greedy word wrapping with a stable width model. Words stay whole while they fit; a word that
 * is wider than the line alone breaks without a hyphen. CJK text wraps per character.
 * [R-28 G-09, Q-03]
 */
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
  const lines = wrapText(value, inner, fontSize);
  const width = Math.max(1, ...lines.map((line) => textWidth(line, fontSize)));
  const height = Math.max(1, lines.length) * fontSize * typography.note.lineHeight;
  return {
    x: (boxWidth - width) / 2 - grow,
    y: (boxHeight - height) / 2 - grow,
    width: width + 2 * grow,
    height: height + 2 * grow,
  };
}

export function wrapText(text: string, maxWidth: number, fontSize: number): readonly string[] {
  if (!(maxWidth > 0) || !(fontSize > 0)) return text.split(/\r?\n/u);
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/u)) {
    if (paragraph.length === 0) {
      lines.push("");
      continue;
    }
    let line = "";
    let pendingSpace = false;
    const flush = (): void => {
      if (line.length > 0) lines.push(line);
      line = "";
      pendingSpace = false;
    };
    const place = (unit: string): void => {
      if (line.length === 0) {
        line = unit;
        pendingSpace = false;
        return;
      }
      const candidate = `${line}${pendingSpace ? " " : ""}${unit}`;
      if (textWidth(candidate, fontSize) <= maxWidth) {
        line = candidate;
        pendingSpace = false;
      } else {
        flush();
        line = unit;
      }
    };
    for (const token of paragraph.match(/\s+|[^\s]+/gu) ?? []) {
      if (/^\s+$/u.test(token)) {
        if (line.length > 0) pendingSpace = true;
        continue;
      }
      if (textWidth(token, fontSize) <= maxWidth) {
        place(token);
        continue;
      }
      flush();
      for (const ch of token) place(ch);
    }
    flush();
  }
  return lines;
}
