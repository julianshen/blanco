import { expect, it } from "vitest";
import { indexScene } from "./indexes";
import { edge, node, scene } from "./test-fixtures";

it("arch p5: indexes ids, sorted root/parent children, bound edges and asset references", () => {
  const bound = { kind: "bound", target: "parent", portId: "p", fallback: { x: 0, y: 0 } } as const;
  const input = scene({
    nodes: [
      node("z", { parentId: "parent", order: "a", assetIds: ["img", "img"] }),
      node("parent"),
      node("B", { parentId: "parent", order: "a" }),
      node("a", { parentId: "parent", order: "b" }),
    ],
    edges: [edge("link", { a: bound, b: bound })],
  });
  const result = indexScene(input);
  expect(result.nodesById.get("parent")?.id).toBe("parent");
  expect(result.edgesById.get("link")?.id).toBe("link");
  expect(result.childrenByParent.get(null)?.map((n) => n.id)).toEqual(["parent"]);
  expect(result.childrenByParent.get("parent")?.map((n) => n.id)).toEqual(["B", "z", "a"]);
  expect(result.edgesByTarget.get("parent")?.map((e) => e.id)).toEqual(["link"]);
  expect(result.nodesByAsset.get("img")?.map((n) => n.id)).toEqual(["z"]);
  expect(result.nodesById.get("0")).toBeUndefined();
});
it("arch p5: immutable indexes do not mutate or freeze input and are repeatable", () => {
  const original = node("n", { props: { nested: { value: 1 } } });
  const input = scene({ nodes: [original] });
  const before = JSON.stringify(input);
  const a = indexScene(input),
    b = indexScene(input);
  expect(JSON.stringify(input)).toBe(before);
  expect(Object.isFrozen(original)).toBe(false);
  expect(Object.isFrozen(original.props)).toBe(false);
  expect([...a.nodesById]).toEqual([...b.nodesById]);
  expect(Object.isFrozen(a)).toBe(true);
  expect(Object.isFrozen(a.nodesById.get("n")?.props)).toBe(true);
  expect(Object.isFrozen(a.childrenByParent.get(null))).toBe(true);
  expect("set" in a.nodesById).toBe(false);
  Object.assign(original.props, { later: 2 });
  expect(a.nodesById.get("n")?.props).toEqual({ nested: { value: 1 } });
});
