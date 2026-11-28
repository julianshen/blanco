import { describe, expect, it } from "vitest";
import type { JsonValue, Op, Result, Scene, SceneEdge, SceneNode } from "@blanco/model";
import { createRuleSet, runTransaction, type RuleSet } from "@blanco/rules";
import {
  ARCHITECTURE_EDGE_TYPE,
  ARCHITECTURE_MANIFEST,
  architectureShapes,
  createArchitectureRules,
} from "./index";

function value<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.problem.message);
  return r.value;
}

function makeNode(
  id: string,
  kind: "service" | "database" | "queue" | "worker" | "boundary",
  patch: Partial<SceneNode> = {},
): SceneNode {
  const shape = architectureShapes.find((s) => s.type === `blanco.architecture.${kind}`);
  if (!shape) throw new Error(`Missing shape ${kind}`);
  const def = shape.defaults();
  return {
    id,
    type: shape.type,
    v: 1,
    parentId: null,
    order: "h",
    ...def,
    ...patch,
    props: { ...def.props, ...(patch.props ?? {}) },
    texts: { ...def.texts, ...(patch.texts ?? {}) },
    assetIds: patch.assetIds ?? [],
  };
}

function rs(): RuleSet {
  return value(createRuleSet({ shapes: architectureShapes, rules: [createArchitectureRules()] }));
}

function scene(nodes: readonly SceneNode[], edges: readonly SceneEdge[] = []): Scene {
  return {
    format: "blanco",
    version: 1,
    id: "arch-board",
    title: "Arch",
    nodes,
    edges,
    assets: [],
  };
}

function run(
  set: RuleSet,
  s: Scene,
  ops: readonly Op[],
  role: "owner" | "editor" | "viewer" | "commenter" = "editor",
) {
  return runTransaction(set, {
    context: { scene: s, actorId: "u1", role, now: 100, readPrivate: () => undefined },
    ops,
    env: { requestId: "req" },
  });
}

