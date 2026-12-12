import { expect, it } from "vitest";
import { applyTransform, distancePointToSegment, pointsBounds, poseToTransform } from "./index";
import {
  outlineShapeTypes,
  shapeLabelBox,
  shapeOutline,
  shapeOutlineContains,
  shapeOutlinePorts,
} from "./shape-outline";

it.each(outlineShapeTypes)(
  "%s has tight bounds, edge ports and an inscribed label at different aspect ratios",
  (type) => {
    for (const [w, h] of [
      [160, 120],
      [200, 45],
      [45, 200],
    ] as const) {
      const outline = shapeOutline(type, w, h);
      const bounds = pointsBounds(outline);
      expect(bounds?.minX).toBeCloseTo(0);
      expect(bounds?.minY).toBeCloseTo(0);
      expect(bounds?.maxX).toBeCloseTo(w);
      expect(bounds?.maxY).toBeCloseTo(h);
      expect(shapeOutlineContains(outline, { x: 0, y: 0 })).toBe(false);
      const box = shapeLabelBox(type, w, h);
      for (const x of [box.x, box.x + box.w])
        for (const y of [box.y, box.y + box.h]) {
          expect(shapeOutlineContains(outline, { x, y }, 1e-9)).toBe(true);
        }
      const transform = poseToTransform({ x: 50, y: 80, w, h, r: Math.PI / 3 });
      const rotated = outline.map((p) => applyTransform(transform, p));
      for (const port of shapeOutlinePorts(type, w, h)) {
        const at = applyTransform(transform, port.at);
        const distances = rotated.map((a, i) =>
          distancePointToSegment(at, { a, b: rotated[(i + 1) % rotated.length] ?? a }),
        );
        expect(Math.min(...distances)).toBeLessThan(1e-9);
      }
    }
  },
);

it("distinguishes concavities, tips, tail and tolerance", () => {
  const star = shapeOutline("core.star", 100, 100);
  expect(shapeOutlineContains(star, { x: 50, y: 90 })).toBe(false);
  expect(shapeOutlineContains(star, { x: 50, y: -1 }, 1)).toBe(true);
  expect(shapeOutlinePorts("core.star", 100, 100)).toHaveLength(5);
  const callout = shapeOutline("core.callout", 100, 100);
  expect(shapeOutlineContains(callout, { x: 19, y: 93 })).toBe(true);
  expect(shapeOutlineContains(callout, { x: 50, y: 93 })).toBe(false);
  const arrow = shapeOutline("core.blockArrow", 100, 100);
  expect(shapeOutlineContains(arrow, { x: 15, y: 15 })).toBe(false);
  expect(shapeOutlineContains(arrow, { x: 90, y: 50 })).toBe(true);
});
