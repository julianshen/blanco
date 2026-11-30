import { expect, it } from "vitest";
import { applyOps, canonicalJson, sha256Utf8 } from "@blanco/model";
import type { Op, Result, Role, SceneNode } from "@blanco/model";
import { createRuleSet } from "./rule-set";
import { runTransaction } from "./pipeline";
import type { DomainRules } from "./contracts";
import { definitions, edge, node, plugin, scene, shape } from "./test-plugin";

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}
function run(
  ops: readonly Op[],
  input = scene(),
  plugins: readonly DomainRules[] = [plugin()],
  role: Role = "editor",
) {
  return runTransaction(value(createRuleSet({ shapes: definitions(), rules: plugins })), {
    context: { scene: input, actorId: "user", role, now: 123, readPrivate: () => undefined },
    ops,
    env: { requestId: "request" },
  });
}
function code(result: Result<unknown>, expected: string) {
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.problem.code).toBe(expected);
    expect(result.problem.requestId).toBe("request");
  }
}

it("hard rule 10: raw command-only writes fail, trusted plans pass, read-only never passes", () => {
  code(
    run([{ op: "field.set", target: "node", id: "col", path: ["limit"], value: 3 }]),
    "RULE_VIOLATION",
  );
  code(run([{ op: "field.unset", target: "node", id: "col", path: ["limit"] }]), "RULE_VIOLATION");
  const out = value(
    run([{ op: "domain.run", command: "test.board.move", input: { parentId: "col", limit: 3 } }]),
  );
  expect(out.applied.scene.nodes[0]?.props["limit"]).toBe(3);
  const readonly: Op = { op: "field.set", target: "node", id: "col", path: ["computed"], value: 3 };
  code(run([readonly]), "RULE_VIOLATION");
  code(
    run([{ op: "domain.run", command: "test.board.move", input: {} }], scene(), [
      plugin({
        authorizeAndExpand: () => ({
          ok: true,
          value: { ops: [readonly], privateWrites: [], warnings: [] },
        }),
      }),
    ]),
    "RULE_VIOLATION",
  );
});
it("arch p10: raw placement cannot bypass final limits and shape validation is atomic", () => {
  const input = scene({
    nodes: [node("col", { type: "test.board.column", props: { limit: 0 } }), node("card")],
  });
  const before = canonicalJson(input);
  code(
    run([{ op: "node.place", id: "card", parentId: "col", order: "h" }], input),
    "RULE_VIOLATION",
  );
  code(
    run([{ op: "field.set", target: "node", id: "card", path: ["title"], value: 42 }], input),
    "VALIDATION",
  );
  expect(canonicalJson(input)).toBe(before);
});
it("arch p10: unknown types cannot be created or mutated and survive unrelated changes", () => {
  const unknown = node("unknown", { type: "missing.card", props: { opaque: [1, 2] } });
  const input = scene({ nodes: [node("card"), unknown] });
  code(run([{ op: "node.add", node: { ...unknown, id: "new" } }], input), "RULE_VIOLATION");
  code(
    run([{ op: "node.place", id: "unknown", parentId: null, order: "a" }], input),
    "RULE_VIOLATION",
  );
  const out = value(
    run([{ op: "field.set", target: "node", id: "card", path: ["title"], value: "ok" }], input),
  );
  expect(out.applied.scene.nodes.find((n) => n.id === "unknown")).toEqual(unknown);
  code(
    run([{ op: "edge.put", ...edge("unknown-edge", { type: "missing.edge" }) }]),
    "RULE_VIOLATION",
  );
});
const unowned = node("table", { type: "table.entity", props: { title: "Orders" } });
it.each([
  { op: "node.add", node: { ...unowned, id: "new-table", order: "a" } },
  { op: "field.set", target: "node", id: unowned.id, path: ["title"], value: "Customers" },
  { op: "field.unset", target: "node", id: unowned.id, path: ["title"] },
  { op: "node.place", id: unowned.id, parentId: null, order: "a" },
  { op: "node.remove", id: unowned.id },
  { op: "node.lock", id: unowned.id, locked: true },
  { op: "node.assets", id: unowned.id, assetIds: [] },
  {
    op: "text.replaceIf",
    at: { nodeId: unowned.id, field: "title" },
    expectedHash: sha256Utf8(""),
    text: "Orders",
  },
] satisfies Op[])("arch p10: $op refuses a registered node type without owning rules", (op) => {
  const registered = value(createRuleSet({ shapes: definitions(), rules: [plugin()] }));
  const table = shape(unowned.type);
  // Inject only a shape to test the pipeline guard independently of createRuleSet.
  const input = scene({ nodes: [unowned] });
  const before = canonicalJson(input);
  const result = runTransaction(
    { ...registered, shape: (type) => (type === table.type ? table : registered.shape(type)) },
    {
      context: {
        scene: input,
        actorId: "user",
        role: "editor",
        now: 0,
        readPrivate: () => undefined,
      },
      ops: [op],
      env: { requestId: "request" },
    },
  );
  expect(result).toMatchObject({
    ok: false,
    problem: { code: "RULE_VIOLATION", message: "Missing node rules for table.entity" },
  });
  expect(canonicalJson(input)).toBe(before);
});

