import { expect, it } from "vitest";
import type { SceneNode } from "@blanco/model";
import { color } from "@blanco/theme";
import { nodePaint } from "./painters";

const node: SceneNode = {
  id: "n",
  type: "core.rect",
  v: 1,
  parentId: null,
  order: "h",
  pose: { x: 0, y: 0, w: 160, h: 160, r: 0 },
  props: { fill: "#123456", stroke: "border.strong", fillPattern: "hatch", fillOpacity: 50 },
  texts: { label: "Review" },
  assetIds: [],
};

it("Owner request G-18: hatch and opacity affect only the fill paint", () => {
  const paints = nodePaint(node, "full");
  expect(paints[0]?.attrs).toMatchObject({ opacity: 0.5, strokeEnabled: false });
  expect(
    paints.find(({ attrs }) => attrs["strokeEnabled"] === true)?.attrs["opacity"],
  ).toBeUndefined();
  expect(paints.find(({ kind }) => kind === "Text")?.attrs["opacity"]).toBeUndefined();
});

it.each([
  ["#152237", color["text.onPrimary"]],
  ["#f7c562", color["text.primary"]],
  ["green", color["text.primary"]],
])("Owner request G-18 Q-05: canvas sticky %s has readable text", (fill, ink) => {
  const paints = nodePaint(
    { ...node, type: "core.sticky", props: { color: fill }, texts: { body: "Review" } },
    "full",
  );
  expect(paints[0]?.attrs["fill"]).toBe(fill === "green" ? color["sticky.green"] : fill);
  expect(paints.find(({ kind }) => kind === "Text")?.attrs["fill"]).toBe(ink);
});
