import { describe, expect, it } from "vitest";
import type { Scene, SceneEdge, SceneNode } from "@blanco/model";
import { createRuleSet, runTransaction, type RuleSet } from "@blanco/rules";
import { createFlowRules, flowShapes } from "./index";

function value<T>(r: { ok: true; value: T } | { ok: false; problem: { message: string } }): T {
  if (!r.ok) throw new Error(r.problem.message);
  return r.value;
}
function lane(id: string): SceneNode {
  return {
    id,
    type: "blanco.flow.lane",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 800, h: 160, r: 0 },
    props: {},
    texts: { title: id },
    assetIds: [],
  };
}
function step(
  id: string,
  kind: "activity" | "decision" | "end",
  laneId: string | null = null,
): SceneNode {
  return {
    id,
    type: `blanco.flow.${kind}`,
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 100, h: 50, r: 0 },
    props: { laneId },
    texts: { label: id },
    assetIds: [],
  };
}
function edge(id: string, a: string, b: string, condition = ""): SceneEdge {
  return {
    id,
    type: "blanco.flow.edge",
    v: 1,
    order: "h",
    a: { kind: "bound", target: a, portId: "out", fallback: { x: 0, y: 0 } },
    b: { kind: "bound", target: b, portId: "in", fallback: { x: 0, y: 0 } },
    props: {},
    texts: condition ? { condition } : {},
  };
}
function scene(nodes: SceneNode[], edges: SceneEdge[] = []): Scene {
  return { format: "blanco", version: 1, id: "s", title: "s", nodes, edges, assets: [] };
}
function rs(): RuleSet {
  return value(createRuleSet({ shapes: flowShapes, rules: [createFlowRules()] }));
}
function run(set: RuleSet, s: Scene, ops: Parameters<typeof runTransaction>[1]["ops"]) {
  return runTransaction(set, {
    context: { scene: s, actorId: "u", role: "editor", now: 1, readPrivate: () => undefined },
    ops,
    env: { requestId: "r" },
  });
}

