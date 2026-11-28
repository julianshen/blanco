import { describe, expect, it } from "vitest";
import { keyBetween } from "@blanco/model";
import type { JsonValue, Op, Result, Scene, SceneNode } from "@blanco/model";
import { createRuleSet, runTransaction, type RuleSet } from "@blanco/rules";
import { createSequenceRules, SEQUENCE_MANIFEST, sequenceShapes } from "./index";

function value<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.problem.message);
  return r.value;
}

function makeNode(
  id: string,
  kind: "participant" | "activation" | "fragment" | "event",
  patch: Partial<SceneNode> = {},
): SceneNode {
  const shape = sequenceShapes.find((s) => s.type === `blanco.sequence.${kind}`);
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
  return value(createRuleSet({ shapes: sequenceShapes, rules: [createSequenceRules()] }));
}

function scene(nodes: readonly SceneNode[]): Scene {
  return {
    format: "blanco",
    version: 1,
    id: "seq-board",
    title: "Sequence",
    nodes,
    edges: [],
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

describe("TASK-19 U-06 sequence rules", () => {
  it("U-06 acceptance: a return cannot be ordered before its call", () => {
    const s = scene([
      makeNode("app", "participant", { order: "a", texts: { name: "App" } }),
      makeNode("api", "participant", { order: "b", texts: { name: "API" } }),
      makeNode("call1", "event", {
        order: "c",
        props: {
          kind: "sync",
          fromParticipantId: "app",
          toParticipantId: "api",
          callEventId: null,
        },
        texts: { label: "POST /favorites" },
      }),
      makeNode("ret1", "event", {
        order: "m",
        props: {
          kind: "return",
          fromParticipantId: "api",
          toParticipantId: "app",
          callEventId: "call1",
        },
        texts: { label: "201" },
      }),
    ]);
    const set = rs();

    // Moving return before its call is rejected
    expect(
      run(set, s, [
        {
          op: "domain.run",
          command: "blanco.sequence.reorder",
          input: { eventId: "ret1", position: { at: "before", id: "call1" }, fragmentId: null },
        },
      ]).ok,
    ).toBe(false);

    // Moving call after its return is also rejected
    expect(
      run(set, s, [
        {
          op: "domain.run",
          command: "blanco.sequence.reorder",
          input: { eventId: "call1", position: { at: "after", id: "ret1" }, fragmentId: null },
        },
      ]).ok,
    ).toBe(false);

    // Moving return into a fragment that precedes call1 is rejected
    const sFrag = scene([
      ...s.nodes,
      makeNode("alt1", "fragment", {
        order: "b",
        props: { kind: "alt", branches: { b1: { label: "ok" } } },
      }),
    ]);
    expect(
      run(set, sFrag, [
        {
          op: "domain.run",
          command: "blanco.sequence.reorder",
          input: { eventId: "ret1", position: { at: "first" }, fragmentId: "alt1" },
        },
      ]).ok,
    ).toBe(false);
  });

  it("U-06 acceptance: reordering participants changes no message's source or target", () => {
    const s0 = scene([
      makeNode("app", "participant", {
        order: "a",
        pose: { x: 0, y: 0, w: 140, h: 48, r: 0 },
        texts: { name: "App" },
      }),
      makeNode("api", "participant", {
        order: "b",
        pose: { x: 200, y: 0, w: 140, h: 48, r: 0 },
        texts: { name: "API" },
      }),
      makeNode("db", "participant", {
        order: "c",
        pose: { x: 400, y: 0, w: 140, h: 48, r: 0 },
        texts: { name: "DB" },
      }),
      makeNode("msg", "event", {
        order: "h",
        props: {
          kind: "sync",
          fromParticipantId: "app",
          toParticipantId: "api",
          callEventId: null,
        },
        texts: { label: "POST /favorites" },
      }),
    ]);
    const set = rs();
    const keyRes = keyBetween(null, "a");
    if (!keyRes.ok) throw new Error(keyRes.reason);
    const leftOrder = keyRes.value;
    const s1 = value(
      run(set, s0, [
        {
          op: "node.place",
          id: "db",
          parentId: null,
          order: leftOrder,
          pose: { x: -100, y: 0, w: 140, h: 48, r: 0 },
        },
      ]),
    ).applied.scene;

    const msg = s1.nodes.find((n) => n.id === "msg");
    expect(msg?.props["fromParticipantId"]).toBe("app");
    expect(msg?.props["toParticipantId"]).toBe("api");
    expect(msg?.texts["label"]).toBe("POST /favorites");
    expect(s1.nodes.find((n) => n.id === "db")?.pose.x).toBe(-100);
  });

  it("U-06 product p19: moving an event out of a fragment branch warns while committing", () => {
    const s0 = scene([
      makeNode("app", "participant"),
      makeNode("api", "participant"),
      makeNode("frag", "fragment", {
        order: "h",
        props: { kind: "alt", branches: { newFav: { label: "new" } } },
      }),
      makeNode("e1", "event", {
        parentId: "frag",
        order: "h",
        props: {
          kind: "async",
          fromParticipantId: "app",
          toParticipantId: "api",
          callEventId: null,
          branchId: "newFav",
        },
      }),
    ]);
    const res = value(
      run(rs(), s0, [
        {
          op: "domain.run",
          command: "blanco.sequence.reorder",
          input: { eventId: "e1", position: { at: "last" }, fragmentId: null },
        },
      ]),
    );
    expect(res.warnings.some((w) => w.severity === "warning")).toBe(true);
    expect(res.applied.scene.nodes.find((n) => n.id === "e1")?.parentId).toBeNull();
  });

  it("hard rule 10: raw node.place and field.set cannot order a return before its call or break participant refs", () => {
    const s = scene([
      makeNode("app", "participant"),
      makeNode("api", "participant"),
      makeNode("call1", "event", {
        order: "h",
        props: {
          kind: "sync",
          fromParticipantId: "app",
          toParticipantId: "api",
          callEventId: null,
        },
      }),
      makeNode("ret1", "event", {
        order: "m",
        props: {
          kind: "return",
          fromParticipantId: "api",
          toParticipantId: "app",
          callEventId: "call1",
        },
      }),
    ]);
    const set = rs();

    expect(run(set, s, [{ op: "node.place", id: "ret1", parentId: null, order: "a" }]).ok).toBe(
      false,
    );
    expect(
      run(set, s, [
        { op: "field.set", target: "node", id: "ret1", path: ["callEventId"], value: "missing" },
      ]).ok,
    ).toBe(false);
    expect(
      run(set, s, [
        {
          op: "field.set",
          target: "node",
          id: "call1",
          path: ["fromParticipantId"],
          value: "missing",
        },
      ]).ok,
    ).toBe(false);
  });

  it("hard rule 11: unknown props survive blanco.sequence.reorder", () => {
    const s = scene([
      makeNode("app", "participant"),
      makeNode("api", "participant"),
      makeNode("e1", "event", {
        order: "a",
        props: { fromParticipantId: "app", toParticipantId: "api", trace: 42 },
      }),
      makeNode("e2", "event", {
        order: "b",
        props: { fromParticipantId: "app", toParticipantId: "api" },
      }),
    ]);
    const res = value(
      run(rs(), s, [
        {
          op: "domain.run",
          command: "blanco.sequence.reorder",
          input: { eventId: "e1", position: { at: "last" }, fragmentId: null },
        },
      ]),
    );
    expect(res.applied.scene.nodes.find((n) => n.id === "e1")?.props["trace"]).toBe(42);
  });

  it("U-06: OrderAnchor variants (first, last, before, after, key) and permissions/input validation", () => {
    const s0 = scene([
      makeNode("app", "participant"),
      makeNode("api", "participant"),
      makeNode("e1", "event", {
        order: "d",
        props: { fromParticipantId: "app", toParticipantId: "api" },
      }),
      makeNode("e2", "event", {
        order: "h",
        props: { fromParticipantId: "app", toParticipantId: "api" },
      }),
      makeNode("e3", "event", {
        order: "m",
        props: { fromParticipantId: "app", toParticipantId: "api" },
      }),
    ]);
    const set = rs();

    const s1 = value(
      run(set, s0, [
        {
          op: "domain.run",
          command: "blanco.sequence.reorder",
          input: { eventId: "e3", position: { at: "before", id: "e2" }, fragmentId: null },
        },
      ]),
    ).applied.scene;
    const order1 = s1.nodes
      .filter((n) => n.type === "blanco.sequence.event")
      .sort((a, b) => (a.order < b.order ? -1 : 1))
      .map((n) => n.id);
    expect(order1).toEqual(["e1", "e3", "e2"]);

    // No-op when already at that position
    const noop = value(
      run(set, s1, [
        {
          op: "domain.run",
          command: "blanco.sequence.reorder",
          input: { eventId: "e1", position: { at: "first" }, fragmentId: null },
        },
      ]),
    );
    expect(noop.applied.affected).toHaveLength(0);

    // Viewer and invalid input rejected
    expect(
      run(
        set,
        s0,
        [
          {
            op: "domain.run",
            command: "blanco.sequence.reorder",
            input: { eventId: "e1", position: { at: "last" }, fragmentId: null },
          },
        ],
        "viewer",
      ).ok,
    ).toBe(false);
    expect(
      run(set, s0, [
        {
          op: "domain.run",
          command: "blanco.sequence.reorder",
          input: { eventId: "e1", position: { at: "before", id: "missing" }, fragmentId: null },
        },
      ]).ok,
    ).toBe(false);

    expect(SEQUENCE_MANIFEST.shapeTypes).toHaveLength(4);
    for (const shape of sequenceShapes) {
      const kind = shape.type.split(".").at(-1) as
        "participant" | "activation" | "fragment" | "event";
      const n = makeNode("x", kind);
      expect(shape.validate(n)).toEqual([]);
      expect(shape.accessibleName(n).length).toBeGreaterThan(0);
    }
  });
});

const p = makeNode("p", "participant");
const event = (id: string, patch: Partial<SceneNode> = {}) =>
  makeNode(id, "event", {
    ...patch,
    props: { fromParticipantId: "p", toParticipantId: "p", ...patch.props },
  });
const fragment = (id: string, order: string) =>
  makeNode(id, "fragment", { order, props: { branches: { branch: { label: "new" } } } });
const reorder = (
  eventId: string,
  fragmentId: string | null,
  position: JsonValue = { at: "first" },
) => ({
  op: "domain.run" as const,
  command: "blanco.sequence.reorder",
  input: { eventId, fragmentId, position },
});
it("U-06 regression: first includes earlier fragment events in the timeline", () => {
  const s = scene([
    p,
    fragment("f", "a"),
    event("inside", { parentId: "f" }),
    event("root", { order: "z" }),
  ]);
  const r = value(run(rs(), s, [reorder("root", null)]));
  expect(r.applied.scene.nodes.find((n) => n.id === "root")!.order < "a").toBe(true);
});
it("U-06 regression: raw dangling branchId rejects", () => {
  const s = scene([
    p,
    fragment("f", "a"),
    event("e", { parentId: "f", props: { branchId: "branch" } }),
  ]);
  expect(
    run(rs(), s, [{ op: "field.set", target: "node", id: "e", path: ["branchId"], value: "ghost" }])
      .ok,
  ).toBe(false);
});
it("U-06 regression: move out clears branch reference", () => {
  const s = scene([
    p,
    fragment("f", "a"),
    event("e", { parentId: "f", props: { branchId: "branch" } }),
  ]);
  const r = value(run(rs(), s, [reorder("e", null)]));
  expect(r.applied.scene.nodes.find((n) => n.id === "e")?.props["branchId"]).toBeNull();
});
it("U-06 regression: raw move out provides comparable branch-impact feedback", () => {
  const s = scene([
    p,
    fragment("f", "a"),
    event("e", { parentId: "f", props: { branchId: "branch" } }),
  ]);
  const r = run(rs(), s, [{ op: "node.place", id: "e", parentId: null, order: "m" }]);
  expect(r.ok).toBe(false);
  const moved = value(
    run(rs(), s, [
      { op: "node.place", id: "e", parentId: null, order: "m" },
      { op: "field.set", target: "node", id: "e", path: ["branchId"], value: null },
    ]),
  );
  expect(moved.warnings).toHaveLength(1);
  expect(moved.warnings[0]?.severity).toBe("warning");
  expect(moved.warnings[0]?.message).toContain("branch");
});
it("U-06 regression: raw nested fragment move cannot invert linked call and return", () => {
  const s = scene([
    p,
    fragment("f", "z"),
    event("call", { order: "h" }),
    event("ret", { parentId: "f", props: { kind: "return", callEventId: "call" } }),
  ]);
  expect(run(rs(), s, [{ op: "node.place", id: "f", parentId: null, order: "a" }]).ok).toBe(false);
});
it("U-06 regression: branch labels keyed by IDs reject arrays and port IDs survive pose changes", () => {
  const f = fragment("f", "h");
  const s = scene([p, f]);
  const set = rs();
  expect(
    run(set, s, [
      { op: "field.set", target: "node", id: "f", path: ["branches"], value: [{ label: "new" }] },
    ]).ok,
  ).toBe(false);
  const shape = set.shape(p.type)!;
  expect(
    shape.geometry.ports({ ...p, pose: { ...p.pose, x: -500, w: 240 } }).map((x) => x.id),
  ).toEqual(["lifeline"]);
});
it("U-06 regression: raw edges reject nonexistent participant port", () => {
  expect(
    run(rs(), scene([p]), [
      {
        op: "edge.put",
        type: "blanco.sequence.link",
        id: "e",
        v: 1,
        order: "h",
        a: { kind: "bound", target: "p", portId: "0", fallback: { x: 0, y: 0 } },
        b: { kind: "point", x: 1, y: 1 },
        props: {},
      },
    ]),
  ).toMatchObject({
    ok: false,
    problem: { code: "VALIDATION", message: "Invalid port or endpoint direction" },
  });
});
it("U-06 regression: raw activation references missing participant", () => {
  const s = scene([p, makeNode("activation", "activation", { props: { participantId: "p" } })]);
  expect(
    run(rs(), s, [
      {
        op: "field.set",
        target: "node",
        id: "activation",
        path: ["participantId"],
        value: "ghost",
      },
    ]).ok,
  ).toBe(false);
});
it("U-06 regression: schema rejects extra command keys", () => {
  expect(
    run(rs(), scene([p, event("e")]), [
      {
        op: "domain.run",
        command: "blanco.sequence.reorder",
        input: { eventId: "e", fragmentId: null, position: { at: "first" }, extra: 1 },
      },
    ]).ok,
  ).toBe(false);
});

it("U-06 regression: anchor variant rejects keys belonging to another variant", () => {
  expect(run(rs(), scene([p, event("e")]), [reorder("e", null, { at: "first", id: "e" })]).ok).toBe(
    false,
  );
});
it("U-06 regression: activation rejects reversed or missing event references", () => {
  const activation = makeNode("bar", "activation", {
    props: { participantId: "p", startEventId: "late", endEventId: "late" },
  });
  const s = scene([p, event("early", { order: "a" }), event("late", { order: "z" }), activation]);
  for (const end of ["early", "ghost"])
    expect(
      run(rs(), s, [
        { op: "field.set", target: "node", id: "bar", path: ["endEventId"], value: end },
      ]).ok,
    ).toBe(false);
});

it.each(["viewer", "commenter"] as const)(
  "arch p11: denies %s before dispatching plugin commands",
  (role) => {
    const rules = createSequenceRules();
    const context = { scene: scene([]), actorId: "u", role, now: 0, readPrivate: () => undefined };
    for (const command of ["blanco.sequence.unknown", "blanco.sequence.reorder"]) {
      expect(rules.authorizeAndExpand(context, command, null), command).toMatchObject({
        ok: false,
        problem: { code: "PERMISSION_DENIED", retryable: false },
      });
    }
  },
);
