import { clampZoom } from "@blanco/editor";
import { expect, it } from "vitest";
import { wheelNavigation } from "./wheel-navigation";
const scroll = {
  deltaMode: 0,
  deltaX: 0,
  deltaY: 120,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
};
it("X-07 maps each wheel event to one pan or anchored zoom", () => {
  expect(wheelNavigation("trackpad", { ...scroll, deltaX: 10 }, 600)).toEqual({
    dx: -10,
    dy: -120,
  });
  expect(wheelNavigation("mouse", scroll, 600)).toHaveProperty("factor");
  expect(wheelNavigation("mouse", { ...scroll, shiftKey: true }, 600)).toEqual({ dx: -120, dy: 0 });
  expect(
    wheelNavigation("mouse", { ...scroll, metaKey: true, deltaMode: 2, deltaY: 1 }, 600),
  ).toEqual({ dx: 0, dy: -600 });
  for (const mode of ["trackpad", "mouse"] as const) {
    for (const event of [
      { deltaMode: 0, deltaY: 49 },
      { deltaMode: 1, deltaY: 50.5 },
    ]) {
      expect(wheelNavigation(mode, { ...scroll, ...event, ctrlKey: true }, 600)).toHaveProperty(
        "factor",
      );
    }
  }
  expect(wheelNavigation("mouse", { ...scroll, ctrlKey: true, deltaY: 50 }, 600)).toEqual({
    dx: 0,
    dy: -50,
  });
});
it("X-07: wheel factors respect the 1% and 400% camera limits", () => {
  for (const [deltaY, expected, start, end] of [
    [100, 0.818730753, 0.011, 0.01],
    [-100, 1.221402758, 3.9, 4],
  ] as const) {
    const motion = wheelNavigation("mouse", { ...scroll, deltaY }, 600);
    if (!("factor" in motion)) throw Error("Expected zoom");
    expect(motion.factor).toBeCloseTo(expected, 8);
    expect(clampZoom(start * motion.factor)).toBe(end);
  }
});