describe("TASK-19 U-04 architecture rules", () => {
  it("U-04 product p17 / arch p20: blanco.architecture.connect identifies compatible endpoints and carries protocol, event, description", () => {
    const s = scene([
      makeNode("svc", "service"),
      makeNode("q", "queue"),
      makeNode("db", "database"),
      makeNode("bnd", "boundary"),
    ]);
    const set = rs();

    const okRes = value(
      run(set, s, [
        {
          op: "domain.run",
          command: "blanco.architecture.connect",
          input: {
            edgeId: "e1",
            from: { nodeId: "svc", portId: "out" },
            to: { nodeId: "q", portId: "in" },
            protocol: "AMQP",
            event: "image.uploaded",
            description: "Enqueue image resize job",
          },
        },
        {
          op: "domain.run",
          command: "blanco.architecture.connect",
          input: {
            edgeId: "e2",
            from: { nodeId: "svc", portId: "io" },
            to: { nodeId: "db", portId: "io" },
            protocol: "Postgres",
          },
        },
      ]),
    );

    const e1 = okRes.applied.scene.edges.find((e) => e.id === "e1");
    expect(e1?.type).toBe(ARCHITECTURE_EDGE_TYPE);
    expect(e1?.a).toMatchObject({ kind: "bound", target: "svc", portId: "out" });
    expect(e1?.b).toMatchObject({ kind: "bound", target: "q", portId: "in" });
    expect(e1?.props).toMatchObject({
      protocol: "AMQP",
      event: "image.uploaded",
      description: "Enqueue image resize job",
    });

    // Incompatible ports: in -> in, out -> out, in -> out, same port, boundary without ports
    for (const bad of [
      { from: { nodeId: "svc", portId: "in" }, to: { nodeId: "q", portId: "in" } },
      { from: { nodeId: "svc", portId: "out" }, to: { nodeId: "q", portId: "out" } },
      { from: { nodeId: "svc", portId: "in" }, to: { nodeId: "q", portId: "out" } },
      { from: { nodeId: "svc", portId: "io" }, to: { nodeId: "svc", portId: "io" } },
      { from: { nodeId: "svc", portId: "out" }, to: { nodeId: "bnd", portId: "in" } },
      { from: { nodeId: "missing", portId: "out" }, to: { nodeId: "q", portId: "in" } },
    ]) {
      const badRes = run(set, s, [
        {
          op: "domain.run",
          command: "blanco.architecture.connect",
          input: { edgeId: "bad", ...bad },
        },
      ]);
      expect(badRes.ok).toBe(false);
      if (!badRes.ok) {
        // Command-level compatibility/lookup must reject before silently succeeding. [hard rule 10]
        expect(["RULE_VIOLATION", "NOT_FOUND", "VALIDATION"]).toContain(badRes.problem.code);
        expect(badRes.problem.message.length).toBeGreaterThan(0);
      }
    }

    // Proves command itself rejects incompatibility (kills M1): raw incompatible edge.put also rejected, but command path is direct.
    const cmdBad = createArchitectureRules().authorizeAndExpand(
      { scene: s, actorId: "u1", role: "editor", now: 100, readPrivate: () => undefined },
      "blanco.architecture.connect",
      {
        edgeId: "cmd-bad",
        from: { nodeId: "svc", portId: "in" },
        to: { nodeId: "q", portId: "in" },
      },
    );
    expect(cmdBad.ok).toBe(false);
    if (!cmdBad.ok) {
      expect(cmdBad.problem.code).toBe("RULE_VIOLATION");
      expect(cmdBad.problem.message).toContain("compatible");
    }
  });

  it("U-04 acceptance: moving a service between boundaries leaves its edges bound to the same ports", () => {
    const s0 = scene([
      makeNode("b1", "boundary"),
      makeNode("b2", "boundary"),
      makeNode("worker", "worker", { parentId: "b1", texts: { name: "Image Worker" } }),
      makeNode("queue", "queue", { parentId: "b1" }),
      makeNode("storage", "database", { parentId: "b1" }),
    ]);
    const set = rs();
    const s1 = value(
      run(set, s0, [
        {
          op: "domain.run",
          command: "blanco.architecture.connect",
          input: {
            edgeId: "e-queue",
            from: { nodeId: "queue", portId: "out" },
            to: { nodeId: "worker", portId: "in" },
            protocol: "SQS",
            event: "resize",
          },
        },
        {
          op: "domain.run",
          command: "blanco.architecture.connect",
          input: {
            edgeId: "e-storage",
            from: { nodeId: "worker", portId: "out" },
            to: { nodeId: "storage", portId: "in" },
            protocol: "S3",
          },
        },
      ]),
    ).applied.scene;

    const s2 = value(run(set, s1, [{ op: "node.place", id: "worker", parentId: "b2", order: "h" }]))
      .applied.scene;

    expect(s2.nodes.find((n) => n.id === "worker")?.parentId).toBe("b2");
    expect(s2.edges.find((e) => e.id === "e-queue")?.b).toMatchObject({
      kind: "bound",
      target: "worker",
      portId: "in",
    });
    expect(s2.edges.find((e) => e.id === "e-storage")?.a).toMatchObject({
      kind: "bound",
      target: "worker",
      portId: "out",
    });
  });

  it("U-04 acceptance: deleting a service applies the recorded disposition to each edge", () => {
    const s0 = scene([
      makeNode("api", "service"),
      makeNode("worker", "worker"),
      makeNode("db", "database"),
    ]);
    const set = rs();
    const s1 = value(
      run(set, s0, [
        {
          op: "domain.run",
          command: "blanco.architecture.connect",
          input: {
            edgeId: "e-del",
            from: { nodeId: "api", portId: "out" },
            to: { nodeId: "worker", portId: "in" },
            protocol: "gRPC",
          },
        },
        {
          op: "domain.run",
          command: "blanco.architecture.connect",
          input: {
            edgeId: "e-free",
            from: { nodeId: "worker", portId: "out" },
            to: { nodeId: "db", portId: "in" },
            protocol: "SQL",
          },
        },
        {
          op: "field.set",
          target: "edge",
          id: "e-del",
          path: ["dispositions"],
          value: { worker: "remove-edge" },
        },
        {
          op: "field.set",
          target: "edge",
          id: "e-free",
          path: ["dispositions"],
          value: { worker: "free-endpoint" },
        },
      ]),
    ).applied.scene;

    const s2 = value(run(set, s1, [{ op: "node.remove", id: "worker" }])).applied.scene;

    expect(s2.nodes.find((n) => n.id === "worker")).toBeUndefined();
    expect(s2.edges.find((e) => e.id === "e-del")).toBeUndefined();
    const freed = s2.edges.find((e) => e.id === "e-free");
    expect(freed).toBeDefined();
    expect(freed?.a.kind).toBe("point");
    expect(freed?.b).toMatchObject({ kind: "bound", target: "db", portId: "in" });
  });

  it("U-04 product p17: renaming node, changing icon, and renaming event preserve identity and direction", async () => {
    const s0 = scene([makeNode("svc", "service"), makeNode("db", "database")]);
    const set = rs();
    const digest = await globalThis.crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode("Service"),
    );
    const serviceNameHash = [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const s1 = value(
      run(set, s0, [
        {
          op: "domain.run",
          command: "blanco.architecture.connect",
          input: {
            edgeId: "e1",
            from: { nodeId: "svc", portId: "out" },
            to: { nodeId: "db", portId: "in" },
            protocol: "HTTP",
            event: "old.event",
            description: "Persists records",
          },
        },
        {
          op: "text.replaceIf",
          at: { nodeId: "svc", field: "name" },
          expectedHash: serviceNameHash,
          text: "Auth API",
        },
        { op: "field.set", target: "node", id: "svc", path: ["icon"], value: "shield" },
        { op: "field.set", target: "edge", id: "e1", path: ["event"], value: "new.event" },
      ]),
    ).applied.scene;

    const svc = s1.nodes.find((n) => n.id === "svc");
    expect(svc?.texts["name"]).toBe("Auth API");
    expect(svc?.props["icon"]).toBe("shield");
    const edge = s1.edges.find((e) => e.id === "e1");
    expect(edge?.a).toMatchObject({ kind: "bound", target: "svc", portId: "out" });
    expect(edge?.b).toMatchObject({ kind: "bound", target: "db", portId: "in" });
    expect(edge?.props["event"]).toBe("new.event");
  });

  it("hard rule 10: raw edge.put cannot create incompatible endpoints or invalid edge metadata", () => {
    const s0 = scene([makeNode("svc", "service"), makeNode("db", "database")]);
    const set = rs();

    const badBoundCases: { name: string; a: SceneEdge["a"]; b: SceneEdge["b"] }[] = [
      {
        name: "in->in",
        a: { kind: "bound", target: "svc", portId: "in", fallback: { x: 0, y: 0 } },
        b: { kind: "bound", target: "db", portId: "in", fallback: { x: 0, y: 0 } },
      },
      {
        name: "out->out",
        a: { kind: "bound", target: "svc", portId: "out", fallback: { x: 0, y: 0 } },
        b: { kind: "bound", target: "db", portId: "out", fallback: { x: 0, y: 0 } },
      },
      {
        name: "in->out",
        a: { kind: "bound", target: "svc", portId: "in", fallback: { x: 0, y: 0 } },
        b: { kind: "bound", target: "db", portId: "out", fallback: { x: 0, y: 0 } },
      },
      {
        name: "same-node-port",
        a: { kind: "bound", target: "svc", portId: "io", fallback: { x: 0, y: 0 } },
        b: { kind: "bound", target: "svc", portId: "io", fallback: { x: 0, y: 0 } },
      },
      {
        name: "missing-port",
        a: { kind: "bound", target: "svc", portId: "missing", fallback: { x: 0, y: 0 } },
        b: { kind: "bound", target: "db", portId: "in", fallback: { x: 0, y: 0 } },
      },
    ];

    for (const c of badBoundCases) {
      const res = run(set, s0, [
        {
          op: "edge.put",
          id: `raw-bad-${c.name}`,
          type: ARCHITECTURE_EDGE_TYPE,
          v: 1,
          order: "h",
          a: c.a,
          b: c.b,
          props: {},
          texts: {},
        },
      ]);
      expect(res.ok, c.name).toBe(false);
      if (!res.ok) {
        expect(["RULE_VIOLATION", "VALIDATION"]).toContain(res.problem.code);
      }
    }

    expect(
      run(set, s0, [
        {
          op: "edge.put",
          id: "raw-bad-disp",
          type: ARCHITECTURE_EDGE_TYPE,
          v: 1,
          order: "h",
          a: { kind: "bound", target: "svc", portId: "out", fallback: { x: 0, y: 0 } },
          b: { kind: "bound", target: "db", portId: "in", fallback: { x: 0, y: 0 } },
          props: { disposition: "invalid-disposition" },
          texts: {},
        },
      ]).ok,
    ).toBe(false);

    expect(
      run(set, s0, [
        {
          op: "edge.put",
          id: "raw-bad-proto",
          type: ARCHITECTURE_EDGE_TYPE,
          v: 1,
          order: "h",
          a: { kind: "bound", target: "svc", portId: "out", fallback: { x: 0, y: 0 } },
          b: { kind: "bound", target: "db", portId: "in", fallback: { x: 0, y: 0 } },
          props: { protocol: 123 },
          texts: {},
        },
      ]).ok,
    ).toBe(false);
  });

  it("hard rule 11: unknown props survive blanco.architecture.connect", () => {
    const s0 = scene([makeNode("svc", "service"), makeNode("db", "database")]);
    const set = rs();
    const s1 = value(
      run(set, s0, [
        {
          op: "domain.run",
          command: "blanco.architecture.connect",
          input: {
            edgeId: "e1",
            from: { nodeId: "svc", portId: "out" },
            to: { nodeId: "db", portId: "in" },
            protocol: "HTTP",
          },
        },
        { op: "field.set", target: "edge", id: "e1", path: ["custom"], value: { keep: true } },
      ]),
    ).applied.scene;

    const s2 = value(
      run(set, s1, [
        {
          op: "domain.run",
          command: "blanco.architecture.connect",
          input: {
            edgeId: "e1",
            from: { nodeId: "svc", portId: "out" },
            to: { nodeId: "db", portId: "in" },
            event: "updated",
          },
        },
      ]),
    ).applied.scene;

    expect(s2.edges.find((e) => e.id === "e1")?.props["custom"]).toEqual({ keep: true });
    expect(s2.edges.find((e) => e.id === "e1")?.props["protocol"]).toBe("HTTP");
    expect(s2.edges.find((e) => e.id === "e1")?.props["event"]).toBe("updated");
  });

  it("hard rule 5 & permissions: shapes, manifest, and role/input guards behave as specified", () => {
    expect(ARCHITECTURE_MANIFEST.shapeTypes).toHaveLength(5);
    expect(ARCHITECTURE_MANIFEST.commands).toEqual(["blanco.architecture.connect"]);
    for (const shape of architectureShapes) {
      const kind = shape.type.split(".").at(-1) as
        "service" | "database" | "queue" | "worker" | "boundary";
      const n = makeNode("n", kind);
      expect(shape.validate(n)).toEqual([]);
      expect(shape.geometry.hitTest(n, { x: 1, y: 1 }, 0)).toBe(true);
      expect(shape.accessibleName(n).length).toBeGreaterThan(0);
    }

    const s0 = scene([makeNode("svc", "service"), makeNode("db", "database")]);
    const set = rs();
    expect(
      run(
        set,
        s0,
        [
          {
            op: "domain.run",
            command: "blanco.architecture.connect",
            input: {
              edgeId: "e1",
              from: { nodeId: "svc", portId: "out" },
              to: { nodeId: "db", portId: "in" },
            },
          },
        ],
        "viewer",
      ).ok,
    ).toBe(false);
    expect(
      run(set, s0, [
        {
          op: "domain.run",
          command: "blanco.architecture.connect",
          input: { edgeId: "" },
        },
      ]).ok,
    ).toBe(false);
  });
});

