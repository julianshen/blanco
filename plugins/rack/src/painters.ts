import type { PaintItem, ShapePainter } from "@blanco/editor";
import { equipmentMount, nodeTitle, rackCapacity } from "./rack-data";

export const paintRoom: ShapePainter = (node, detail) => {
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
      h: 22,
      text: `${nodeTitle(node)} · floor plan`,
      size: "bodyStrong",
      weight: "bold",
      color: "text.primary",
    });
  }
  return items;
};

export const paintRack: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
  const cap = rackCapacity(node);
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
    items.push(
      {
        kind: "text",
        x: 8,
        y: 8,
        w: Math.max(0, w - 16),
        h: 22,
        text: nodeTitle(node),
        size: "bodyStrong",
        weight: "bold",
        color: "text.primary",
        align: "center",
      },
      {
        kind: "text",
        x: 8,
        y: 30,
        w: Math.max(0, w - 16),
        h: 18,
        text: `${String(cap)}U rack`,
        size: "caption",
        color: "text.secondary",
        align: "center",
      },
    );
  }
  return items;
};

export const paintEquipment: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
  const mount = equipmentMount(node);
  const heightU = typeof node.props["heightU"] === "number" ? node.props["heightU"] : 1;
  const face = typeof node.props["face"] === "string" ? node.props["face"] : "front";
  const items: PaintItem[] = [
    {
      kind: "rect",
      x: 0,
      y: 0,
      w,
      h,
      fill: mount ? "surface.primarySubtle" : "surface.panel",
      stroke: mount ? "action.primary" : "border.default",
      radius: 4,
    },
  ];
  if (detail === "full") {
    const slotText = mount
      ? `U${String(mount.startU)}–U${String(mount.startU + mount.heightU - 1)} · ${mount.face}`
      : `Unassigned · ${String(heightU)}U (${face})`;
    items.push(
      {
        kind: "text",
        x: 8,
        y: 4,
        w: Math.max(0, w - 16),
        h: 18,
        text: nodeTitle(node),
        size: "caption",
        weight: "bold",
        color: "text.primary",
      },
      {
        kind: "text",
        x: 8,
        y: 22,
        w: Math.max(0, w - 16),
        h: 16,
        text: slotText,
        size: "caption",
        color: "text.secondary",
      },
    );
  }
  return items;
};
