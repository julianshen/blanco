import { expect, it } from "vitest";
import { fitLabelLines } from "./label-layout";

it("P9: retain the initial when an initial and ellipsis cannot both fit", () => {
  expect(fitLabelLines("board layout", 22, 34, 16, 24)).toEqual(["b"]);
  expect(fitLabelLines("b", 22, 34, 16, 24)).toEqual(["b"]);
  expect(fitLabelLines("board layout", 40, 34, 16, 24)[0]).toMatch(/…$/u);
});