const svc = makeNode("s", "service"),
  db = makeNode("d", "database");
const endpoint = (target: string, portId: string) => ({
  kind: "bound" as const,
  target,
  portId,
  fallback: { x: 0, y: 0 },
});
const link: SceneEdge = {
  id: "edge",
  type: ARCHITECTURE_EDGE_TYPE,
  v: 1,
  order: "h",
  a: endpoint("s", "out"),
  b: endpoint("d", "in"),
  props: { protocol: "http", event: "start", description: "doc" },
  texts: {},
};
const connect = (extra: Record<string, JsonValue> = {}) => ({
  op: "domain.run" as const,
  command: "blanco.architecture.connect",
  input: {
    edgeId: "edge",
    from: { nodeId: "s", portId: "out" },
    to: { nodeId: "d", portId: "in" },
    ...extra,
  },
});
it("U-04 regression: same io on canonical link reaches owner-specific validation", () => {
  const r = run(rs(), scene([svc]), [
    { op: "edge.put", ...link, a: endpoint("s", "io"), b: endpoint("s", "io") },
  ]);
  expect(r).toMatchObject({ ok: false, problem: { code: "RULE_VIOLATION" } });
  expect(!r.ok && r.problem.message).toContain("compatible");
});
it("U-04 regression: owned alternate type cannot sidestep incompatible endpoints", () => {
  const r = run(rs(), scene([svc]), [
    {
      op: "edge.put",
      ...link,
      type: "blanco.architecture.unchecked",
      a: endpoint("s", "io"),
      b: endpoint("s", "io"),
    },
  ]);
  expect(r.ok).toBe(false);
});
it("U-04 regression: owned alternate type cannot sidestep metadata validation at creation", () => {
  const variant = { ...link, type: "blanco.architecture.unchecked" };
  expect(
    run(rs(), scene([svc, db]), [{ op: "edge.put", ...variant, props: { event: 42 } }]).ok,
  ).toBe(false);
});
it("U-04 regression: owned alternate type cannot sidestep nested field.set validation", () => {
  const variant = {
    ...link,
    type: "blanco.architecture.unchecked",
    props: { ...link.props, dispositions: { s: "remove-edge" } },
  };
  expect(
    run(rs(), scene([svc, db], [variant]), [
      { op: "field.set", target: "edge", id: "edge", path: ["dispositions", "s"], value: "bogus" },
    ]).ok,
  ).toBe(false);
});
it("U-04 regression: raw replacement cannot escape the rules of an existing architecture link", async () => {
  const { coreRules, coreShapes } = await import("@blanco/rules");
  const set = value(
    createRuleSet({
      shapes: [...architectureShapes, ...coreShapes],
      rules: [createArchitectureRules(), coreRules],
    }),
  );
  const result = run(set, scene([svc, db], [{ ...link, props: { disposition: "remove-edge" } }]), [
    {
      op: "edge.put",
      ...link,
      type: "core.connector",
      a: endpoint("s", "io"),
      b: endpoint("s", "io"),
      props: {},
    },
  ]);
  expect(result.ok).toBe(false);
});
it("U-04 regression: canonical raw field edits reject malformed metadata", () => {
  const cases: readonly (readonly [readonly string[], JsonValue])[] = [
    [["protocol"], 42],
    [["event"], null],
    [["description"], ["doc"]],
    [["dispositions", "s"], "bogus"],
    [["disposition"], "bogus"],
  ];
  for (const [path, value] of cases) {
    const r = run(rs(), scene([svc, db], [link]), [
      { op: "field.set", target: "edge", id: "edge", path, value },
    ]);
    expect(r.ok).toBe(false);
  }
});
it("U-04 regression: valid free endpoints and invalid single-sided directions", () => {
  const point = { kind: "point" as const, x: 10, y: 20 };
  const s = scene([svc, db]);
  for (const ends of [
    { a: link.a, b: point },
    { a: point, b: link.b },
  ])
    expect(run(rs(), s, [{ op: "edge.put", ...link, ...ends }]).ok).toBe(true);
  for (const ends of [
    { a: endpoint("s", "in"), b: point },
    { a: point, b: endpoint("d", "out") },
  ])
    expect(run(rs(), s, [{ op: "edge.put", ...link, ...ends }]).ok).toBe(false);
});
it.each([
  [0, 500, 248],
  [Math.PI / 2, 652, 300],
])("U-04 regression: nested fallback composes parent rotation %s", (r, x, y) => {
  const boundary = makeNode("b", "boundary", { pose: { x: 300, y: 200, w: 500, h: 300, r } });
  const nested = { ...svc, parentId: "b" };
  const out = value(run(rs(), scene([boundary, nested, db]), [connect()]));
  const source = out.applied.scene.edges[0]?.a;
  if (source?.kind !== "bound") throw new Error("Missing source");
  expect(source.fallback.x).toBeCloseTo(x);
  expect(source.fallback.y).toBeCloseTo(y);
});
it("U-04 regression: connect keeps existing newer plugin version or refuses an incompatible rewrite", () => {
  const s = scene(
    [svc, db],
    [{ ...link, v: 7, props: { ...link.props, opaque: { part: "stable" } } }],
  );
  const out = run(rs(), s, [connect({ event: "next" })]);
  expect(out).toMatchObject({ ok: false, problem: { code: "INCOMPATIBLE_VERSION" } });
  expect(s.edges[0]?.v).toBe(7);
});
it.each<Record<string, JsonValue>>([
  { extra: true },
  { from: { nodeId: "s", portId: "out", extra: true } },
])("U-04 regression: connect refuses undeclared keys %j", (extra) => {
  expect(run(rs(), scene([svc, db]), [connect(extra)]).ok).toBe(false);
});

