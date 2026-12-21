import type { PaintItem } from "@blanco/editor";
import { connectorPath, isOutlineShape, shapeLabelBox, shapeOutline } from "@blanco/geometry";
import { stickyLayout, type Point, type SceneNode, type SceneEdge } from "@blanco/model";
import { connectorInk, color, font, shadow, size, type as typography } from "@blanco/theme";
import type { ColorToken, TypeToken } from "@blanco/theme";
import type { DetailLevel } from "./render-plan";
import {
  closedFill,
  hatchLine,
  hatchSize,
  readableInk,
  stickyFill,
  stickyNeedsBorder,
  styleColor,
} from "./fill-style";
import { fitLabelLines, labelPatch, textWidth, wrapText } from "./text-wrap";

/** Portable paint descriptions keep style tests independent of a browser canvas. [draft] */
export interface Paint {
  readonly kind: "Rect" | "Ellipse" | "Line" | "Text" | "Arrow";
  readonly attrs: Readonly<Record<string, string | number | boolean | readonly number[]>>;
  readonly hatch?: { readonly size: number; readonly line: string };
}
function token(value: unknown, fallback: ColorToken): string {
  return typeof value === "string" && Object.hasOwn(color, value)
    ? color[value as ColorToken]
    : color[fallback];
}
function typeStyle(value: unknown) {
  return typeof value === "string" && Object.hasOwn(typography, value)
    ? typography[value as TypeToken]
    : typography.body;
}

/** Maps non-image PaintPort items to portable Konva-compatible Paint descriptions. [arch p10; draft] */
export function paintItemToPaint(item: Exclude<PaintItem, { readonly kind: "image" }>): Paint {
  const defaultStroke = size.space["1"] / 2;
  switch (item.kind) {
    case "rect":
      return {
        kind: "Rect",
        attrs: {
          x: item.x,
          y: item.y,
          width: item.w,
          height: item.h,
          fill: token(item.fill, "text.primary"),
          fillEnabled: item.fill !== undefined,
          stroke: token(item.stroke, "text.primary"),
          strokeWidth: item.strokeWidth ?? defaultStroke,
          strokeEnabled: item.stroke !== undefined,
          cornerRadius: item.radius ?? 0,
          ...(item.dash ? { dash: [...item.dash] } : {}),
        },
      };
    case "ellipse":
      return {
        kind: "Ellipse",
        attrs: {
          x: item.cx,
          y: item.cy,
          radiusX: item.rx,
          radiusY: item.ry,
          fill: token(item.fill, "text.primary"),
          fillEnabled: item.fill !== undefined,
          stroke: token(item.stroke, "text.primary"),
          strokeWidth: item.strokeWidth ?? defaultStroke,
          strokeEnabled: item.stroke !== undefined,
        },
      };
    case "path":
      return {
        kind: item.arrow ? "Arrow" : "Line",
        attrs: {
          points: [...item.points],
          closed: item.closed ?? false,
          fill: token(item.fill, "text.primary"),
          fillEnabled: item.fill !== undefined,
          stroke: token(item.stroke, "text.primary"),
          strokeWidth: item.strokeWidth ?? defaultStroke,
          strokeEnabled: item.stroke !== undefined,
          ...(item.dash ? { dash: [...item.dash] } : {}),
          ...(item.arrow
            ? {
                pointerAtBeginning: item.arrow === "start" || item.arrow === "both",
                pointerAtEnding: item.arrow === "end" || item.arrow === "both",
                pointerLength: size.space["2"],
                pointerWidth: size.space["2"],
              }
            : {}),
        },
      };
    case "text": {
      const ts = typeStyle(item.size);
      const bold = item.weight === "bold" || (item.weight === undefined && ts.weight >= 600);
      return {
        kind: "Text",
        attrs: {
          x: item.x,
          y: item.y,
          width: item.w,
          height: item.h,
          text: item.text,
          fontSize: ts.size,
          fontFamily: font.ui,
          fontStyle: bold ? "bold" : "normal",
          fill: token(item.color, "text.primary"),
          align: item.align ?? "left",
          verticalAlign: "middle",
          wrap: "word",
        },
      };
    }
  }
}
/** Natural dimensions for a click-created text block, using the painter's wrapping metrics. */
export function textBoxSize(value: string, maxWidth: number): { w: number; h: number } {
  const padding = size["shape.labelInset"] * 2;
  const style = typography["canvas.m"];
  const lines = wrapText(value, maxWidth - padding, style.size);
  const width = lines.reduce((w, line) => Math.max(w, textWidth(line, style.size)), 1);
  return {
    w: Math.min(maxWidth, Math.ceil(width + padding)),
    h: Math.ceil(lines.length * style.size * style.lineHeight + padding),
  };
}

