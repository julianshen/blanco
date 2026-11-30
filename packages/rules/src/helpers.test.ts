import { expect, it } from "vitest";
import { canonicalJson } from "@blanco/model";
import { createRuleSet } from "./rule-set";
import { migrateScene } from "./migrate";
import { removalOps } from "./removal";
import { node, plugin, scene, shape } from "./test-plugin";

it("R-10: ownership uses the longest dot-delimited prefix and rejects collisions", () => {
  const parent = plugin({ pluginId: "test" }),
    child = plugin();
  const result = createRuleSet({ shapes: [shape("test.board.card")], rules: [parent, child] });
  if (!result.ok) throw new Error(result.problem.message);
  expect(result.value.rulesFor("test.board.move")).toBe(child);
  expect(result.value.rulesFor("test.boardish.move")).toBe(parent);
  expect(result.value.rulesFor("test.board")).toBe(parent);
  expect(result.value.rulesFor("testing.move")).toBeUndefined();
  expect(result.value.shape("missing")).toBeUndefined();
  for (const input of [
    { shapes: [shape("x"), shape("x")], rules: [] },
    { shapes: [], rules: [child, child] },
  ]) {
    const bad = createRuleSet(input);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.problem.code).toBe("VALIDATION");
  }
});
it("arch p10: createRuleSet refuses a shape without owning rules", () => {
  const result = createRuleSet({
    shapes: [shape("table.entity")],
    rules: [plugin({ pluginId: "tabletop" })],
  });
  expect(result).toMatchObject({
    ok: false,
    problem: { code: "VALIDATION", message: "Missing node rules for table.entity" },
  });
});

it("arch p10: migrations run one version at a time, validate the staged scene and preserve input", () => {
  const steps: number[] = [];
  const known = shape("test.board.card", {
    v: 3,
    migrateOne: (n, from) => {
      steps.push(from);
      return {
        ok: true,
        value: { ...n, v: from + 1, props: { ...n.props, [String(from)]: true } },
      };
    },
  });
  const registry = createRuleSet({ shapes: [known], rules: [plugin()] });
  if (!registry.ok) throw new Error("registry");
  const unknown = node("unknown", { type: "missing", v: 99 });
  const input = scene({ nodes: [node("card"), unknown] }),
    before = canonicalJson(input);
  const result = migrateScene(input, registry.value);
  expect(result.ok).toBe(true);
  if (result.ok) {
    expect(result.value.migrated).toEqual(["card"]);
    expect(result.value.scene.nodes[0]?.v).toBe(3);
    expect(result.value.scene.nodes[1]).toEqual(unknown);
  }
  expect(steps).toEqual([1, 2]);
  expect(canonicalJson(input)).toBe(before);
  const future = migrateScene(scene({ nodes: [node("card", { v: 4 })] }), registry.value);
  expect(future.ok).toBe(false);
  if (!future.ok) expect(future.problem.code).toBe("INCOMPATIBLE_VERSION");
  for (const badShape of [
    shape("test.board.card", { v: 3, migrateOne: (n) => ({ ok: true, value: { ...n, v: 3 } }) }),
    shape("test.board.card", {
      v: 2,
      migrateOne: (n) => ({ ok: true, value: { ...n, v: 2, parentId: "missing" } }),
    }),
    shape("test.board.card", {
      v: 2,
      migrateOne: (n) => ({ ok: true, value: { ...n, v: 2, props: { title: 42 } } }),
    }),
  ]) {
    const rules = createRuleSet({ shapes: [badShape], rules: [plugin()] });
    if (!rules.ok) throw new Error("registry");
    const bad = migrateScene(input, rules.value);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.problem.code).toBe("VALIDATION");
    expect(canonicalJson(input)).toBe(before);
  }
});
it("arch p5: removals deduplicate overlapping subtrees and order children before parents", () => {
  const input = scene({
    nodes: [node("a"), node("b", { parentId: "a" }), node("c", { parentId: "b" }), node("other")],
  });
  expect(removalOps(input, ["a", "b", "a"])).toEqual([
    { op: "node.remove", id: "c" },
    { op: "node.remove", id: "b" },
    { op: "node.remove", id: "a" },
  ]);
});

it("R-24: migration callback exceptions propagate unchanged", () => {
  const bug = new Error("migration callback bug");
  const rules = createRuleSet({
    shapes: [
      shape("test.board.card", {
        v: 2,
        migrateOne: () => {
          throw bug;
        },
      }),
    ],
    rules: [plugin()],
  });
  if (!rules.ok) throw new Error("registry");
  const input = scene({ nodes: [node("card")] });
  const before = canonicalJson(input);
  expect(() => migrateScene(input, rules.value)).toThrow(bug);
  expect(canonicalJson(input)).toBe(before);
});
