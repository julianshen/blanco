import { expect, it } from "vitest";
import type { SceneNode } from "@blanco/model";
import { shapeLabelBox, shapeOutline } from "@blanco/geometry";
import { color } from "@blanco/theme";
import { closedFill } from "./fill-style";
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

it("guideline v2 §3.1: a mid-contrast custom sticky uses black ink without a patch", () => {
  const custom = {
    ...node,
    type: "core.sticky" as const,
    props: { color: "#8a8a8a" },
    texts: { body: "Review" },
  };
  const paints = nodePaint(custom, "full");
  const ink = paints.find(({ kind }) => kind === "Text")?.attrs["fill"];
  expect(ink).toBe(color["text.onCustomLight"]);
  expect(
    paints.some(
      ({ kind, attrs }) =>
        kind === "Rect" && attrs["fill"] === color["surface.panel"] && attrs["x"] !== 0,
    ),
  ).toBe(false);
});

it.each([
  ["#152237", color["text.onPrimary"], false],
  ["#8a8a8a", color["text.onCustomLight"], false],
  ["#f7c562", color["text.primary"], false],
])("guideline v2 §3.1: solid fill %s needs no patch", (fill, ink, patch) => {
  const style = closedFill({ fill, fillPattern: "solid" });
  expect(style.ink).toBe(ink);
  expect(style.patch).toBe(patch);
});

it("guideline v2 §3.1: hatching and partial opacity still need a backing patch", () => {
  expect(closedFill({ fill: "#8a8a8a", fillPattern: "hatch" }).patch).toBe(true);
  expect(closedFill({ fill: "#8a8a8a", fillPattern: "solid", fillOpacity: 50 }).patch).toBe(true);
});

it("guideline v2 §3.1: resting sticky border appears only below 1.15:1 against the panel", () => {
  const nearWhite = nodePaint(
    { ...node, type: "core.sticky", props: { color: "#fff0b3" }, texts: {} },
    "full",
  )[0]?.attrs;
  expect(nearWhite?.["strokeEnabled"]).toBe(true);
  expect(nearWhite?.["stroke"]).toBe(color["border.default"]);
  const saturated = nodePaint(
    { ...node, type: "core.sticky", props: { color: "violet" }, texts: {} },
    "full",
  )[0]?.attrs;
  expect(saturated?.["strokeEnabled"]).toBe(false);
});

it.each(["core.triangle", "core.star", "core.callout", "core.blockArrow"] as const)(
  "%s paints the same closed outline for hatch and stroke, and fits its label into the interior",
  (type) => {
    const { w, h } = node.pose;
    const [fill, stroke, patch, text] = nodePaint({ ...node, type }, "full");
    const points = shapeOutline(type, w, h).flatMap(({ x, y }) => [x, y]);
    expect(fill).toMatchObject({ kind: "Line", attrs: { points, closed: true, opacity: 0.5 } });
    expect(fill?.hatch).toBeDefined();
    expect(stroke).toMatchObject({
      kind: "Line",
      attrs: { points, closed: true, fillEnabled: false },
    });
    const box = shapeLabelBox(type, w, h);
    expect(text).toMatchObject({
      kind: "Text",
      attrs: { x: box.x, y: box.y, width: box.w, height: box.h, align: "center" },
    });
    expect(patch?.kind).toBe("Rect");
    expect(Number(patch?.attrs["x"]) + Number(patch?.attrs["width"]) / 2).toBeCloseTo(
      box.x + box.w / 2,
    );
    expect(Number(patch?.attrs["y"]) + Number(patch?.attrs["height"]) / 2).toBeCloseTo(
      box.y + box.h / 2,
    );
  },
);

it("renders a one-line label inside a default-size star", () => {
  const star = {
    ...node,
    type: "core.star",
    pose: { ...node.pose, w: 160, h: 120 },
    texts: { label: "Star" },
  };
  expect(nodePaint(star, "full").find(({ kind }) => kind === "Text")?.attrs["text"]).toBe("Star");
});