function text(value: string, w: number, h: number, wrap = true): Paint {
  const padding = size["shape.labelInset"];
  const style = typography["canvas.m"];
  const lines = wrap ? wrapText(value, w - 2 * padding, style.size) : [value];
  return {
    kind: "Text",
    attrs: {
      text: lines.join("\n"),
      width: w,
      height: h,
      padding,
      fontSize: style.size,
      fontFamily: font.ui,
      lineHeight: style.lineHeight,
      fill: color["text.primary"],
      verticalAlign: "middle",
      wrap: "word",
    },
  };
}

function fittedText(
  label: string,
  w: number,
  h: number,
  padding: number = size["shape.labelInset"],
): Paint {
  const style = typography["canvas.m"];
  const lines = fitLabelLines(
    label,
    w - 2 * padding,
    h - 2 * padding,
    style.size,
    style.size * style.lineHeight,
  );
  const paint = text(lines.join("\n"), w, h, false);
  return { ...paint, attrs: { ...paint.attrs, padding, wrap: "none" } };
}

/** Core object painters; asset and unregistered views use an explicit placeholder. [arch p7; draft] */
export function nodePaint(
  node: SceneNode,
  detail: DetailLevel,
  creatorName?: string,
  hideStickyBody = false,
): readonly Paint[] {
  if (node.type !== "core.sticky" || detail === "placeholder") return coreNodePaint(node, detail);

  const padding = size["sticky.padding"];
  const note = typography.note;
  const footer = typography.metadata;
  const footerHeight = footer.size * footer.lineHeight;
  const { height, lines } = stickyLayout(
    node,
    padding,
    note.size,
    note.size * note.lineHeight,
    footerHeight,
  );
  const paints = [
    ...coreNodePaint({ ...node, texts: {}, pose: { ...node.pose, h: height } }, detail),
  ];
  if (detail !== "full") return paints;

  const width = node.pose.w - 2 * padding;
  if (width <= 0) return paints;
  const sticky = stickyFill(node.props["color"]);
  const ink = readableInk(sticky);
  if (lines.length && !hideStickyBody) {
    paints.push({
      kind: "Text",
      attrs: {
        text: lines.join("\n"),
        x: padding,
        y: padding,
        width,
        fontSize: note.size,
        fontFamily: font.ui,
        lineHeight: note.lineHeight,
        fill: ink,
        wrap: "none",
      },
    });
  }
  const name = node.createdBy === undefined ? undefined : creatorName?.trim();
  if (name) {
    const footerY = height - padding - footerHeight;
    paints.push({
      kind: "Text",
      attrs: {
        text: name,
        x: padding,
        y: footerY,
        width,
        height: footerHeight,
        fontFamily: font.ui,
        fontSize: footer.size,
        lineHeight: footer.lineHeight,
        fill: ink,
        wrap: "none",
      },
    });
  }
  return paints;
}

