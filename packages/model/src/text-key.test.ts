import { expect, it } from "vitest";
import type { TextAddress } from "./scene";
import { parseTextKey, textKey } from "./text-key";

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
