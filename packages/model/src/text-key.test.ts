import { expect, it } from "vitest";
import type { TextAddress } from "./scene";
import { parseTextKey, textKey, textSeedClientId } from "./text-key";

it("arch p11: node, part and edge text addresses round trip", () => {
  const cases: [TextAddress, string, "node" | "edge", string][] = [
    [{ nodeId: "TR-46", field: "acceptance" }, "TR-46", "node", "acceptance"],
    [{ nodeId: "table", partId: "col-1", field: "label" }, "table", "node", "col-1/label"],
    [{ edgeId: "flow", field: "label" }, "flow", "edge", "label"],
  ];
  for (const [address, ownerId, owner, key] of cases) {
    expect(textKey(address)).toBe(key);
    expect(parseTextKey(ownerId, key, owner)).toEqual(address);
  }
});
it("arch p11: rejects empty and slash-containing segments instead of escaping", () => {
  for (const field of ["", "a/b"]) expect(() => textKey({ nodeId: "n", field })).toThrow();
  for (const partId of ["", "p/q"])
    expect(() => textKey({ nodeId: "n", partId, field: "f" })).toThrow();
  for (const key of ["", "/f", "p/", "p/q/f"])
    expect(() => parseTextKey("n", key, "node")).toThrow();
  expect(() => parseTextKey("e", "p/f", "edge")).toThrow();
});

it("TASK73-V01: pins the R-12 seed for each text address form", () => {
  expect(textSeedClientId({ nodeId: "TR-46", field: "acceptance" })).toBe(1_675_592_297);
  expect(textSeedClientId({ nodeId: "table", partId: "col-1", field: "label" })).toBe(152_038_829);
  expect(textSeedClientId({ edgeId: "flow", field: "label" })).toBe(1_145_094_836);
  expect(textSeedClientId({ nodeId: "a:b", field: "c" })).toBe(823_457_380);
  expect(textSeedClientId({ nodeId: "a", field: "b:c" })).toBe(1_058_887_875);
});
