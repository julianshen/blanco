import { expect, it } from "vitest";
import { validateScene } from "./validate";
import { asset, edge, node, scene } from "./test-fixtures";

it("arch p5: reports duplicate ids across nodes, edges and the shared namespace", () => {
  const defects = validateScene(
    scene({
      nodes: [node("n"), node("n"), node("shared")],
      edges: [edge("e"), edge("e"), edge("shared")],
    }),
  );
  expect(
    defects
      .filter((d) => d.defect === "duplicate-id")
      .map((d) => d.id)
      .sort(),
  ).toEqual(["e", "n", "shared"]);
});
it("arch p5: reports all missing parents, bound targets and asset references", () => {
  const defects = validateScene(
    scene({
      nodes: [node("n", { parentId: "missing", assetIds: ["lost"] })],
      edges: [
        edge("e", { a: { kind: "bound", target: "gone", portId: "p", fallback: { x: 0, y: 0 } } }),
      ],
    }),
  );
  expect(defects.map((d) => d.defect)).toEqual([
    "unknown-reference",
    "unknown-reference",
    "unknown-reference",
  ]);
  expect(
    validateScene(
      scene({
        nodes: [node("p"), node("n", { parentId: "p", assetIds: ["img"] })],
        assets: [asset("img")],
      }),
    ),
  ).toEqual([]);
});
it("arch p5: reports every cycle member once, excluding descendants, and terminates", () => {
  const input = scene({
    nodes: [
      node("tail", { parentId: "a" }),
      node("a", { parentId: "b" }),
      node("b", { parentId: "a" }),
      node("self", { parentId: "self" }),
    ],
  });
  expect(
    validateScene(input)
      .filter((d) => d.defect === "parent-cycle")
      .map((d) => d.id)
      .sort(),
  ).toEqual(["a", "b", "self"]);
  const chain = Array.from({ length: 20000 }, (_, i) =>
    node(String(i), { parentId: i === 19999 ? null : String(i + 1) }),
  );
  expect(validateScene(scene({ nodes: chain }))).toEqual([]);
});
it("arch p5: rejects all nonfinite pose coordinates and nonpositive dimensions", () => {
  for (const key of ["x", "y", "w", "h", "r"] as const)
    for (const value of [NaN, Infinity, -Infinity]) {
      const n = node("n");
      expect(
        validateScene(scene({ nodes: [{ ...n, pose: { ...n.pose, [key]: value } }] })),
      ).toEqual([expect.objectContaining({ defect: "nonfinite-coordinate", id: "n" })]);
    }
  for (const key of ["w", "h"])
    for (const value of [0, -1]) {
      const n = node("n");
      expect(
        validateScene(scene({ nodes: [{ ...n, pose: { ...n.pose, [key]: value } }] })).length,
      ).toBe(1);
    }
});
it("arch p5: checks both endpoint kinds and accumulates independent defects", () => {
  const defects = validateScene(
    scene({
      edges: [
        edge("e", {
          a: { kind: "point", x: NaN, y: Infinity },
          b: { kind: "bound", target: "missing", portId: "p", fallback: { x: -Infinity, y: 0 } },
        }),
      ],
    }),
  );
  expect(defects.filter((d) => d.defect === "nonfinite-coordinate")).toHaveLength(2);
  expect(defects.filter((d) => d.defect === "unknown-reference")).toHaveLength(1);
});
it("hard rule 11: unknown plugins and arbitrary props survive without port validation", () => {
  expect(
    validateScene(
      scene({
        nodes: [node("n", { type: "unknown.custom", props: { anything: [3, { weird: true }] } })],
        edges: [
          edge("e", {
            a: { kind: "bound", target: "n", portId: "unregistered", fallback: { x: 1, y: 2 } },
          }),
        ],
      }),
    ),
  ).toEqual([]);
});
