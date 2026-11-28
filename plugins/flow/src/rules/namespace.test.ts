import { expect, it } from "vitest";
import type { Op, Scene, SceneEdge, SceneNode } from "@blanco/model";
import { coreRules, coreShapes, createRuleSet, runTransaction } from "@blanco/rules";
import { createFlowRules, flowShapes } from "./index";

const rules = createFlowRules();
const invented = "blanco.flow.invented";

function context(nodes: readonly SceneNode[] = [], edges: readonly SceneEdge[] = []) {
  const scene: Scene = {
    format: "blanco",
    version: 1,
    id: "board",
    title: "",
    nodes,
    edges,
    assets: [],
  };
  return { scene, actorId: "owner", role: "owner" as const, now: 0, readPrivate: () => undefined };
}

function link(type: string): SceneEdge {
  return {
    id: "link",
    type,
    v: 1,
    order: "h",
    a: { kind: "point", x: 0, y: 0 },
    b: { kind: "point", x: 10, y: 10 },
    props: {},
    texts: {},
  };
}

function run(before: ReturnType<typeof context>, ops: readonly Op[]) {
  const set = createRuleSet({ shapes: [...coreShapes, ...flowShapes], rules: [coreRules, rules] });
  if (!set.ok) throw new Error(set.problem.message);
  return runTransaction(set.value, { context: before, ops, env: { requestId: "namespace" } });
}

it("TASK-19 namespace rule: raw edge.put rejects an invented owned type", () => {
  expect(run(context(), [{ op: "edge.put", ...link(invented) }])).toMatchObject({
    ok: false,
    problem: { code: "RULE_VIOLATION" },
  });
});

it("TASK-19 namespace rule: final validation diagnoses an invented owned node", () => {
  const before = context();
  const node: SceneNode = {
    id: "future-node",
    type: invented,
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 1, h: 1, r: 0 },
    props: {},
    texts: {},
    assetIds: [],
  };
  const issues = rules.validateFinal(before, { ...before.scene, nodes: [node] }, [node.id]);
  expect(issues.map((issue) => issue.path)).toContainEqual(["nodes", node.id, "type"]);
});

it.each([
  ["blanco.flow.edge", "core.connector"],
  ["core.connector", "blanco.flow.edge"],
])("TASK-19 namespace rule: raw edge.put cannot retype %s into %s", (oldType, newType) => {
  const before = context([], [link(oldType)]);
  const result = run(before, [{ op: "edge.put", ...link(newType) }]);
  expect(result).toMatchObject({ ok: false, problem: { code: "RULE_VIOLATION" } });
  expect(!result.ok && result.problem.message).toContain("Cannot change a plugin object");
  expect(before.scene.edges[0]?.type).toBe(oldType);
});

it("TASK-19 namespace rule: removing then putting the same ID cannot bypass retyping checks", () => {
  const before = context([], [link("blanco.flow.edge")]);
  expect(
    run(before, [
      { op: "edge.remove", id: "link" },
      { op: "edge.put", ...link("core.connector") },
    ]),
  ).toMatchObject({ ok: false, problem: { code: "DELETED" } });
});

it("TASK-19 namespace rule: the declared Flow edge still accepts raw creation", () => {
  expect(run(context(), [{ op: "edge.put", ...link("blanco.flow.edge") }]).ok).toBe(true);
});
