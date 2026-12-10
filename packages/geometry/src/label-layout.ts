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

/** Lines visible in a fixed-height box, with the final line marked if more text follows. */
export function fitLabelLines(
  text: string,
  width: number,
  height: number,
  fontSize: number,
  lineHeight: number,
): readonly string[] {
  const count = Math.floor(height / lineHeight);
  if (count < 1 || width <= 0) return [];
  const lines = wrapText(text, width, fontSize);
  if (lines.length <= count) return lines;
  const visible = lines.slice(0, count);
  const chars = Array.from(visible[count - 1] ?? "");
  const first = chars[0] ?? "";
  // The ellipsis occupies an em. Keep the identifying initial in narrow labels.
  if (first && textWidth(first, fontSize) + fontSize > width) {
    visible[count - 1] = textWidth(first, fontSize) <= width ? first : "";
    return visible;
  }
  let used = textWidth(chars.join(""), fontSize) + fontSize;
  while (chars.length && used > width) used -= textWidth(chars.pop() ?? "", fontSize);
  visible[count - 1] = width >= fontSize ? chars.join("").trimEnd() + "…" : "";
  return visible;
}
