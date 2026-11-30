import type { PaintItem } from "@blanco/editor";
import { color, type as typography, type ColorToken, type TypeToken } from "@blanco/theme";

function ink(token: string | undefined): string {
  return token && Object.hasOwn(color, token) ? color[token as ColorToken] : "none";
}

function escapeLabel(label: string): string {
  return label.replace(/[&<>]/gu, (char) => {
    if (char === "&") return "&amp;";
    return char === "<" ? "&lt;" : "&gt;";
  });
}

export function sequenceSvg(items: readonly PaintItem[]): string {
  return items
    .map((item) => {
      switch (item.kind) {
        case "rect":
          return `<rect x="${String(item.x)}" y="${String(item.y)}" width="${String(item.w)}" height="${String(item.h)}" rx="${String(item.radius ?? 0)}" fill="${ink(item.fill)}" stroke="${ink(item.stroke)}"/>`;
        case "text": {
          const style =
            item.size && Object.hasOwn(typography, item.size)
              ? typography[item.size as TypeToken]
              : typography.caption;
          const centred = item.align === "center";
          const x = centred ? item.x + item.w / 2 : item.x;
          return `<text x="${String(x)}" y="${String(item.y + item.h / 2)}" dominant-baseline="central" text-anchor="${centred ? "middle" : "start"}" font-size="${String(style.size)}" font-weight="${item.weight ?? "normal"}" fill="${ink(item.color)}">${escapeLabel(item.text)}</text>`;
        }
        case "path": {
          const dash = item.dash ? ` stroke-dasharray="${item.dash.join(" ")}"` : "";
          const line = `<polyline points="${item.points.join(" ")}" fill="none" stroke="${ink(item.stroke)}"${dash}/>`;
          const [x1, y1, x2, y2] = item.points.slice(-4);
          if (
            item.arrow !== "end" ||
            x1 === undefined ||
            y1 === undefined ||
            x2 === undefined ||
            y2 === undefined
          )
            return line;
          const degrees = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
          return (
            line +
            `<path d="M0 0 L-8 -4 L-8 4 Z" transform="translate(${String(x2)} ${String(y2)}) rotate(${String(degrees)})" fill="${ink(item.fill ?? item.stroke)}"/>`
          );
        }
        case "ellipse":
        case "image":
          return "";
      }
    })
    .join("");
}
