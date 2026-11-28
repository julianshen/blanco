import type { PaintItem, ShapePainter } from "@blanco/editor";
import { ARROW, BANDS, LIFELINE } from "./timeline";

export const paintParticipant: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
  const length = node.props[LIFELINE];
  const items: PaintItem[] = [
    {
      kind: "rect",
      x: 0,
      y: 0,
      w,
      h,
      fill: "surface.panel",
      stroke: "border.default",
      radius: 6,
    },
    {
      kind: "path",
      points: [w / 2, h, w / 2, h + (typeof length === "number" ? length : 330)],
      stroke: "border.strong",
      dash: [6, 4],
    },
  ];
  if (detail === "full") {
    items.push({
      kind: "text",
      x: 8,
      y: 8,
      w: Math.max(0, w - 16),
      h: Math.max(20, h - 16),
      text: node.texts["name"] ?? "Participant",
      size: "bodyStrong",
      weight: "bold",
      color: "text.primary",
      align: "center",
    });
  }
  return items;
};

export const paintActivation: ShapePainter = (node) => [
  {
    kind: "rect",
    x: 0,
    y: 0,
    w: node.pose.w,
    h: node.pose.h,
    fill: "surface.primarySubtle",
    stroke: "action.primary",
    radius: 3,
  },
];

export const paintFragment: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
  const kind = typeof node.props["kind"] === "string" ? node.props["kind"] : "alt";
  const items: PaintItem[] = [
    {
      kind: "rect",
      x: 0,
      y: 0,
      w,
      h,
      fill: "surface.panel",
      stroke: "border.strong",
      radius: 6,
    },
  ];
  if (detail === "full") {
    const title = node.texts["title"] ?? "";
    const header = title && title !== kind ? `${kind} · ${title}` : kind;
    items.push({
      kind: "text",
      x: 10,
      y: 6,
      w: Math.max(0, w - 20),
      h: 22,
      text: header,
      size: "caption",
      weight: "bold",
      color: "text.link",
    });
    const bands = node.props[BANDS];
    if (Array.isArray(bands)) {
      bands.forEach((band, index) => {
        if (!band || typeof band !== "object" || !("label" in band) || !("y" in band)) return;
        const { label, y } = band;
        if (typeof label !== "string" || typeof y !== "number") return;
        if (index > 0) {
          items.push({
            kind: "path",
            points: [0, y - 6, w, y - 6],
            stroke: "border.default",
            dash: [4, 4],
          });
        }
        items.push({
          kind: "text",
          x: 12,
          y,
          w: Math.max(0, w - 24),
          h: 18,
          text: `[${label}]`,
          size: "caption",
          color: "text.secondary",
        });
      });
    }
  }
  return items;
};

export const paintEvent: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
  const kind = node.props["kind"];
  const isReturn = kind === "return";
  const arrowY = h - 6;
  const items: PaintItem[] = [];
  const points = node.props[ARROW];
  if (
    Array.isArray(points) &&
    points.every((coordinate): coordinate is number => typeof coordinate === "number")
  ) {
    items.push({
      kind: "path",
      points,
      stroke: isReturn ? "text.secondary" : "text.primary",
      fill: isReturn ? "text.secondary" : "text.primary",
      arrow: "end",
      ...(isReturn ? { dash: [6, 4] } : {}),
    });
  }
  if (detail === "full") {
    items.push({
      kind: "text",
      x: 4,
      y: 0,
      w: Math.max(0, w - 8),
      h: Math.max(16, arrowY - 2),
      text: node.texts["label"] ?? "message",
      size: "caption",
      color: "text.primary",
      align: "center",
    });
  }
  return items;
};
