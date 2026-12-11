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