it("arch p5: dispositions are inserted immediately before removal and invert cleanly", () => {
  const bound = {
    kind: "bound",
    target: "card",
    portId: "out",
    fallback: { x: 12, y: 34 },
  } as const;
  const input = scene({
    edges: [
      edge("free", { a: bound, b: bound }),
      edge("remove", { a: bound, props: { remove: true } }),
    ],
  });
  const out = value(run([{ op: "node.remove", id: "card" }], input));
  expect(out.normalized.map((op) => op.op)).toEqual(["edge.put", "edge.remove", "node.remove"]);
  expect(out.applied.scene.edges[0]?.a).toEqual({ kind: "point", x: 12, y: 34 });
  expect(out.applied.scene.edges[0]?.b).toEqual({ kind: "point", x: 12, y: 34 });
  expect(out.applied.removed).toEqual(["remove", "card"]);
  expect(
    canonicalJson(
      value(applyOps(out.applied.scene, out.applied.inverse, { requestId: "undo", maxOps: 200 }))
        .scene,
    ),
  ).toBe(canonicalJson(input));
  const earlier = value(
    run(
      [
        { op: "edge.remove", id: "free" },
        { op: "edge.remove", id: "remove" },
        { op: "node.remove", id: "card" },
      ],
      input,
    ),
  );
  expect(earlier.normalized).toHaveLength(3);
});
it("arch p9: port identity and both endpoint directions are enforced", () => {
  for (const [end, portId] of [
    ["a", "missing"],
    ["a", "in"],
    ["b", "out"],
  ] as const)
    code(
      run([
        {
          op: "edge.put",
          ...edge("e", {
            [end]: { kind: "bound", target: "card", portId, fallback: { x: 0, y: 0 } },
          }),
        },
      ]),
      "VALIDATION",
    );
  expect(
    run([
      {
        op: "edge.put",
        ...edge("e", {
          a: { kind: "bound", target: "card", portId: "out", fallback: { x: 0, y: 0 } },
          b: { kind: "bound", target: "card", portId: "in", fallback: { x: 0, y: 0 } },
        }),
      },
    ]).ok,
  ).toBe(true);
});
it("arch p10: expansion sees staged scene and private writes, and collects warnings", () => {
  const observations: unknown[] = [];
  const base = plugin();
  const rules = plugin({
    authorizeAndExpand: (ctx, command, input) => {
      observations.push([
        ctx.scene.nodes.find((n) => n.id === "card")?.parentId,
        ctx.readPrivate("counter"),
      ]);
      const plan = base.authorizeAndExpand(ctx, command, input);
      return plan.ok
        ? { ok: true, value: { ...plan.value, warnings: [{ path: [], message: "warning" }] } }
        : plan;
    },
  });
  const out = value(
    run(
      [
        { op: "domain.run", command: "test.board.move", input: { parentId: "col" } },
        { op: "domain.run", command: "test.board.move", input: {} },
      ],
      scene(),
      [rules],
    ),
  );
  expect(observations).toEqual([
    [null, undefined],
    ["col", 1],
  ]);
  expect(out.privateWrites).toEqual([
    { key: "counter", value: 1 },
    { key: "counter", value: 2 },
  ]);
  expect(out.warnings).toHaveLength(2);
});
it("R-24: nested commands and history are rejected and total expanded limits apply", () => {
  for (const op of [
    { op: "domain.run", command: "missing.run", input: {} },
    { op: "history.undo", txnId: "t" },
  ] satisfies Op[])
    code(run([op]), op.op === "domain.run" ? "RULE_VIOLATION" : "VALIDATION");
  for (const op of [
    { op: "domain.run", command: "test.board.move", input: {} },
    { op: "history.redo", txnId: "t" },
  ] satisfies Op[]) {
    code(
      run([{ op: "domain.run", command: "test.board.move", input: {} }], scene(), [
        plugin({
          authorizeAndExpand: () => ({
            ok: true,
            value: { ops: [op], privateWrites: [], warnings: [] },
          }),
        }),
      ]),
      "VALIDATION",
    );
  }
  const set: Op = { op: "field.set", target: "node", id: "card", path: ["title"], value: "ok" };
  code(run(Array<Op>(101).fill(set)), "TOO_LARGE");
  code(
    run([{ op: "domain.run", command: "test.board.move", input: {} }], scene(), [
      plugin({
        authorizeAndExpand: () => ({
          ok: true,
          value: { ops: Array<Op>(101).fill(set), privateWrites: [], warnings: [] },
        }),
      }),
    ]),
    "TOO_LARGE",
  );
});
it("arch p9: roles gate document writes", () => {
  const ops: Op[] = [{ op: "node.place", id: "card", parentId: null, order: "a" }];
  for (const role of ["viewer", "commenter"] as const)
    code(run(ops, scene(), [plugin()], role), "PERMISSION_DENIED");
  for (const role of ["editor", "owner"] as const)
    expect(run(ops, scene(), [plugin()], role).ok).toBe(true);
});
it("hard rule 10: 200 seeded mixed transactions invert and are deterministic", () => {
  let seed = 123;
  for (let trial = 0; trial < 200; trial++) {
    const ops: Op[] = [];
    for (let i = 0; i < 1 + (trial % 10); i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      ops.push(
        seed % 2
          ? {
              op: "domain.run",
              command: "test.board.move",
              input: { parentId: "col", limit: 2 + (seed % 4) },
            }
          : { op: "field.set", target: "node", id: "card", path: ["title"], value: String(seed) },
      );
    }
    const input = scene(),
      before = canonicalJson(input);
    const out = value(run(ops, input));
    expect(run(ops, input)).toEqual({ ok: true, value: out });
    expect(
      canonicalJson(
        value(applyOps(out.applied.scene, out.applied.inverse, { requestId: "undo", maxOps: 200 }))
          .scene,
      ),
    ).toBe(before);
    expect(canonicalJson(input)).toBe(before);
  }
});

