import { expect, it } from "vitest";
import { color } from "@blanco/theme";
import { closedFill } from "./fill-style";

it.each([
  ["#152237", color["text.onPrimary"]],
  ["#8a8a8a", color["text.onCustomLight"]],
  ["#f7c562", color["text.primary"]],
])("TASK-131: exported solid fill %s uses readable ink without a patch", (fill, ink) => {
  const style = closedFill({ fill, fillPattern: "solid" });
  expect(style.ink).toBe(ink);
  expect(style.patch).toBe(false);
});

it("TASK-131: exported hatch and partial opacity still need a backing patch", () => {
  expect(closedFill({ fill: "#8a8a8a", fillPattern: "hatch" }).patch).toBe(true);
  expect(closedFill({ fill: "#8a8a8a", fillPattern: "solid", fillOpacity: 50 }).patch).toBe(true);
});