it("U-04 regression: connect cannot repurpose an existing core connector ID", async () => {
  const { coreRules, coreShapes } = await import("@blanco/rules");
  const set = value(
    createRuleSet({
      shapes: [...architectureShapes, ...coreShapes],
      rules: [createArchitectureRules(), coreRules],
    }),
  );
  const s = scene([svc, db], [{ ...link, type: "core.connector", props: { route: "elbow" } }]);
  expect(run(set, s, [connect()]).ok).toBe(false);
});

it("U-04 regression: final validation rejects stored unknown node types in its namespace", () => {
  const unknown = { ...svc, id: "unknown", type: "blanco.architecture.future" };
  expect(
    run(rs(), scene([svc, unknown]), [
      { op: "field.set", target: "node", id: "s", path: ["icon"], value: "next" },
    ]).ok,
  ).toBe(false);
});
it("U-04 regression: removal followed by re-add cannot retype the same edge ID", async () => {
  const { coreRules, coreShapes } = await import("@blanco/rules");
  const set = value(
    createRuleSet({
      shapes: [...architectureShapes, ...coreShapes],
      rules: [createArchitectureRules(), coreRules],
    }),
  );
  expect(
    run(set, scene([svc, db], [{ ...link, props: {} }]), [
      { op: "edge.remove", id: link.id },
      { op: "edge.put", ...link, type: "core.connector", props: {} },
    ]).ok,
  ).toBe(false);
});
it("U-04 regression: raw edge.put cannot downgrade an existing newer link", () => {
  const s = scene([svc, db], [{ ...link, v: 7 }]);
  expect(run(rs(), s, [{ op: "edge.put", ...link }]).ok).toBe(false);
});

it.each(["viewer", "commenter"] as const)(
  "arch p11: denies %s before dispatching plugin commands",
  (role) => {
    const rules = createArchitectureRules();
    const context = { scene: scene([]), actorId: "u", role, now: 0, readPrivate: () => undefined };
    for (const command of ["blanco.architecture.unknown", "blanco.architecture.connect"]) {
      expect(rules.authorizeAndExpand(context, command, null), command).toMatchObject({
        ok: false,
        problem: { code: "PERMISSION_DENIED", retryable: false },
      });
    }
  },
);