it("arch p10: final validation includes removed types and commands with no public operations", () => {
  const rejecting = plugin({ validateFinal: () => [{ path: [], message: "Rejected" }] });
  code(run([{ op: "node.remove", id: "card" }], scene(), [rejecting]), "RULE_VIOLATION");
  code(
    run([{ op: "domain.run", command: "test.board.move", input: {} }], scene({ nodes: [] }), [
      plugin({
        authorizeAndExpand: () => ({
          ok: true,
          value: { ops: [], privateWrites: [], warnings: [] },
        }),
        validateFinal: (ctx, next, affected) => rejecting.validateFinal(ctx, next, affected),
      }),
    ]),
    "RULE_VIOLATION",
  );
});
it("arch p10: private deletions shadow prior state and final rules see staged writes", () => {
  const seen: unknown[] = [];
  const rules = value(
    createRuleSet({
      shapes: definitions(),
      rules: [
        plugin({
          authorizeAndExpand: (ctx) => {
            seen.push(ctx.readPrivate("counter"));
            return {
              ok: true,
              value: { ops: [], privateWrites: [{ key: "counter", value: null }], warnings: [] },
            };
          },
          validateFinal: (ctx) => {
            seen.push(ctx.readPrivate("counter"));
            return [];
          },
        }),
      ],
    }),
  );
  const result = runTransaction(rules, {
    context: { scene: scene(), actorId: "user", role: "owner", now: 0, readPrivate: () => 7 },
    ops: [
      { op: "domain.run", command: "test.board.move", input: {} },
      { op: "domain.run", command: "test.board.move", input: {} },
    ],
    env: { requestId: "request" },
  });
  expect(result.ok).toBe(true);
  expect(seen).toEqual([7, undefined, undefined]);
});
it("R-24: unowned edge types cannot be created or changed and survive unrelated operations", () => {
  const unknown = edge("unknown", { type: "missing.link", props: { opaque: [1, 2] } });
  const input = scene({ edges: [unknown] });
  for (const op of [
    { op: "edge.put", ...unknown, id: "new" },
    { op: "edge.put", ...unknown, props: {} },
    { op: "edge.put", ...unknown, type: "test.board.link" },
    { op: "edge.remove", id: "unknown" },
    { op: "field.set", target: "edge", id: "unknown", path: ["opaque"], value: 3 },
  ] satisfies Op[])
    code(run([op], input), "RULE_VIOLATION");
  const out = value(run([{ op: "node.place", id: "card", parentId: null, order: "a" }], input));
  expect(out.applied.scene.edges).toEqual([unknown]);
  expect(input.edges).toEqual([unknown]);
  const bound = edge("bound", {
    type: "missing.link",
    a: { kind: "bound", target: "card", portId: "out", fallback: { x: 0, y: 0 } },
  });
  code(run([{ op: "node.remove", id: "card" }], scene({ edges: [bound] })), "RULE_VIOLATION");
});
it("R-24: owned edges need no node shape and their final rules enforce raw field invariants", () => {
  expect(definitions().some((shape) => shape.type === "test.board.link")).toBe(false);
  expect(run([{ op: "edge.put", ...edge("e") }]).ok).toBe(true);
  code(
    run(
      [{ op: "field.set", target: "edge", id: "e", path: ["x"], value: 1 }],
      scene({ edges: [edge("e")] }),
      [plugin({ validateFinal: () => [{ path: [], message: "edge rejected" }] })],
    ),
    "RULE_VIOLATION",
  );
});
it("R-24: inserted dispositions count toward the transaction limit", () => {
  const input = scene({
    edges: [
      edge("e", { a: { kind: "bound", target: "card", portId: "out", fallback: { x: 0, y: 0 } } }),
    ],
  });
  const result = runTransaction(
    value(createRuleSet({ shapes: definitions(), rules: [plugin()] })),
    {
      context: {
        scene: input,
        actorId: "user",
        role: "editor",
        now: 0,
        readPrivate: () => undefined,
      },
      ops: [{ op: "node.remove", id: "card" }],
      env: { requestId: "request", maxOps: 1 },
    },
  );
  code(result, "TOO_LARGE");
  expect(input.nodes.some((n) => n.id === "card")).toBe(true);
  expect(input.edges[0]?.a.kind).toBe("bound");
});
it("arch p15: remove and recreate within a transaction is DELETED for nodes and edges", () => {
  const input = scene({ edges: [edge("e")] });
  for (const ops of [
    [
      { op: "node.remove", id: "card" },
      { op: "node.add", node: node("card") },
    ],
    [
      { op: "edge.remove", id: "e" },
      { op: "edge.put", ...edge("e") },
    ],
    [
      { op: "node.remove", id: "card" },
      { op: "edge.put", ...edge("card") },
    ],
    [
      { op: "edge.remove", id: "e" },
      { op: "node.add", node: node("e") },
    ],
  ] satisfies Op[][]) {
    code(run(ops, input), "DELETED");
    code(
      run([{ op: "domain.run", command: "test.board.move", input: {} }], input, [
        plugin({
          authorizeAndExpand: () => ({ ok: true, value: { ops, privateWrites: [], warnings: [] } }),
        }),
      ]),
      "DELETED",
    );
  }
  expect(input.nodes.some((n) => n.id === "card")).toBe(true);
  expect(input.edges).toHaveLength(1);
});
it("R-24: returned plugin failures stay problems but callback exceptions propagate", () => {
  const input = scene(),
    before = canonicalJson(input);
  const first: Op = {
    op: "field.set",
    target: "node",
    id: "card",
    path: ["title"],
    value: "staged",
  };
  code(
    run([first, { op: "domain.run", command: "test.board.bad", input: {} }], input),
    "VALIDATION",
  );
  const bug = new Error("callback");
  expect(() =>
    run([first], input, [
      plugin({
        validateFinal: () => {
          throw bug;
        },
      }),
    ]),
  ).toThrow(bug);
  expect(canonicalJson(input)).toBe(before);
});

