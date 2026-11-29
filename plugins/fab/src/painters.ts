import type { PaintItem, ShapePainter } from "@blanco/editor";
import { hidesLayer } from "./canvas-view";
import type { FabRulesOptions } from "./rules";
import { degreesOf, nodeClearance, nodeName, nodeUnit } from "./fab-data";

export const paintPlan: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
  const unit = nodeUnit(node);
  const ver = typeof node.props["planVersion"] === "string" ? node.props["planVersion"] : "1";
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
      text: `${nodeName(node)} · v${ver} · Units: ${unit}`,
      size: "bodyStrong",
      weight: "bold",
      color: "text.primary",
    });
  }
  if (detail === "full") {
    items.push({
      kind: "text",
      x: 12,
      y: 30,
      w: Math.max(0, w - 24),
      h: 18,
      text: "Maintenance clearance (dashed) · Material route (arrow)",
      size: "caption",
      color: "text.secondary",
    });
  }
  return items;
};

export const paintArea: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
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
    items.push({
      kind: "text",
      x: 10,
      y: 6,
      w: Math.max(0, w - 20),
      h: 20,
      text: nodeName(node),
      size: "caption",
      weight: "bold",
      color: "text.secondary",
    });
  }
  return items;
};

export function equipmentPainter(options: FabRulesOptions): ShapePainter {
  return (node, detail) => {
    const { w, h, r } = node.pose;
    const clearance = nodeClearance(node, options);
    const unit = nodeUnit(node, options.defaultUnit);
    const items: PaintItem[] = [];
    if (clearance > 0 && !hidesLayer(node, "clearance")) {
      const pad = clearance;
      items.push({
        kind: "rect",
        x: -pad,
        y: -pad,
        w: w + pad * 2,
        h: h + pad * 2,
        stroke: "text.link",
        dash: [5, 4],
        radius: 4,
      });
    }
    items.push({
      kind: "rect",
      x: 0,
      y: 0,
      w,
      h,
      fill: "surface.primarySubtle",
      stroke: "action.primary",
      radius: 4,
    });
    if (detail === "full") {
      items.push(
        {
          kind: "text",
          x: 6,
          y: 6,
          w: Math.max(0, w - 12),
          h: 18,
          text: nodeName(node),
          size: "caption",
          weight: "bold",
          color: "text.primary",
          align: "center",
        },
        {
          kind: "text",
          x: 6,
          y: 26,
          w: Math.max(0, w - 12),
          h: 16,
          text: `${String(Math.round(w))}×${String(Math.round(h))} ${unit} · ${String(degreesOf(r))}°`,
          size: "caption",
          color: "text.secondary",
          align: "center",
        },
      );
    }
    return items;
  };
}

export const paintObstacle: ShapePainter = (node, detail) => {
  const { w, h } = node.pose;
  const items: PaintItem[] = [
    {
      kind: "rect",
      x: 0,
      y: 0,
      w,
      h,
      fill: "surface.panel",
      stroke: "border.strong",
      dash: [4, 4],
      radius: 4,
    },
  ];
  if (detail === "full") {
    items.push({
      kind: "text",
      x: 6,
      y: 6,
      w: Math.max(0, w - 12),
      h: 20,
      text: `Obstacle · ${nodeName(node)}`,
      size: "caption",
      color: "text.secondary",
      align: "center",
    });
  }
  return items;
};

export const paintPath: ShapePainter = (node, detail) => {
  if (hidesLayer(node, "route")) return [];
  const { w, h } = node.pose;
  const items: PaintItem[] = [
    {
      kind: "rect",
      x: 0,
      y: 0,
      w,
      h,
      fill: "surface.panel",
      stroke: "text.link",
      radius: 4,
    },
    {
      kind: "path",
      points: [8, h - 8, Math.max(16, w - 8), h - 8],
      stroke: "text.link",
      fill: "text.link",
      arrow: "end",
    },
  ];
  if (detail === "full") {
    items.push({
      kind: "text",
      x: 8,
      y: 4,
      w: Math.max(0, w - 16),
      h: 18,
      text: `Route · ${nodeName(node)}`,
      size: "caption",
      weight: "bold",
      color: "text.link",
    });
  }
  return items;
};
