import type { PaintItem, ShapePainter } from "@blanco/editor";

export const paintOrgDepartment: ShapePainter = (node, detail) => {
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
      text: node.texts["name"] ?? "Department",
      size: "bodyStrong",
      weight: "bold",
      color: "text.primary",
    });
  }
  return items;
};

export const paintOrgPerson: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
  const items: PaintItem[] = [
    {
      kind: "rect",
      x: 0,
      y: 0,
      w,
      h,
      fill: "surface.primarySubtle",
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
      h: Math.max(20, h - 16),
      text: node.texts["name"] ?? "Person",
      size: "body",
      color: "text.primary",
    });
  }
  return items;
};

export const paintOrgPosition: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
  const vacant = typeof node.props["personId"] !== "string";
  const items: PaintItem[] = [
    {
      kind: "rect",
      x: 0,
      y: 0,
      w,
      h,
      fill: "surface.panel",
      stroke: vacant ? "border.default" : "action.primary",
      radius: 8,
    },
  ];
  if (detail === "full") {
    items.push({
      kind: "text",
      x: 12,
      y: 10,
      w: Math.max(0, w - 24),
      h: 32,
      text: node.texts["title"] ?? "Position",
      size: "bodyStrong",
      weight: "bold",
      color: "text.primary",
    });
    items.push({
      kind: "text",
      x: 12,
      y: 44,
      w: Math.max(0, w - 24),
      h: 24,
      text: vacant ? "Vacant" : "Assigned",
      size: "caption",
      color: vacant ? "text.warning" : "text.secondary",
    });
  }
  return items;
};
