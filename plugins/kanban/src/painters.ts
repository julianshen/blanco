import type { PaintItem, ShapePainter } from "@blanco/editor";

export const paintKanbanBoard: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
  const items: PaintItem[] = [
    {
      kind: "rect",
      x: 0,
      y: 0,
      w,
      h,
      fill: "surface.canvas",
      stroke: "border.default",
      radius: 8,
    },
  ];
  if (detail === "full") {
    items.push({
      kind: "text",
      x: 12,
      y: 8,
      w: Math.max(0, w - 24),
      h: 32,
      text: node.texts["title"] ?? "Board",
      size: "heading",
      weight: "bold",
      color: "text.primary",
    });
  }
  return items;
};

export const paintKanbanColumn: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
  const items: PaintItem[] = [
    {
      kind: "rect",
      x: 0,
      y: 0,
      w,
      h,
      fill: "surface.panel",
      stroke: "border.default",
      radius: 8,
    },
  ];
  if (detail === "full") {
    items.push({
      kind: "text",
      x: 12,
      y: 8,
      w: Math.max(0, w - 24),
      h: 28,
      text: node.texts["title"] ?? "Column",
      size: "bodyStrong",
      weight: "bold",
      color: "text.primary",
    });
  }
  return items;
};

export const paintKanbanCard: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
  const items: PaintItem[] = [
    {
      kind: "rect",
      x: 0,
      y: 0,
      w,
      h,
      fill: "surface.canvas",
      stroke: "border.default",
      radius: 6,
    },
  ];
  if (detail === "full") {
    const taskId = typeof node.props["taskId"] === "string" ? node.props["taskId"] : "";
    const title = node.texts["title"] ?? "Card";
    if (taskId) {
      items.push({
        kind: "text",
        x: 10,
        y: 6,
        w: Math.max(0, w - 20),
        h: 18,
        text: taskId,
        size: "caption",
        color: "text.secondary",
      });
    }
    items.push({
      kind: "text",
      x: 10,
      y: taskId ? 24 : 10,
      w: Math.max(0, w - 20),
      h: Math.max(20, h - (taskId ? 30 : 20)),
      text: title,
      size: "bodyStrong",
      weight: "bold",
      color: "text.primary",
    });
  }
  return items;
};