function coreNodePaint(node: SceneNode, detail: DetailLevel): readonly Paint[] {
  const { w, h } = node.pose;
  const base = {
    width: w,
    height: h,
    stroke: token(node.props["stroke"], "border.strong"),
    strokeWidth: size.space["1"] / 2,
    fill: token(node.props["fill"], "surface.panel"),
    fillEnabled: node.props["fill"] !== null,
    strokeEnabled: node.props["stroke"] !== null,
  };
  const label = node.texts["label"] ?? node.texts["body"] ?? node.texts["title"] ?? "";
  const labelled = (shape: Paint): readonly Paint[] =>
    detail === "full" && label.length ? [shape, text(label, w, h)] : [shape];
  const filled = (shape: Paint, box = { x: 0, y: 0, w, h }): readonly Paint[] => {
    const style = closedFill(node.props);
    const layers: Paint[] = [];
    if (style.visible) {
      layers.push({
        ...shape,
        attrs: {
          ...shape.attrs,
          fillEnabled: true,
          strokeEnabled: false,
          fill: style.fill,
          opacity: style.opacity,
        },
        ...(style.hatch ? { hatch: { size: hatchSize, line: hatchLine(style.fill) } } : {}),
      });
    }
    layers.push({ ...shape, attrs: { ...shape.attrs, fillEnabled: false } });
    if (detail !== "full" || !label) return layers;
    const padding = isOutlineShape(node.type) ? 0 : size["shape.labelInset"];
    const textPaint = fittedText(label, box.w, box.h, padding);
    if (!textPaint.attrs["text"]) return layers;
    if (style.patch) {
      const backing =
        style.ink === color["text.onCustomLight"] ? color["surface.panel"] : style.effective;
      const patch = labelPatch(label, box.w, box.h, typography.note.size, padding);
      layers.push({
        kind: "Rect",
        attrs: {
          ...patch,
          x: box.x + patch.x,
          y: box.y + patch.y,
          fill: backing,
        },
      });
    }
    layers.push({
      ...textPaint,
      attrs: { ...textPaint.attrs, x: box.x, y: box.y, fill: style.ink, align: "center" },
    });
    return layers;
  };
  if (detail !== "placeholder" && isOutlineShape(node.type)) {
    const points = shapeOutline(node.type, w, h).flatMap(({ x, y }) => [x, y]);
    return filled(
      { kind: "Line", attrs: { ...base, points, closed: true } },
      shapeLabelBox(node.type, w, h),
    );
  }
  if (detail !== "placeholder")
    switch (node.type) {
      case "core.sticky": {
        const fill = stickyFill(node.props["color"]);
        const bordered = stickyNeedsBorder(fill);
        return labelled({
          kind: "Rect",
          attrs: {
            ...base,
            fill,
            fillEnabled: true,
            stroke: bordered ? color["border.default"] : fill,
            strokeEnabled: bordered,
            strokeWidth: bordered ? 1 : 0,
            cornerRadius: size.radius.sticky,
            ...(detail === "full"
              ? {
                  shadowColor: shadow["canvas.sticky"].color,
                  shadowOpacity: shadow["canvas.sticky"].opacity,
                  shadowBlur: shadow["canvas.sticky"].blur,
                  shadowOffsetY: shadow["canvas.sticky"].offsetY,
                  shadowForStrokeEnabled: false,
                }
              : {}),
          },
        });
      }
      case "core.rect":
        return filled({
          kind: "Rect",
          attrs: { ...base, cornerRadius: size.radius.shape },
        });
      case "core.ellipse":
        return filled({
          kind: "Ellipse",
          attrs: { ...base, x: w / 2, y: h / 2, radiusX: w / 2, radiusY: h / 2 },
        });
      case "core.diamond":
        return filled({
          kind: "Line",
          attrs: { ...base, points: [w / 2, 0, w, h / 2, w / 2, h, 0, h / 2], closed: true },
        });
      case "core.text":
        return detail === "full"
          ? [fittedText(node.texts["body"] ?? "", w, h)]
          : [
              {
                kind: "Rect",
                attrs: {
                  ...base,
                  fill: color["surface.sunken"],
                  fillEnabled: true,
                  strokeEnabled: false,
                },
              },
            ];
      case "core.freehand": {
        const opacity = node.props["highlighter"] === true ? size["marker.opacity"] : 1;
        const rawPoints = node.props["points"];
        const points = Array.isArray(rawPoints) ? (rawPoints as readonly number[]) : [];
        const stroke = styleColor(node.props["stroke"], "text.primary");
        const strokeWidth =
          typeof node.props["width"] === "number" ? node.props["width"] : size.space["1"] / 2;
        if (points.length === 2) {
          return [
            {
              kind: "Ellipse",
              attrs: {
                x: typeof points[0] === "number" ? points[0] : 0,
                y: typeof points[1] === "number" ? points[1] : 0,
                opacity,
                radiusX: strokeWidth / 2,
                radiusY: strokeWidth / 2,
                fill: stroke,
                strokeEnabled: false,
              },
            },
          ];
        }
        return [
          {
            kind: "Line",
            attrs: {
              opacity,
              points,
              stroke,
              strokeWidth,
              lineCap: "round",
              lineJoin: "round",
              tension: size["pen.tension"],
            },
          },
        ];
      }
      case "core.section": {
        return [
          {
            kind: "Rect",
            attrs: {
              ...base,
              fill: color["surface.panel"],
              fillEnabled: true,
              stroke: color["border.strong"],
              strokeEnabled: true,
              strokeWidth: 1,
              strokeScaleEnabled: false,
              cornerRadius: size.radius.frame,
            },
          },
        ];
      }
      case "core.group":
        return [];
    }
  return [
    {
      kind: "Rect",
      attrs: {
        ...base,
        fill: color["surface.sunken"],
        fillEnabled: true,
        stroke: color["border.strong"],
        dash: [size.space["1"], size.space["1"]],
      },
    },
    text(node.type, w, h, false),
  ];
}
/** Shared path and open arrowheads for committed edges and drag previews. */
export function connectorPaint(
  props: Readonly<Record<string, unknown>>,
  a: Point,
  b: Point,
  core = true,
): Paint[] {
  const arrowStart = props["startArrow"] === "arrow",
    arrowEnd = props["endArrow"] === "arrow";
  const path = connectorPath(a, b, props["route"] === "elbow");
  const points = path.flatMap(({ x, y }) => [x, y]);
  const ink = connectorInk(core ? props : {});
  const paints: Paint[] = [
    {
      kind: !core && (arrowStart || arrowEnd) ? "Arrow" : "Line",
      attrs: {
        points,
        stroke: ink.stroke,
        fill: ink.stroke,
        strokeWidth: ink.width,
        ...(ink.dash.length > 0 && { dash: ink.dash }),
        pointerAtBeginning: arrowStart,
        pointerAtEnding: arrowEnd,
        pointerLength: size.space["2"],
        pointerWidth: size.space["2"],
      },
    },
  ];
  if (core) {
    const marker = (tip: Point, neighbours: readonly Point[]): void => {
      const next = neighbours.find((point) => point.x !== tip.x || point.y !== tip.y);
      if (!next) return;
      const angle = Math.atan2(next.y - tip.y, next.x - tip.x);
      const length = ink.arrowLength;
      const wings = [angle - Math.PI / 6, angle + Math.PI / 6].map((direction) => [
        tip.x + length * Math.cos(direction),
        tip.y + length * Math.sin(direction),
      ]);
      paints.push({
        kind: "Line",
        attrs: {
          points: [...(wings[0] ?? []), tip.x, tip.y, ...(wings[1] ?? [])],
          stroke: ink.stroke,
          strokeWidth: ink.width,
          lineCap: "round",
          lineJoin: "round",
        },
      });
    };
    if (arrowStart) marker(a, path);
    if (arrowEnd) marker(b, [...path].reverse());
  }
  return paints;
}
/** Edges are painted in world coordinates after nodes, with canonical core arrow props. [E-04; draft] */
export function edgePaint(
  edge: SceneEdge,
  a: Point,
  b: Point,
  detail: DetailLevel,
): readonly Paint[] {
  const paints = connectorPaint(edge.props, a, b, edge.type === "core.connector");
  const label = edge.texts["label"];
  if (detail === "full" && label)
    paints.push({
      kind: "Text",
      attrs: {
        ...text(label, 240, 48).attrs,
        x: (a.x + b.x) / 2 - 120,
        y: (a.y + b.y) / 2 - 24,
        align: "center",
      },
    });
  return paints;
}