describe("TASK-19 U-05 flow rules", () => {
  it("U-05 acceptance: insertStep replaces one edge with two in a single commit and condition stays on source side", () => {
    const s = scene([step("a", "activity"), step("b", "end")], [edge("e1", "a", "b", "Yes")]);
    const out = value(
      run(rs(), s, [
        {
          op: "domain.run",
          command: "blanco.flow.insertStep",
          input: { edgeId: "e1", stepId: "s1", newEdgeId: "e2", laneId: null, kind: "decision" },
        },
      ]),
    );
    expect(
      out.applied.scene.nodes.some((n) => n.id === "s1" && n.type === "blanco.flow.decision"),
    ).toBe(true);
    const edges = out.applied.scene.edges;
    expect(edges).toHaveLength(2);
    const left = edges.find((e) => e.id === "e1");
    const right = edges.find((e) => e.id === "e2");
    expect(left?.texts["condition"]).toBe("Yes");
    expect(right?.texts["condition"] ?? "").toBe("");
    expect(left?.b.kind === "bound" && left.b.target).toBe("s1");
    expect(right?.a.kind === "bound" && right.a.target).toBe("s1");
    expect(right?.b.kind === "bound" && right.b.target).toBe("b");
  });

  it("U-05 acceptance: unlabelled decision branch is flagged (warning) not rejected", () => {
    const s = scene(
      [step("start", "activity"), step("d", "decision"), step("a", "activity"), step("b", "end")],
      [edge("in", "start", "d", ""), edge("e1", "d", "a", ""), edge("e2", "d", "b", "No")],
    );
    const out = run(rs(), s, [
      { op: "field.set", target: "node", id: "d", path: ["label"], value: "d" },
    ]);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(
      out.value.warnings.some((w) => w.severity === "warning" && w.message.includes("label")),
    ).toBe(true);
  });

  it("hard rule 10: invalid lane assignment is rejected by validateFinal", () => {
    const s = scene([step("d", "decision", "missing-lane")]);
    const out = run(rs(), s, [
      { op: "field.set", target: "node", id: "d", path: ["label"], value: "d" },
    ]);
    expect(out.ok).toBe(false);
  });

  it("F05-05: shape bounds are local and not affected by node pose [draft]", () => {
    const n = {
      ...step("a", "activity"),
      pose: { x: 30, y: 20, w: 100, h: 50, r: 45 },
    } as SceneNode;
    const shape = flowShapes.find((s) => s.type === "blanco.flow.activity");
    expect(shape?.geometry.bounds(n)).toEqual({ x: 0, y: 0, w: 100, h: 50, r: 0 });
  });

  it("F05-04: insertStep rejects unexpected keys at runtime command boundary [draft]", () => {
    const s = scene([step("a", "activity"), step("b", "end")], [edge("e1", "a", "b")]);
    const out = run(rs(), s, [
      {
        op: "domain.run",
        command: "blanco.flow.insertStep",
        input: {
          edgeId: "e1",
          stepId: "s1",
          newEdgeId: "e2",
          laneId: null,
          kind: "activity",
          extra: 1,
        },
      },
    ]);
    expect(out.ok).toBe(false);
  });

  it("F05-03: core connector to decision warns for missing condition label [draft]", async () => {
    const { coreRules, coreShapes } = await import("@blanco/rules");
    const { createFlowAwareCoreRules } = await import("./rules");
    const set = value(
      createRuleSet({
        shapes: [...flowShapes, ...coreShapes],
        rules: [createFlowAwareCoreRules(coreRules), createFlowRules()],
      }),
    );
    const s = scene(
      [step("start", "activity"), step("d", "decision"), step("b", "end")],
      [edge("in", "start", "d", "")],
    );
    const out = run(set, s, [
      {
        op: "edge.put",
        id: "c1",
        type: "core.connector",
        v: 1,
        order: "m",
        a: { kind: "bound", target: "d", portId: "out", fallback: { x: 0, y: 0 } },
        b: { kind: "bound", target: "b", portId: "in", fallback: { x: 0, y: 0 } },
        props: {},
        texts: {},
      },
    ]);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(
      out.value.warnings.some(
        (w) => w.severity === "warning" && w.message.toLowerCase().includes("label"),
      ),
    ).toBe(true);
  });

  it("F05-01: moving a step across lanes updates responsibleRole [draft]", () => {
    const s = scene([
      { ...lane("l1"), props: { responsibleRole: "PM" } },
      { ...lane("l2"), props: { responsibleRole: "Eng" } },
      {
        ...step("a", "activity", "l1"),
        props: { laneId: "l1", responsibleRole: "PM" },
      },
    ]);
    const out = run(rs(), s, [
      {
        op: "domain.run",
        command: "blanco.flow.setLane",
        input: { nodeId: "a", laneId: "l2" },
      },
    ]);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.value.applied.scene.nodes.find((n) => n.id === "a")?.props["laneId"]).toBe("l2");
    expect(out.value.applied.scene.nodes.find((n) => n.id === "a")?.props["responsibleRole"]).toBe(
      "Eng",
    );
  });

  it("U-05: activity belongs to at most one lane (laneId single value, null allowed)", () => {
    const s = scene([lane("l1"), step("a", "activity", "l1")]);
    const out = run(rs(), s, []);
    expect(out.ok).toBe(true);
    const s2 = scene([step("a", "activity", null)]);
    expect(run(rs(), s2, []).ok).toBe(true);
  });

  it("F05-02: labelled decision branch ending at free point warns as unconnected", () => {
    const s = scene(
      [step("start", "activity"), step("d", "decision"), step("a", "activity")],
      [
        edge("in", "start", "d", ""),
        {
          id: "free",
          type: "blanco.flow.edge",
          v: 1,
          order: "h",
          a: { kind: "bound", target: "d", portId: "out", fallback: { x: 0, y: 0 } },
          b: { kind: "point", x: 10, y: 10 },
          props: {},
          texts: { condition: "Yes" },
        },
        edge("ok", "d", "a", "No"),
      ],
    );
    const out = run(rs(), s, [
      { op: "field.set", target: "node", id: "d", path: ["label"], value: "d" },
    ]);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(
      out.value.warnings.some(
        (w) => w.severity === "warning" && w.message.toLowerCase().includes("unconnected"),
      ),
    ).toBe(true);
  });

  it("hard rule 11: unknown props survive insertStep", () => {
    const s = scene(
      [
        step("a", "activity"),
        {
          ...step("b", "end"),
          props: { laneId: null, mystery: 1 },
          texts: { label: "b", note: "keep" },
        },
      ],
      [
        {
          ...edge("e1", "a", "b", "Yes"),
          props: { opaque: 7 },
          texts: { condition: "Yes", extra: "keep" },
        },
      ],
    );
    const out = value(
      run(rs(), s, [
        {
          op: "domain.run",
          command: "blanco.flow.insertStep",
          input: { edgeId: "e1", stepId: "s1", newEdgeId: "e2", laneId: null, kind: "activity" },
        },
      ]),
    ).applied.scene;
    expect(out.nodes.find((n) => n.id === "b")?.props["mystery"]).toBe(1);
    expect(out.nodes.find((n) => n.id === "b")?.texts["note"]).toBe("keep");
    const left = out.edges.find((e) => e.id === "e1");
    const right = out.edges.find((e) => e.id === "e2");
    expect(left?.props["opaque"]).toBe(7);
    expect(left?.texts["extra"]).toBe("keep");
    expect(right?.props["opaque"]).toBe(7);
    expect(right?.texts["extra"]).toBe("keep");
  });
});

