import type { PaintItem, ShapePainter } from "@blanco/editor";
import { FIELD_HEIGHT, TABLE_HEADER, tableEntity, tableFields, tableHeight } from "./rules";

export const paintTable: ShapePainter = (node, detail) => {
  const { w } = node.pose;
  const fields = tableFields(node);
  const h = tableHeight(node, fields.length);
  const width = Math.max(0, w - 16);
  const result: PaintItem[] = [
    { kind: "rect", x: 0, y: 0, w, h, fill: "surface.panel", stroke: "border.strong" },
    {
      kind: "rect",
      x: 0,
      y: 0,
      w,
      h: TABLE_HEADER,
      fill: "surface.primarySubtle",
      stroke: "border.strong",
    },
    {
      kind: "text",
      x: 8,
      y: 0,
      w: width,
      h: TABLE_HEADER,
      text: tableEntity.accessibleName(node),
      size: "bodyStrong",
      weight: "bold",
      color: "text.primary",
    },
  ];
  if (detail === "summary") return result;
  for (const [index, field] of fields.entries()) {
    const y = TABLE_HEADER + index * FIELD_HEIGHT;
    if (index) result.push({ kind: "path", points: [0, y, w, y], stroke: "border.default" });
    result.push({
      kind: "text",
      x: 8,
      y,
      w: width,
      h: FIELD_HEIGHT,
      text: `${field.key ? "PK · " : ""}${field.name} · ${field.type}`,
      size: "caption",
      color: "text.primary",
    });
  }
  return result;
};
