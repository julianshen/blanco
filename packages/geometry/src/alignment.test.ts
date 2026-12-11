import { expect, it } from "vitest";
import { alignmentGuides } from "./alignment";

const box = (x: number, w = 20, y = 0) => ({ minX: x, maxX: x + w, minY: y, maxY: y + 20 });
it("X-01: nearest edge wins a tie with a centre, within six screen pixels", () => {
  expect(alignmentGuides(box(100), [box(89, 20), box(101, 60)], 1).x?.delta).toBe(1);
  expect(alignmentGuides(box(100), [box(104, 20)], 2).x).toBeUndefined();
  expect(alignmentGuides(box(100), [box(104, 20)], 1).x?.delta).toBe(4);
  expect(alignmentGuides(box(100), [box(92, 36)], 1).x?.delta).toBe(0);
});
it("X-01: equal gaps need two neighbours on the row and expose both distance markers", () => {
  const result = alignmentGuides(box(98), [box(50), box(150)], 1);
  expect(result.x?.delta).toBe(2);
  expect(result.x?.lines.map((l) => l.gap)).toEqual([30, 30]);
  expect(alignmentGuides(box(98), [box(50), box(150, 20, 100)], 1).x).toBeUndefined();
});
it("X-01: nudges stop at the first crossed guide in either direction, even far from the destination", () => {
  const options = (x: number) => ({ x: ["min"] as const, travel: { x, y: 0 } });
  expect(
    alignmentGuides(box(116), [box(114, 0), box(102, 0), box(100, 0)], 2, options(16)).x?.delta,
  ).toBe(-14);
  expect(
    alignmentGuides(box(84), [box(86, 0), box(98, 0), box(100, 0)], 2, options(-16)).x?.delta,
  ).toBe(14);
});
