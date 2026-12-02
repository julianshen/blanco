import type { SceneNode } from "./scene";

/** Portable R-28 sticky dimensions, kept in sync with the rendered theme tokens. */
export const STICKY_GEOMETRY = {
  edge: 160,
  padding: 16,
  textSize: 16,
  lineHeight: 24,
  footerHeight: 16,
} as const;

const wideGlyph =
  /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff00-\uffef\p{Extended_Pictographic}]/u;

function glyphWidth(glyph: string): number {
  if (/\p{Mark}/u.test(glyph)) return 0;
  if (wideGlyph.test(glyph)) return 1;
  if (/[MW@%]/u.test(glyph)) return 0.92;
  if (/[ilI.,'!:;|]/u.test(glyph)) return 0.34;
  return 0.62;
}

/** Portable board-text layout. Widths are conservative em advances so the
 * visible sticky bounds do not depend on a font downloaded to one browser. */
export function stickyLayout(
  node: SceneNode,
  padding: number,
  fontSize: number,
  lineHeight: number,
  footerHeight: number,
): { readonly height: number; readonly lines: readonly string[] } {
  const limit = Math.max(1, (node.pose.w - 2 * padding) / fontSize);
  const body = node.texts["body"] ?? "";
  const lines = body
    ? body.split(/\r?\n/u).flatMap((paragraph) => {
        const result: string[] = [];
        let line = "";
        let used = 0;
        let space = false;
        const append = (part: string, width: number) => {
          const gap = space && line ? 0.33 : 0;
          if (line && used + gap + width > limit) {
            result.push(line);
            line = "";
            used = 0;
          }
          if (line && gap) {
            line += " ";
            used += gap;
          }
          line += part;
          used += width;
          space = false;
        };
        for (const part of paragraph.match(/\s+|[^\s]+/gu) ?? []) {
          if (/^\s/u.test(part)) {
            space = true;
            continue;
          }
          const glyphs = Array.from(part);
          const width = glyphs.reduce((sum, glyph) => sum + glyphWidth(glyph), 0);
          if (width <= limit) append(part, width);
          else {
            if (line) {
              result.push(line);
              line = "";
              used = 0;
            }
            space = false;
            for (const glyph of glyphs) append(glyph, glyphWidth(glyph));
          }
        }
        result.push(line);
        return result;
      })
    : [];
  const reserved = node.createdBy === undefined ? 0 : footerHeight;
  return {
    lines,
    height: Math.max(
      node.pose.h,
      lines.length || reserved ? 2 * padding + lines.length * lineHeight + reserved : 0,
    ),
  };
}