it("arch p9: removing an edge later cannot conceal an invalid port in an earlier put", () => {
  code(
    run([
      {
        op: "edge.put",
        ...edge("e", {
          a: { kind: "bound", target: "card", portId: "missing", fallback: { x: 0, y: 0 } },
        }),
      },
      { op: "edge.remove", id: "e" },
    ]),
    "VALIDATION",
  );
});

it("hard rule 10: raw node.add protected props require defaults while plans may choose command-only values", () => {
  const make = (props: Record<string, number>): Op => ({
    op: "node.add",
    node: node("new", { type: "test.board.column", props }),
  });
  code(run([make({ limit: 99 })]), "RULE_VIOLATION");
  code(run([make({ computed: 999 })]), "RULE_VIOLATION");
  expect(run([make({ limit: 2 })]).ok).toBe(true);
  expect(run([make({})]).ok).toBe(true);
  const planned = (op: Op) =>
    run([{ op: "domain.run", command: "test.board.move", input: {} }], scene(), [
      plugin({
        authorizeAndExpand: () => ({
          ok: true,
          value: { ops: [op], privateWrites: [], warnings: [] },
        }),
      }),
    ]);
  expect(planned(make({ limit: 99 })).ok).toBe(true);
  code(planned(make({ computed: 999 })), "RULE_VIOLATION");
});
it("hard rule 10: node.add checks nested leaves, empty containers and deeply equal array defaults", () => {
  const definition = shape("test.board.card", {
    defaults: () => ({
      pose: node("x").pose,
      texts: {},
      props: { settings: { limit: 2 }, data: [{ a: 1, b: 2 }], empty: {} },
    }),
    fieldAccess: (path) =>
      path.join(".") === "settings.limit" || path[0] === "data" || path[0] === "empty"
        ? "read-only"
        : "writable",
  });
  const registry = value(createRuleSet({ shapes: [definition], rules: [plugin()] }));
  const attempt = (props: SceneNode["props"]) =>
    runTransaction(registry, {
      context: {
        scene: scene({ nodes: [] }),
        actorId: "user",
        role: "owner",
        now: 0,
        readPrivate: () => undefined,
      },
      ops: [{ op: "node.add", node: node("new", { props }) }],
      env: { requestId: "request" },
    });
  expect(attempt({ settings: { limit: 2 }, data: [{ b: 2, a: 1 }], empty: {} }).ok).toBe(true);
  code(attempt({ settings: { limit: 3 } }), "RULE_VIOLATION");
  code(attempt({ data: [{ a: 2, b: 1 }] }), "RULE_VIOLATION");
  code(attempt({ data: [] }), "RULE_VIOLATION");
  code(attempt({ empty: [] }), "RULE_VIOLATION");
});

it("arch p10: validateFinal warning severity does not reject and is returned in warnings", () => {
  const rules = plugin({
    validateFinal: () => [{ path: ["col", "limit"], message: "Soft limit", severity: "warning" }],
  });
  const out = run(
    [{ op: "field.set", target: "node", id: "card", path: ["title"], value: "ok" }],
    scene(),
    [rules],
  );
  expect(out.ok).toBe(true);
  if (!out.ok) return;
  expect(out.value.warnings).toEqual([
    { path: ["col", "limit"], message: "Soft limit", severity: "warning" },
  ]);
});

it("arch p10: validateFinal blocking issues reject and warnings are not returned on failure", () => {
  const rules = plugin({
    validateFinal: () => [
      { path: ["col", "limit"], message: "Soft limit", severity: "warning" },
      { path: ["col", "id"], message: "Hard fail" },
    ],
  });
  const out = run(
    [{ op: "field.set", target: "node", id: "card", path: ["title"], value: "ok" }],
    scene(),
    [rules],
  );
  expect(out.ok).toBe(false);
  if (out.ok) return;
  expect(out.problem.code).toBe("RULE_VIOLATION");
  expect(out.problem.message).toContain("Hard fail");
  expect(out.problem.message).not.toContain("Soft limit");
});
