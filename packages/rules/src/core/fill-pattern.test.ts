import { expect, it } from "vitest";
import { coreShapes } from "./shapes";

const shape = (type: string) => {
  const found = coreShapes.find((entry) => entry.type === type);
  if (!found) throw new Error(`Missing ${type}`);
  return found;
};

function validate(type: string, props: Record<string, string | number>) {
  const definition = shape(type);
  const defaults = definition.defaults();
  return definition.validate({
    ...defaults,
    props: { ...defaults.props, ...props },
    id: "node",
    type,
    v: definition.v,
    parentId: null,
    order: "h",
    assetIds: [],
  });
}

it.each(["core.sticky", "core.rect", "core.ellipse", "core.diamond"])(
  "Owner request G-18 hard rule 10: %s validates canonical hex and keeps existing colours",
  (type) => {
    const key = type === "core.sticky" ? "color" : "fill";
    expect(validate(type, { [key]: "#a1b2c3" })).toEqual([]);
    expect(validate(type, { [key]: type === "core.sticky" ? "purple" : "sticky.purple" })).toEqual(
      [],
    );
    if (type !== "core.sticky") {
      for (const legacy of ["accent", "danger", "surface.brand", "warning"]) {
        expect(validate(type, { fill: legacy }), legacy).toEqual([]);
      }
    }
    for (const invalid of ["red", "#abc", "#GGGGGG", "#ABCDEF", "vendor.unknown", "rgb(2, 3, 4)"]) {
      expect(validate(type, { [key]: invalid })).toContainEqual(
        expect.objectContaining({ path: [key] }),
      );
    }
  },
);

it("Owner request G-18 hard rule 10: pattern and opacity are restricted to closed shapes", () => {
  expect(validate("core.rect", { fillPattern: "hatch", fillOpacity: 50 })).toEqual([]);
  expect(
    validate("core.ellipse", { fillPattern: "dots", fillOpacity: 20 }).map(({ path }) => path),
  ).toEqual([["fillPattern"], ["fillOpacity"]]);
  expect(validate("core.sticky", { fillPattern: "hatch" })).toContainEqual(
    expect.objectContaining({ path: ["fillPattern"] }),
  );
});
