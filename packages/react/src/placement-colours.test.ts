import { expect, it } from "vitest";
import { createPlacementColours } from "./placement-colours";
it("X-15: placement and inspector choices preserve separate defaults and last fills", () => {
  const prefs = createPlacementColours();
  expect(prefs.props("core.sticky")).toEqual({ color: "yellow" });
  expect(prefs.props("core.rect")).toEqual({ fill: null });
  prefs.set("sticky", "pink");
  prefs.set("shape", "accent.blue");
  prefs.set("sticky", "green");
  expect(prefs.props("core.ellipse")).toEqual({ fill: "accent.blue" });
  expect(prefs.props("core.sticky")).toEqual({ color: "green" });
  expect(prefs.props("core.text")).toEqual({});
});
