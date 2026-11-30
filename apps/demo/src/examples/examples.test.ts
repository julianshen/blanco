import { expect, it } from "vitest";
import { collectRuleSet } from "@blanco/editor";
import { canonicalJson, validateScene } from "@blanco/model";
import { readNativeFile, writeNativeFile } from "@blanco/export";
import { examples } from "./index";

it("D-01: all example scenes pass the model, shape and matching domain validators", () => {
  expect(examples.map((example) => example.id)).toEqual([
    "org",
    "workshop",
    "kanban",
    "architecture",
    "flow",
    "sequence",
    "rack",
    "fab",
    "table",
  ]);
  for (const { id, scene, plugin } of examples) {
    const result = collectRuleSet([plugin]);
    if (!result.ok) throw new Error(result.problem.message);
    const registry = result.value;
    const rules = registry.rulesFor(scene.nodes[0]?.type ?? "");
    if (!rules) throw new Error(`Missing rules for ${id}`);
    expect(scene.nodes.length, id).toBeGreaterThan(1);
    expect(scene.plugins, id).toEqual([{ id: rules.pluginId, version: rules.version }]);
    expect(validateScene(scene), id).toEqual([]);
    for (const node of scene.nodes) {
      const shape = registry.shape(node.type);
      expect(shape, node.id).toBeDefined();
      expect(shape?.validate(node), node.id).toEqual([]);
    }
    expect(
      rules.validateFinal(
        {
          scene: { ...scene, nodes: [], edges: [] },
          actorId: "demo-user",
          role: "owner",
          now: 0,
          readPrivate: () => undefined,
        },
        scene,
        [...scene.nodes, ...scene.edges].map((object) => object.id),
      ),
      id,
    ).toEqual([]);
    const file = writeNativeFile(scene, new Map());
    if (!file.ok) throw new Error(file.problem.message);
    const decoded = readNativeFile(file.value);
    if (!decoded.ok) throw new Error(decoded.problem.message);
    expect(canonicalJson(decoded.value.scene), id).toBe(canonicalJson(scene));
  }
});
