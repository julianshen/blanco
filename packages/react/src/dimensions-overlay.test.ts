import { expect, it } from "vitest";
import { dimensionText } from "./dimensions-overlay";
it("X-10: dimensions round board units after taking the union of a selection", () => {
  const a = { minX: 1.3, minY: 4, maxX: 61.9, maxY: 30.3 };
  expect(dimensionText([a])).toBe("61 × 26");
  expect(dimensionText([a, { minX: -8.3, minY: 12, maxX: 5, maxY: 71.7 }])).toBe("70 × 68");
});
