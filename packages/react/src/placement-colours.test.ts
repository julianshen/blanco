// @vitest-environment jsdom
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
it("X-15: placement fills reload by key and ignore an invalid stored colour", () => {
  const key = "test.placement";
  try {
    const prefs = createPlacementColours(key);
    prefs.set("sticky", "pink");
    prefs.set("shape", "accent.blue");
    const restored = createPlacementColours(key);
    expect(restored.read("sticky")).toBe("pink");
    expect(restored.read("shape")).toBe("accent.blue");
    localStorage.setItem(key, JSON.stringify({ sticky: 17, shape: "accent.blue" }));
    const recovered = createPlacementColours(key);
    expect(recovered.read("sticky")).toBe("yellow");
    expect(recovered.read("shape")).toBe("accent.blue");
  } finally {
    localStorage.removeItem(key);
  }
});
