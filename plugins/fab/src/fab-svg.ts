import type { PaintItem } from "@blanco/editor";
import { color, type as typography, type ColorToken, type TypeToken } from "@blanco/theme";

function xml(text: string): string {
  let clean = "";
  for (const char of text) {
    const cp = char.codePointAt(0) ?? 0;
    if (
      cp === 9 ||
      cp === 10 ||
      cp === 13 ||
      (cp >= 0x20 && cp <= 0xd7ff) ||
      (cp >= 0xe000 && cp <= 0xfffd) ||
      cp >= 0x10000
    )
      clean += char;
  }
  return clean
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function ink(token: string | undefined): string {
  return token && Object.hasOwn(color, token) ? color[token as ColorToken] : "none";
}

function dash(pattern: readonly number[] | undefined): string {
  return pattern ? ` stroke-dasharray="${pattern.join(" ")}"` : "";
}

/** Serialize the rectangle, label and directed path items used by the Fab painters. */
export function fabSvg(items: readonly PaintItem[]): string {
  return items
    .map((item) => {
      if (item.kind === "rect") {
        return `<rect x="${String(item.x)}" y="${String(item.y)}" width="${String(item.w)}" height="${String(item.h)}" rx="${String(item.radius ?? 0)}" fill="${ink(item.fill)}" stroke="${ink(item.stroke)}"${dash(item.dash)}/>`;
      }
      if (item.kind === "text") {
        const style =
          item.size && Object.hasOwn(typography, item.size)
            ? typography[item.size as TypeToken]
            : typography.caption;
        const align = item.align ?? "left";
        const x = item.x + (align === "center" ? item.w / 2 : align === "right" ? item.w : 0);
        const anchor = align === "center" ? "middle" : align === "right" ? "end" : "start";
        return `<text x="${String(x)}" y="${String(item.y + item.h / 2)}" dominant-baseline="central" text-anchor="${anchor}" font-size="${String(style.size)}" font-weight="${item.weight ?? "normal"}" fill="${ink(item.color)}">${xml(item.text)}</text>`;
      }
      if (item.kind === "path") {
        const [x1, y1, x2, y2] = item.points;
        if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) return "";
        const line = `<polyline points="${item.points.join(" ")}" fill="none" stroke="${ink(item.stroke)}"${dash(item.dash)}/>`;
        if (item.arrow !== "end") return line;
        const angle = Math.atan2(y2 - y1, x2 - x1) * (180 / Math.PI);
        const transform = `translate(${String(x2)} ${String(y2)}) rotate(${String(angle)})`;
        return (
          line +
          `<path d="M0 0 L-8 -4 L-8 4 Z" transform="${transform}" fill="${ink(item.fill ?? item.stroke)}"/>`
        );
      }
      return "";
    })
    .join("");
}
