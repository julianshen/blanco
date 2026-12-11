import { expect, it } from "vitest";
import { color } from "@blanco/theme";
import { PEN_COLOURS, createPenPreferences } from "./pen-options";
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
it("X-04: each offered pen colour clears canvas contrast 3:1", () => {
  for (const { value } of PEN_COLOURS)
    expect(
      (luminance(color["surface.canvas"]) + 0.05) / (luminance(color[value]) + 0.05),
    ).toBeGreaterThanOrEqual(3);
});
it("X-04: editing a preset changes only the active slot", () => {
  const p = createPenPreferences();
  p.select(1);
  p.setStroke("pen.green");
  p.setWidth(4);
  expect(p.read()).toEqual({ stroke: "pen.green", width: 4 });
  p.select(0);
  expect(p.read().stroke).toBe("text.primary");
  p.select(1);
  expect(p.read().stroke).toBe("pen.green");
});