const home = { ...lane("home"), props: { responsibleRole: "Review" } };
const destination = { ...lane("dest"), props: { responsibleRole: "Publish" } };
const activity = {
  ...step("a", "activity", "home"),
  props: { laneId: "home", responsibleRole: "Review" },
};
const set = (id: string, key: string, v: string | null) => ({
  op: "field.set" as const,
  target: "node" as const,
  id,
  path: [key],
  value: v,
});
const move = (laneId: string | null) => ({
  op: "domain.run" as const,
  command: "blanco.flow.setLane",
  input: { nodeId: "a", laneId },
});
it("U-05 regression: original raw stale-role move is blocked and setLane coherently updates both fields", () => {
  const s = scene([home, destination, activity]);
  expect(run(rs(), s, [set("a", "laneId", "dest")]).ok).toBe(false);
  const r = value(run(rs(), s, [move("dest")]));
  expect(r.applied.scene.nodes.find((n) => n.id === "a")?.props).toEqual({
    laneId: "dest",
    responsibleRole: "Publish",
  });
  expect(s.nodes.find((n) => n.id === "a")?.props).toEqual({
    laneId: "home",
    responsibleRole: "Review",
  });
});
it("U-05 regression: raw move into a roleless lane cannot retain the previous lane role", () => {
  const s = scene([home, lane("dest"), activity]);
  expect(run(rs(), s, [set("a", "laneId", "dest")]).ok).toBe(false);
});
it("U-05 regression: raw null role cannot erase a role assigned by the lane", () => {
  const s = scene([home, activity]);
  expect(run(rs(), s, [set("a", "responsibleRole", null)]).ok).toBe(false);
});
it("U-05 regression: raw unset cannot strip a lane-derived role", () => {
  const s = scene([home, activity]);
  expect(
    run(rs(), s, [{ op: "field.unset", target: "node", id: "a", path: ["responsibleRole"] }]).ok,
  ).toBe(false);
});
it("U-05 regression: raw add to a named lane cannot supply a non-string role", () => {
  const s = scene([home]);
  expect(
    run(rs(), s, [
      {
        op: "node.add",
        node: { ...activity, props: { ...activity.props, responsibleRole: ["Review"] } },
      },
    ]).ok,
  ).toBe(false);
});
it("U-05 regression: setLane clears the old role when leaving assigned lane", () => {
  const s = scene([home, activity, lane("dest")]);
  for (const id of ["dest", null])
    expect(
      value(run(rs(), s, [move(id)])).applied.scene.nodes.find((n) => n.id === "a")?.props,
    ).toEqual({ laneId: id, responsibleRole: null });
});
it("U-05 regression: wrapped core reports the original warning; mixed writes report it once", async () => {
  const { coreRules, coreShapes } = await import("@blanco/rules");
  const { createFlowAwareCoreRules } = await import("./index");
  const setOfRules = value(
    createRuleSet({
      shapes: [...coreShapes, ...flowShapes],
      rules: [createFlowAwareCoreRules(coreRules), createFlowRules()],
    }),
  );
  const s = scene(
    [step("a", "activity"), step("d", "decision"), step("b", "end")],
    [edge("in", "a", "d")],
  );
  const put = { op: "edge.put" as const, ...edge("out", "d", "b"), type: "core.connector" };
  const warnings = (ops: Parameters<typeof run>[2]) =>
    value(run(setOfRules, s, ops)).warnings.filter((w) => w.path[1] === "out");
  expect(warnings([put])).toHaveLength(1);
  expect(warnings([put, set("d", "label", "Decision")])).toHaveLength(1);
  expect(warnings([put, { op: "edge.remove", id: "in" }])).toHaveLength(1);
  expect(
    warnings([
      put,
      { op: "edge.put", ...edge("temporary", "a", "b", "Yes") },
      { op: "edge.remove", id: "temporary" },
    ]),
  ).toHaveLength(1);
});

it("U-05 regression: insertStep initializes the assigned lane role", () => {
  const s = scene(
    [home, step("a", "activity"), step("b", "end")],
    [edge("original", "a", "b", "Yes")],
  );
  const result = value(
    run(rs(), s, [
      {
        op: "domain.run",
        command: "blanco.flow.insertStep",
        input: {
          edgeId: "original",
          stepId: "inserted",
          newEdgeId: "split",
          laneId: "home",
          kind: "activity",
        },
      },
    ]),
  );
  expect(
    result.applied.scene.nodes.find((n) => n.id === "inserted")?.props["responsibleRole"],
  ).toBe("Review");
});
it("U-05 regression: raw role definitions on a lane must be string, null, or omitted", () => {
  expect(
    run(rs(), scene([home]), [
      { op: "field.set", target: "node", id: "home", path: ["responsibleRole"], value: ["Review"] },
    ]).ok,
  ).toBe(false);
});

it.each(["viewer", "commenter"] as const)(
  "arch p11: denies %s before dispatching plugin commands",
  (role) => {
    const rules = createFlowRules();
    const context = { scene: scene([]), actorId: "u", role, now: 0, readPrivate: () => undefined };
    for (const command of [
      "blanco.flow.unknown",
      "blanco.flow.insertStep",
      "blanco.flow.setLane",
    ]) {
      expect(rules.authorizeAndExpand(context, command, null), command).toMatchObject({
        ok: false,
        problem: { code: "PERMISSION_DENIED", retryable: false },
      });
    }
  },
);
