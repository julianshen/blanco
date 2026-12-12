import { expect, it } from "vitest";
import { quickAddName } from "@blanco/editor";
import { isShapeType, shapes } from "./shape-choices";
import { createPlacementColours } from "./placement-colours";
import { placeToolId, placeTypeForTool } from "./place-tool";
import { objectTypeLabel } from "./object-type-label";

it.each([
  ["core.triangle", "Triangle"],
  ["core.star", "Star"],
  ["core.callout", "Callout"],
  ["core.blockArrow", "Block arrow"],
] as const)("X-08: %s supports named placement, colour and quick-add", (type, label) => {
  expect(shapes).toContainEqual([type, label]);
  expect(isShapeType(type)).toBe(true);
  expect(placeTypeForTool(placeToolId(type))).toBe(type);
  expect(objectTypeLabel(type)).toBe(label);
  expect(quickAddName(type)).toBe(label.toLowerCase());
  const colours = createPlacementColours();
  colours.set("shape", "accent.blue");
  expect(colours.props(type)).toEqual({ fill: "accent.blue" });
});
