export const shapes = [
  ["core.rect", "Rectangle"],
  ["core.ellipse", "Ellipse"],
  ["core.diamond", "Diamond"],
  ["core.triangle", "Triangle"],
  ["core.star", "Star"],
  ["core.callout", "Callout"],
  ["core.blockArrow", "Block arrow"],
] as const;

export type ShapeType = (typeof shapes)[number][0];

export function isShapeType(type: string | null): type is ShapeType {
  return shapes.some(([id]) => id === type);
}
