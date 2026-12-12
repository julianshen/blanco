import { describe, expect, it, vi } from "vitest";
import { compareOrder } from "@blanco/model";
import type { JsonValue, SceneNode, Scene, Role } from "@blanco/model";
import { coreShapes, coreRules, createRuleSet, runTransaction } from "@blanco/rules";
import { applyTransform, worldTransformOf } from "@blanco/geometry";
import { attachConnectorEndpoints, endpointPosition } from "./connector-routing";
import { createEditor } from "./create-editor";
import { createObjectCommands } from "./object-commands";
import { createFakeSession, makeScene } from "./test-fake-session";

function node(id: string, patch: Partial<SceneNode> = {}): SceneNode {
  return {
    id,
    type: "core.rect",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 100, h: 60, r: 0 },
    props: { fill: null, stroke: "border.strong" },
    texts: {},
    assetIds: [],
    ...patch,
  };
}
function setup(scene: Scene = makeScene([]), role: Role = "editor") {
  const fake = createFakeSession({ scene, role });
  const rules = createRuleSet({ shapes: coreShapes, rules: [coreRules] });
  if (!rules.ok) throw Error(rules.problem.message);
  const submit = fake.session.submit.bind(fake.session);
  const session = {
    ...fake.session,
    submit(ops: Parameters<typeof submit>[0], options: Parameters<typeof submit>[1]) {
      const result = runTransaction(rules.value, {
        context: {
          scene: fake.session.snapshot().scene,
          actorId: "test",
          role,
          now: 0,
          readPrivate: () => undefined,
        },
        ops,
        env: { requestId: "test" },
      });
      if (!result.ok) return result;
      const receipt = submit(ops, options);
      fake.emitScene(result.value.applied.scene);
      return receipt;
    },
  };
  let serial = 0;
  const newId = () => `new-${String(++serial)}`;
  const editor = createEditor(session, { plugins: [], newId });
  const execute = (id: string, input: JsonValue) => {
    const result = editor.execute(`core.${id}`, input, "host");
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
    if (!result.ok) throw Error(result.problem.message);
    return result.value;
  };
  return { ...fake, session, editor, execute, newId, scene: () => session.snapshot().scene };
}
function corners(scene: Scene, id: string) {
  const chain: SceneNode[] = [];
  let n = scene.nodes.find((n) => n.id === id);
  if (!n) throw Error(id);
  const size = n.pose;
  while (n) {
    chain.unshift(n);
    n = scene.nodes.find((p) => p.id === n?.parentId);
  }
  const t = worldTransformOf(chain.map((n) => n.pose));
  return [
    { x: 0, y: 0 },
    { x: size.w, y: 0 },
    { x: size.w, y: size.h },
    { x: 0, y: size.h },
  ].map((p) => applyTransform(t, p));
}

describe("core object commands", () => {
  it("C-04: create uses defaults, host ids, current group and one transaction", () => {
    const s = setup();
    const out = s.execute("node.create", {
      type: "core.sticky",
      pose: { x: 10, y: 20 },
      props: { color: "green" },
    });
    expect(s.scene().nodes[0]).toMatchObject({
      id: "new-1",
      pose: { x: 10, y: 20, w: 160, h: 160 },
      props: { color: "green" },
    });
    expect(s.editor.view().selection).toEqual(out.affected);
    expect(s.submitted).toHaveLength(1);
    expect(s.submitted[0]?.options?.description).toBeTruthy();
    expect(s.editor.shape("core.sticky")?.type).toBe("core.sticky");
  });
  it("arch p5: group and dissolve preserve all world corners inside a rotated parent", () => {
    const parent = node("parent", {
      type: "core.section",
      props: {},
      pose: { x: 100, y: 50, w: 700, h: 400, r: 0.7 },
    });
    const a = node("a", {
      parentId: "parent",
      order: "a",
      pose: { x: 30, y: 70, w: 100, h: 60, r: 0.3 },
    });
    const b = node("b", {
      parentId: "parent",
      order: "b",
      pose: { x: 200, y: 100, w: 100, h: 60, r: -0.2 },
    });
    const s = setup(makeScene([parent, a, b]));
    const before = [corners(s.scene(), "a"), corners(s.scene(), "b")];
    s.execute("group.create", { ids: ["b", "a"] });
    const group = s.scene().nodes.find((n) => n.type === "core.group");
    expect(group).toBeDefined();
    for (const [i, id] of ["a", "b"].entries())
      for (const [j, p] of corners(s.scene(), id).entries()) {
        expect(p.x).toBeCloseTo(before[i]?.[j]?.x ?? NaN, 9);
        expect(p.y).toBeCloseTo(before[i]?.[j]?.y ?? NaN, 9);
      }
    s.execute("group.dissolve", { id: group?.id ?? "" });
    for (const [i, id] of ["a", "b"].entries())
      for (const [j, p] of corners(s.scene(), id).entries()) {
        expect(p.x).toBeCloseTo(before[i]?.[j]?.x ?? NaN, 9);
        expect(p.y).toBeCloseTo(before[i]?.[j]?.y ?? NaN, 9);
      }
    expect(
      s
        .scene()
        .nodes.filter((n) => n.parentId === "parent")
        .sort(compareOrder)
        .map((n) => n.id),
    ).toEqual(["a", "b"]);
    expect(s.submitted).toHaveLength(2);
  });
  it("E-02: move skips and names locked nodes and converts world delta", () => {
    const s = setup(
      makeScene([
        node("p", {
          type: "core.section",
          props: {},
          pose: { x: 0, y: 0, w: 500, h: 500, r: Math.PI / 2 },
        }),
        node("a", { parentId: "p" }),
        node("locked", { locked: true }),
      ]),
    );
    const before = corners(s.scene(), "a")[0];
    const out = s.execute("node.move", { ids: ["locked", "a"], delta: { x: 20, y: 10 } });
    expect(out.skipped?.map((entry) => entry.id)).toEqual(["locked"]);
    expect(out.skipped?.[0]?.reason).toMatch(/locked/i);
    expect(corners(s.scene(), "a")[0]?.x).toBeCloseTo((before?.x ?? 0) + 20, 9);
    expect(corners(s.scene(), "a")[0]?.y).toBeCloseTo((before?.y ?? 0) + 10, 9);
    const availability = s.editor.availability("core.node.move", {
      ids: ["locked"],
      delta: { x: 1, y: 1 },
    });
    expect(availability.available).toBe(false);
    if (!availability.available) expect(availability.reason).toContain("locked");
  });
  it("E-02: move skips a grandchild of a locked section and names it", () => {
    const section = node("locked-section", { type: "core.section", locked: true });
    const group = node("inner", { type: "core.group", parentId: section.id, props: {} });
    const blocked = node("protected-child", { parentId: group.id });
    const s = setup(makeScene([section, group, blocked, node("free")]));
    const delta = { x: 14, y: 3 };
    expect(s.editor.availability("core.node.move", { ids: [blocked.id], delta })).toEqual({
      available: false,
      reason: "All objects are locked: protected-child",
    });
    const out = s.execute("node.move", { ids: [blocked.id, "free"], delta });
    expect(out.skipped).toEqual([
      { id: blocked.id, reason: "Object is locked or has a locked ancestor" },
    ]);
    expect(s.submitted).toHaveLength(1);
    expect(s.submitted[0]?.ops).toEqual([
      {
        op: "node.place",
        id: "free",
        parentId: null,
        order: "h",
        pose: { ...blocked.pose, ...delta },
      },
    ]);
    expect(s.scene().nodes.find((n) => n.id === blocked.id)).toEqual(blocked);
  });

  it("E-02, hard rule 12: setPose sends one local-space placement preserving parent and order", () => {
    const parent = node("section", {
      type: "core.section",
      pose: { x: 150, y: 250, w: 500, h: 450, r: Math.PI / 2 },
    });
    const child = node("card", { parentId: parent.id, order: "z" });
    const s = setup(makeScene([parent, child]));
    const target = { x: 12.25, y: -4, w: 177, h: 95, r: 0.45 };
    const out = s.execute("node.setPose", { id: child.id, pose: target });
    expect(out.receipt).toBeDefined();
    expect(s.submitted).toHaveLength(1);
    expect(s.submitted[0]?.ops).toEqual([
      { op: "node.place", id: child.id, parentId: parent.id, order: "z", pose: target },
    ]);
    expect(s.scene().nodes.find((n) => n.id === child.id)?.pose).toEqual(target);
  });

  it("TASK-131: setPose keeps a section's existing rotation and rejects a new angle", () => {
    const section = node("section", {
      type: "core.section",
      pose: { x: 100, y: 100, w: 480, h: 320, r: 0.4 },
      props: {},
    });
    const s = setup(makeScene([section]));
    s.execute("node.setPose", {
      id: section.id,
      pose: { ...section.pose, x: 140 },
    });
    expect(s.scene().nodes[0]?.pose).toEqual({ ...section.pose, x: 140 });
    expect(
      s.editor.execute(
        "core.node.setPose",
        { id: section.id, pose: { ...section.pose, r: 0.8 } },
        "host",
      ),
    ).toMatchObject({ ok: false, problem: { code: "VALIDATION" } });
  });

  it("E-02: setPose validates all coordinates and rejects inherited locks, own locks and viewers", () => {
    const parent = node("parent", { type: "core.section", locked: true });
    const child = node("child", { parentId: parent.id });
    const own = node("self", { locked: true });
    const free = node("free");
    const s = setup(makeScene([parent, child, own, free]));
    for (const id of [child.id, own.id]) {
      const input = { id, pose: { ...free.pose } };
      expect(s.editor.availability("core.node.setPose", input)).toEqual({
        available: false,
        reason: "Locked objects: Rectangle",
      });
      expect(s.editor.execute("core.node.setPose", input, "host")).toMatchObject({
        ok: false,
        problem: { code: "RULE_VIOLATION" },
      });
    }
    for (const target of [
      { ...free.pose, w: 0 },
      { ...free.pose, h: -1 },
      { ...free.pose, x: Infinity },
      { ...free.pose, r: NaN },
      { x: 1 },
    ]) {
      expect(
        s.editor.execute("core.node.setPose", { id: free.id, pose: target }, "host"),
      ).toMatchObject({
        ok: false,
        problem: { code: "VALIDATION" },
      });
    }
    expect(s.submitted).toHaveLength(0);
    const viewer = createEditor(s.session, { plugins: [], newId: s.newId, role: "viewer" });
    const input = { id: free.id, pose: { ...free.pose, x: 4 } };
    expect(viewer.availability("core.node.setPose", input)).toEqual({
      available: false,
      reason: "Session is read-only",
    });
    expect(viewer.execute("core.node.setPose", input, "host")).toMatchObject({
      ok: false,
      problem: { code: "RULE_VIOLATION" },
    });
    expect(s.submitted).toHaveLength(0);
    viewer.dispose();
  });

  it("E-06 R-30: duplicate remaps internal edges and frees only explicitly copied outside ends", () => {
    const bound = (id: string) => ({
      kind: "bound" as const,
      target: id,
      portId: "e",
      fallback: { x: 100, y: 30 },
    });
    const s = setup({
      ...makeScene([node("a"), node("b"), node("c")]),
      edges: [
        {
          id: "ab",
          type: "core.connector",
          v: 1,
          order: "h",
          a: bound("a"),
          b: bound("b"),
          props: { route: "straight" },
          texts: {},
        },
        {
          id: "ac",
          type: "core.connector",
          v: 1,
          order: "i",
          a: bound("a"),
          b: bound("c"),
          props: {},
          texts: {},
        },
      ],
    });
    s.execute("node.duplicate", { ids: ["b", "a"] });
    const edges = s.scene().edges.filter((e) => e.id !== "ab" && e.id !== "ac");
    expect(edges).toHaveLength(1);
    expect(edges[0]?.a).toMatchObject({ kind: "bound", target: "new-1" });
    expect(edges[0]?.b).toMatchObject({ kind: "bound", target: "new-2" });
    s.execute("node.duplicate", { ids: ["a", "ac"] });
    const last = s.scene().edges.at(-1);
    const copy = s.scene().nodes.at(-1);
    if (!copy) throw new Error("Expected a copied rectangle");
    expect(last?.a).toMatchObject({ kind: "bound", target: copy.id });
    expect(last?.b).toEqual({ kind: "point", x: copy.pose.x + 100, y: copy.pose.y + 30 });
  });
  it("hard rule 5: input id permutation preserves resulting scene", () => {
    const scene = makeScene([
      node("a", { order: "a" }),
      node("b", { order: "b", pose: { x: 200, y: 0, w: 100, h: 60, r: 0 } }),
    ]);
    const a = setup(scene),
      b = setup(scene);
    a.execute("group.create", { ids: ["a", "b"] });
    b.execute("group.create", { ids: ["b", "a"] });
    expect(a.scene()).toEqual(b.scene());
  });
  it("R-11: order directions sort among siblings", () => {
    const s = setup(
      makeScene([node("a", { order: "a" }), node("b", { order: "b" }), node("c", { order: "c" })]),
    );
    for (const [direction, expected] of [
      ["front", ["b", "c", "a"]],
      ["back", ["a", "b", "c"]],
      ["forward", ["b", "a", "c"]],
      ["backward", ["a", "b", "c"]],
    ] as const) {
      s.execute("arrange.order", { ids: ["a"], direction });
      expect([...s.scene().nodes].sort(compareOrder).map((n) => n.id)).toEqual(expected);
    }
  });
  it("arch p24: 250 stickies estimate and execute three dependent transactions in one undo group", () => {
    const s = setup();
    const input = { lines: Array.from({ length: 250 }, (_, i) => `Line ${String(i)}`).join("\n") };
    expect(s.editor.estimate("core.paste.stickies", input)).toEqual({
      transactions: 3,
      operations: 250,
    });
    expect(s.submitted).toHaveLength(0);
    const out = s.execute("paste.stickies", input);
    expect(out.batch).toHaveLength(3);
    expect(out.receipt).toBe(out.batch?.[2]);
    expect(s.submitted.map((t) => t.ops.length)).toEqual([100, 100, 50]);
    expect(new Set(s.submitted.map((t) => t.options?.undoGroup)).size).toBe(1);
    expect(s.submitted[0]?.options?.undoGroup).toBeTruthy();
    expect(s.submitted[1]?.options?.dependsOn).toEqual([out.batch?.[0]?.txnId]);
    expect(s.submitted[2]?.options?.dependsOn).toEqual([out.batch?.[1]?.txnId]);
    expect(s.scene().nodes).toHaveLength(250);
    expect(s.scene().nodes[0]?.id).toBe("new-1");
  });
  it("arch p9: every write command is unavailable to viewers", () => {
    const s = setup(undefined, "viewer");
    for (const def of createObjectCommands()) {
      const availability = s.editor.availability(def.id, {});
      expect(availability.available).toBe(false);
      if (!availability.available) expect(availability.reason).toBe("Session is read-only");
    }
  });
  it("arch p4: select uses renderer targets, with shift toggle and blank clear", () => {
    const s = setup(makeScene([node("a"), node("b")]));
    const pointer = {
      world: { x: 10000, y: 10000 },
      pointerType: "mouse" as const,
      buttons: 1,
      modifiers: { shift: false, alt: false, meta: false },
      targets: ["b", "a"],
    };
    s.editor.pointer("down", pointer);
    expect(s.editor.view().selection).toEqual(["b"]);
    s.editor.pointer("down", {
      ...pointer,
      targets: ["a"],
      modifiers: { ...pointer.modifiers, shift: true },
    });
    expect(s.editor.view().selection).toEqual(["b", "a"]);
    s.editor.pointer("down", { ...pointer, targets: [] });
    expect(s.editor.view().selection).toEqual([]);
    expect(s.submitted).toHaveLength(0);
  });
});

it("arch p5: reparent preserves world corners and emits neighbour intent", () => {
  const s = setup(
    makeScene([
      node("p", {
        type: "core.section",
        props: {},
        pose: { x: 50, y: 60, w: 500, h: 400, r: 0.8 },
      }),
      node("a", { pose: { x: 10, y: 20, w: 100, h: 60, r: 0.3 } }),
    ]),
  );
  const before = corners(s.scene(), "a");
  s.execute("node.reparent", { id: "a", parent: "p", neighbours: { after: null, before: null } });
  const after = corners(s.scene(), "a");
  for (const [i, p] of after.entries()) {
    expect(p.x).toBeCloseTo(before[i]?.x ?? NaN, 9);
    expect(p.y).toBeCloseTo(before[i]?.y ?? NaN, 9);
  }
  expect(s.submitted[0]?.ops[0]).toMatchObject({
    op: "node.place",
    between: { after: null, before: null },
    parentId: "p",
  });
  expect(s.editor.availability("core.node.reparent", { id: "p", parent: "a" }).available).toBe(
    false,
  );
});
it("E-04: delete walks descendants and leaves endpoint disposition to the pipeline", () => {
  const s = setup({
    ...makeScene([
      node("p", { type: "core.group", props: {} }),
      node("a", { parentId: "p" }),
      node("b"),
    ]),
    edges: [
      {
        id: "edge",
        type: "core.connector",
        v: 1,
        order: "h",
        a: { kind: "bound", target: "a", portId: "e", fallback: { x: 12, y: 13 } },
        b: { kind: "point", x: 0, y: 0 },
        props: {},
        texts: {},
      },
    ],
  });
  s.execute("select.set", { ids: ["a", "p", "b"] });
  s.execute("node.delete", { ids: ["p"] });
  expect(s.submitted[0]?.ops).toEqual([
    { op: "node.remove", id: "a" },
    { op: "node.remove", id: "p" },
  ]);
  expect(s.scene().nodes.map((n) => n.id)).toEqual(["b"]);
  expect(s.scene().edges).toEqual([]);
  expect(s.editor.view().selection).toEqual(["b"]);
});
it("E-02: align all six modes and distribute equal gaps in world bounds", () => {
  const scene = makeScene([
    node("a", { pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } }),
    node("b", { pose: { x: 30, y: 30, w: 20, h: 20, r: 0 } }),
    node("c", { pose: { x: 100, y: 100, w: 30, h: 30, r: 0 } }),
  ]);
  for (const mode of ["left", "center", "right", "top", "middle", "bottom"]) {
    const s = setup(scene);
    s.execute("arrange.align", { ids: ["c", "a", "b"], mode });
    const positions = s
      .scene()
      .nodes.map((n) =>
        mode === "left"
          ? n.pose.x
          : mode === "center"
            ? n.pose.x + n.pose.w / 2
            : mode === "right"
              ? n.pose.x + n.pose.w
              : mode === "top"
                ? n.pose.y
                : mode === "middle"
                  ? n.pose.y + n.pose.h / 2
                  : n.pose.y + n.pose.h,
      );
    expect(new Set(positions).size).toBe(1);
    expect(s.submitted).toHaveLength(1);
  }
  for (const mode of ["horizontal", "vertical"]) {
    const s = setup(scene);
    s.execute("arrange.distribute", { ids: ["c", "a", "b"], mode });
    const a = s.scene().nodes[0]?.pose,
      b = s.scene().nodes[1]?.pose,
      c = s.scene().nodes[2]?.pose;
    if (!a || !b || !c) throw Error("missing poses");
    expect(mode === "horizontal" ? b.x - a.x - a.w : b.y - a.y - a.h).toBeCloseTo(
      mode === "horizontal" ? c.x - b.x - b.w : c.y - b.y - b.h,
      9,
    );
    expect(s.submitted).toHaveLength(1);
  }
});
it("E-02: lock and unlock, and field paths are relative to props", () => {
  const s = setup(makeScene([node("a")]));
  s.execute("lock.set", { ids: ["a"], locked: true });
  expect(
    s.editor.availability("core.arrange.order", { ids: ["a"], direction: "front" }).available,
  ).toBe(false);
  s.execute("lock.set", { ids: ["a"], locked: false });
  s.execute("field.set", { target: "node", id: "a", path: ["fill"], value: "surface.brand" });
  expect(s.scene().nodes[0]?.props["fill"]).toBe("surface.brand");
  s.execute("edge.connect", {
    endpoints: {
      a: { kind: "bound", target: "a", portId: "e", fallback: { x: 100, y: 30 } },
      b: { kind: "point", x: 300, y: 30 },
    },
    texts: { label: "hello" },
  });
  const edge = s.scene().edges[0];
  if (!edge) throw Error("missing edge");
  expect(edge.props["route"]).toBe("straight");
  expect(edge.texts["label"]).toBe("hello");
  s.execute("field.set", { target: "edge", id: edge.id, path: ["endArrow"], value: "arrow" });
  s.execute("field.unset", { target: "edge", id: edge.id, path: ["endArrow"] });
  expect(s.scene().edges[0]?.props).not.toHaveProperty("endArrow");
  s.execute("edge.delete", { ids: [edge.id] });
  expect(s.scene().edges).toEqual([]);
  expect(s.submitted).toHaveLength(7);
});
it("arch p24: template puts parents before children and edges after targets across batches", () => {
  const group = node("g", {
    type: "core.group",
    props: {},
    pose: { x: 100, y: 200, w: 600, h: 400, r: 0.3 },
  });
  const children = Array.from({ length: 120 }, (_, i) =>
    node(`n-${String(i)}`, { parentId: "g", pose: { x: i * 2, y: 10, w: 100, h: 60, r: 0 } }),
  );
  const fragment = {
    nodes: [...children, group],
    edges: [
      {
        id: "e",
        type: "core.connector",
        v: 1,
        order: "h",
        a: { kind: "bound", target: "n-0", portId: "e", fallback: { x: 100, y: 200 } },
        b: { kind: "point", x: 500, y: 200 },
        props: {},
        texts: {},
      },
    ],
  };
  const s = setup();
  const out = s.execute(
    "template.insert",
    JSON.parse(JSON.stringify({ fragment, position: { x: 10, y: 20 } })) as JsonValue,
  );
  expect(out.batch).toHaveLength(2);
  expect(s.scene().nodes).toHaveLength(121);
  expect(s.submitted[0]?.ops[0]).toMatchObject({ op: "node.add", node: { type: "core.group" } });
  expect(s.submitted[1]?.ops.at(-1)?.op).toBe("edge.put");
  const all = s.scene().nodes.flatMap((n) => corners(s.scene(), n.id));
  expect(Math.min(...all.map((p) => p.x))).toBeCloseTo(10, 9);
  expect(Math.min(...all.map((p) => p.y))).toBeCloseTo(20, 9);
});
it("E-06: moving a selected ancestor and child translates the child once", () => {
  const s = setup(
    makeScene([node("p", { type: "core.section", props: {} }), node("a", { parentId: "p" })]),
  );
  const before = corners(s.scene(), "a")[0];
  s.execute("node.move", { ids: ["a", "p"], delta: { x: 25, y: 10 } });
  expect(s.submitted[0]?.ops).toHaveLength(1);
  expect(corners(s.scene(), "a")[0]?.x).toBeCloseTo((before?.x ?? 0) + 25, 9);
});
it("TASK-11: invalid input and invalid ports submit nothing", () => {
  const s = setup(makeScene([node("a")]));
  const cases: [string, JsonValue][] = [
    ["node.create", { type: "core.rect", pose: { w: -1 } }],
    ["node.move", { ids: ["a"], delta: { x: Infinity, y: 0 } }],
    ["arrange.align", { ids: ["a"], mode: "bad" }],
    ["arrange.distribute", { ids: ["a"], mode: "bad" }],
    ["arrange.order", { ids: ["a"], direction: "bad" }],
    ["lock.set", { ids: ["a"], locked: 1 }],
    ["field.set", { target: "node", id: "a", path: [], value: 1 }],
    ["edge.connect", { a: { kind: "bad" }, b: { kind: "point", x: 0, y: 0 } }],
    ["paste.stickies", { lines: 12 }],
    ["template.insert", { nodes: [{}], edges: [], position: { x: 0, y: 0 } }],
  ];
  for (const [id, input] of cases)
    expect(s.editor.execute(`core.${id}`, input, "host")).toMatchObject({
      ok: false,
      problem: { code: "VALIDATION" },
    });
  expect(
    s.editor.execute(
      "core.edge.connect",
      {
        a: { kind: "bound", target: "a", portId: "missing", fallback: { x: 0, y: 0 } },
        b: { kind: "point", x: 1, y: 1 },
      },
      "host",
    ).ok,
  ).toBe(false);
  expect(s.submitted).toHaveLength(0);
});
it("arch p24: deletion batches account for implicit connector dispositions", () => {
  const nodes = Array.from({ length: 60 }, (_, i) => node(`n-${String(i)}`));
  const s = setup({
    ...makeScene(nodes),
    edges: nodes.map((n) => ({
      id: `e-${n.id}`,
      type: "core.connector",
      v: 1,
      order: "h",
      a: { kind: "bound" as const, target: n.id, portId: "e", fallback: { x: 1, y: 2 } },
      b: { kind: "point" as const, x: 3, y: 4 },
      props: {},
      texts: {},
    })),
  });
  const out = s.execute("node.delete", { ids: nodes.map((n) => n.id) });
  expect(out.batch).toHaveLength(2);
  expect(s.scene().nodes).toHaveLength(0);
  expect(s.scene().edges.every((e) => e.a.kind === "point")).toBe(true);
});
it("arch p24: dissolving a large group does not publish an empty group between batches", () => {
  const children = Array.from({ length: 100 }, (_, i) => node(`n-${String(i)}`, { parentId: "g" }));
  const s = setup(makeScene([node("g", { type: "core.group", props: {} }), ...children]));
  const out = s.execute("group.dissolve", { id: "g" });
  expect(out.batch).toHaveLength(2);
  expect(s.submitted.map((t) => t.ops.length)).toEqual([99, 2]);
  expect(s.scene().nodes).toHaveLength(100);
  expect(s.scene().nodes.every((n) => n.parentId === null)).toBe(true);
});
it("arch p10: collected rules include the built-in shapes shown by the editor", async () => {
  const { collectRuleSet } = await import("./registry");
  const collected = collectRuleSet([]);
  expect(collected.ok).toBe(true);
  if (!collected.ok) return;
  expect(collected.value.shape("core.rect")?.type).toBe("core.rect");
  expect(collected.value.rulesFor("core.connector")?.pluginId).toBe("core");
});
it.each([2, 3])(
  "arch p24: failure of batch %i returns accepted receipts and incomplete",
  async (failAt) => {
    const s = setup();
    let calls = 0;
    const editor = createEditor(
      {
        ...s.session,
        submit(ops, options) {
          calls++;
          if (calls === failAt)
            return {
              ok: false,
              problem: {
                code: "UNAVAILABLE",
                message: "storage stopped",
                requestId: "test",
                retryable: true,
              },
            };
          return s.session.submit(ops, options);
        },
      },
      { plugins: [], newId: s.newId },
    );
    const result = editor.execute(
      "core.paste.stickies",
      { lines: Array.from({ length: 250 }, () => "sticky").join("\n") },
      "host",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.problem.message);
    expect(result.value.incomplete).toEqual({
      code: "UNAVAILABLE",
      message: "storage stopped",
      requestId: "test",
      retryable: true,
    });
    expect(result.value.batch).toHaveLength(failAt - 1);
    expect(result.value.receipt).toBe(result.value.batch?.at(-1));
    expect(result.value.batch?.map((receipt) => receipt.txnId)).toEqual(
      Array.from({ length: failAt - 1 }, (_, i) => `txn-${String(i + 1)}`),
    );
    expect(result.value.affected).toHaveLength((failAt - 1) * 100);
    expect(result.value.affected).toEqual(s.scene().nodes.map((n) => n.id));
    for (const receipt of result.value.batch ?? []) expect((await receipt.settled).ok).toBe(true);
    expect(new Set(s.submitted.map((t) => t.options?.undoGroup)).size).toBe(1);
    expect(s.submitted[0]?.options?.undoGroup).toBeTruthy();
    expect(calls).toBe(failAt);
    expect(s.scene().nodes).toHaveLength((failAt - 1) * 100);
  },
);

it("arch p24: a failure before any accepted batch remains an error", () => {
  const s = setup();
  let calls = 0;
  const problem = {
    code: "UNAVAILABLE" as const,
    message: "storage stopped",
    requestId: "test",
    retryable: true,
  };
  const editor = createEditor(
    {
      ...s.session,
      submit() {
        calls++;
        return { ok: false, problem };
      },
    },
    { plugins: [], newId: s.newId },
  );
  expect(
    editor.execute(
      "core.paste.stickies",
      { lines: Array.from({ length: 250 }, () => "sticky").join("\n") },
      "host",
    ),
  ).toEqual({ ok: false, problem });
  expect(calls).toBe(1);
  expect(s.scene().nodes).toHaveLength(0);
});
it("arch p24: Editor.estimate delegates to registered plugin commands with current context", () => {
  const s = setup(makeScene([node("a")]));
  let estimates = 0;
  const editor = createEditor(s.session, {
    newId: s.newId,
    plugins: [
      {
        manifest: {
          id: "example",
          version: "1.0.0",
          sdkMajor: 1,
          shapeTypes: [],
          commands: ["example.count"],
          requires: [],
          optional: [],
        },
        activate(registry) {
          return registry.registerCommand({
            id: "example.count",
            describe: () => "Count",
            availability: () => ({ available: true }),
            run: () => ({ ok: true, value: { affected: [] } }),
            estimate(context, input) {
              estimates++;
              expect(context.session).toBe(s.session);
              expect(context.view.selection).toEqual(["a"]);
              expect(context.viewport).toEqual({ width: 800, height: 600 });
              expect(input).toEqual({ count: 12 });
              return { transactions: 2, operations: 12 };
            },
          });
        },
      },
    ],
  });
  editor.setViewport({ width: 800, height: 600 });
  editor.execute("core.select.set", { ids: ["a"] }, "host");
  expect(editor.estimate("example.count", { count: 12 })).toEqual({
    transactions: 2,
    operations: 12,
  });
  expect(estimates).toBe(1);
  expect(s.submitted).toHaveLength(0);
  expect(editor.estimate("core.select.clear", {})).toBeNull();
  expect(editor.estimate("missing.command", {})).toBeNull();
});

it.each(["node.duplicate", "template.insert"])(
  "R-24, E-06: %s copies a locked tree and seals its inherited locks in one transaction",
  (command) => {
    const group = node("source", { type: "core.group", props: {}, locked: true });
    const child = node("child", { parentId: group.id });
    const fragment = makeScene([group, child]);
    const s = setup(command === "node.duplicate" ? fragment : makeScene([]));
    const out = s.execute(
      command,
      command === "node.duplicate"
        ? { ids: [group.id] }
        : (JSON.parse(JSON.stringify({ fragment, position: { x: 20, y: 30 } })) as JsonValue),
    );
    expect(s.submitted).toHaveLength(1);
    expect(out.affected).toHaveLength(2);
    const clonedGroup = s.scene().nodes.find((n) => n.id !== group.id && n.type === "core.group");
    const clonedChild = s.scene().nodes.find((n) => n.id !== child.id && n.type === "core.rect");
    expect(clonedGroup?.locked).toBe(true);
    expect(clonedChild?.parentId).toBe(clonedGroup?.id);
    expect(s.submitted[0]?.ops.map((op) => op.op)).toEqual(["node.add", "node.add", "node.lock"]);
  },
);

it("R-24, arch p24: an oversized locked copy is rejected before any partial unlocked copy is submitted", () => {
  const group = node("source", { type: "core.group", props: {}, locked: true });
  const children = Array.from({ length: 100 }, (_, i) =>
    node(`child-${String(i)}`, { parentId: group.id }),
  );
  const s = setup(makeScene([group, ...children]));
  expect(s.editor.execute("core.node.duplicate", { ids: [group.id] }, "host")).toMatchObject({
    ok: false,
    problem: {
      code: "RULE_VIOLATION",
      message: "An indivisible change exceeds the expanded operation limit",
    },
  });
  expect(s.submitted).toHaveLength(0);
});

it("R-24, arch p24: a locked copy can end at the batch limit before an independent object", () => {
  const group = node("source", { type: "core.group", props: {}, locked: true });
  const children = Array.from({ length: 98 }, (_, i) =>
    node(`child-${String(i)}`, { parentId: group.id }),
  );
  const separate = node("separate", { order: "z" });
  const s = setup(makeScene([group, ...children, separate]));
  const result = s.execute("node.duplicate", { ids: [group.id, separate.id] });
  expect(result.batch).toHaveLength(2);
  expect(s.submitted.map(({ ops }) => ops.length)).toEqual([100, 1]);
  expect(s.submitted[0]?.ops.at(-1)).toMatchObject({ op: "node.lock", locked: true });
  expect(s.submitted[1]?.ops[0]).toMatchObject({ op: "node.add", node: { parentId: null } });
});

it("TASK52-01: Duplicate preflights unknown, mixed and descendant placeholders", () => {
  const group = node("group", { type: "core.group", props: {} });
  const placeholder = node("placeholder", {
    type: "outside.widget",
    parentId: group.id,
    props: { opaque: { labels: ["keep"] } },
  });
  const known = node("known");
  const s = setup(makeScene([group, placeholder, known]));
  const original = s.scene();
  const submit = vi.spyOn(s.session, "submit");
  const reason = "outside.widget is not installed";
  for (const ids of [[placeholder.id], [known.id, placeholder.id], [group.id]]) {
    expect(s.editor.availability("core.node.duplicate", { ids })).toEqual({
      available: false,
      reason,
    });
    expect(s.editor.execute("core.node.duplicate", { ids }, "host")).toMatchObject({
      ok: false,
      problem: { message: reason },
    });
  }
  expect(submit).not.toHaveBeenCalled();
  expect(s.scene()).toEqual(original);
  expect(s.editor.availability("core.node.duplicate", { ids: [known.id] })).toEqual({
    available: true,
  });
  s.execute("node.duplicate", { ids: [known.id] });
  expect(submit).toHaveBeenCalledTimes(1);
});

it("TASK52-01: a pasted fragment cannot create unregistered node shapes", () => {
  const s = setup();
  const source = node("source", { type: "outside.widget" });
  const fragment = {
    nodes: [{ ...source, pose: { ...source.pose }, assetIds: [...source.assetIds] }],
    edges: [],
  };
  const input = { fragment, position: { x: 20, y: 30 } };
  const submit = vi.spyOn(s.session, "submit");
  const reason = "outside.widget is not installed";
  expect(s.editor.availability("core.template.insert", input)).toEqual({
    available: false,
    reason,
  });
  expect(s.editor.execute("core.template.insert", input, "host")).toMatchObject({
    ok: false,
    problem: { message: reason },
  });
  expect(submit).not.toHaveBeenCalled();
  expect(s.scene().nodes).toEqual([]);
});

it("P3: template insert at pointer centres on the pointer inside visible bounds in one transaction", () => {
  const original = node("orig", { pose: { x: 50, y: 50, w: 100, h: 80, r: 0 } });
  const s = setup(makeScene([original]));
  s.editor.setViewport({ width: 1200, height: 800 });
  const submit = vi.spyOn(s.session, "submit");
  const fragment = {
    nodes: [{ ...original, pose: { ...original.pose }, assetIds: [...original.assetIds] }],
    edges: [],
  };
  const result = s.editor.execute(
    "core.template.insert",
    {
      fragment,
      at: { x: 600, y: 400 },
      visible: { minX: 0, minY: 60, maxX: 1200, maxY: 740 },
    },
    "keyboard",
  );
  expect(result.ok).toBe(true);
  expect(submit).toHaveBeenCalledTimes(1);
  const pasted = s.scene().nodes.find((n) => n.id !== original.id)!;
  expect(pasted.pose.x + pasted.pose.w / 2).toBeCloseTo(600, 0);
  expect(pasted.pose.y + pasted.pose.h / 2).toBeCloseTo(400, 0);
});

it("P19: a new section avoids bound connector paths and keeps a gridStep gap", () => {
  const a = node("a", { pose: { x: 0, y: 200, w: 80, h: 60, r: 0 } });
  const b = node("b", { pose: { x: 500, y: 200, w: 80, h: 60, r: 0 } });
  const s = setup({
    ...makeScene([a, b]),
    edges: [
      {
        id: "e1",
        type: "core.connector",
        v: 1,
        order: "c",
        a: { kind: "bound", target: "a", portId: "e", fallback: { x: 0, y: 0 } },
        b: { kind: "bound", target: "b", portId: "w", fallback: { x: 0, y: 0 } },
        props: {},
        texts: {},
      },
    ],
  });
  const res = s.editor.execute(
    "core.node.create",
    { type: "core.section", pose: { x: 150, y: 130, w: 200, h: 160, r: 0 } },
    "toolbar",
  );
  expect(res.ok).toBe(true);
  const created = s.scene().nodes.find((n) => n.type === "core.section")!;
  // Connector runs horizontally at y=230 between x=80 and x=500; section must clear it by gridStep (16).
  const expanded = {
    minX: created.pose.x - 16,
    minY: created.pose.y - 16,
    maxX: created.pose.x + created.pose.w + 16,
    maxY: created.pose.y + created.pose.h + 16,
  };
  const crossesConnector =
    expanded.maxX >= 80 && expanded.minX <= 500 && expanded.maxY >= 230 && expanded.minY <= 230;
  expect(crossesConnector).toBe(false);
});

it("TASK-136 fix2 (2): pasting onto an empty destination board does not treat source bounds as occupied", () => {
  const source = node("orig", { pose: { x: 400, y: 300, w: 120, h: 80, r: 0 } });
  const destination = setup(makeScene([]));
  destination.editor.setViewport({ width: 1200, height: 800 });
  const fragment = {
    nodes: [{ ...source, pose: { ...source.pose }, assetIds: [...source.assetIds] }],
    edges: [],
  };
  const res = destination.editor.execute(
    "core.template.insert",
    {
      fragment,
      at: { x: 460, y: 340 },
      visible: { minX: 0, minY: 60, maxX: 1200, maxY: 740 },
    },
    "keyboard",
  );
  expect(res.ok).toBe(true);
  const pasted = destination.scene().nodes[0]!;
  expect(pasted.pose.x).toBe(400);
  expect(pasted.pose.y).toBe(300);
});

it("TASK-136 fix2 (3): snapped section placement preserves the one-grid-step connector gap", () => {
  const s = setup({
    ...makeScene([]),
    edges: [
      {
        id: "e1",
        type: "core.connector",
        v: 1,
        order: "c",
        a: { kind: "point", x: 0, y: 197 },
        b: { kind: "point", x: 600, y: 197 },
        props: {},
        texts: {},
      },
    ],
  });
  s.editor.setGrid({ mode: "dots", snap: true });
  // Connector at y=197, section at y=214: unsnapped gap is 17 (>= 16), but snapping 214 -> 208
  // leaves only an 11px gap unless placement snaps before checking clearance.
  const res = s.editor.execute(
    "core.node.create",
    { type: "core.section", pose: { x: 105, y: 214, w: 200, h: 160, r: 0 } },
    "toolbar",
  );
  expect(res.ok).toBe(true);
  const created = s.scene().nodes.find((n) => n.type === "core.section")!;
  const gapY = Math.max(197 - (created.pose.y + created.pose.h), created.pose.y - 197);
  expect(gapY).toBeGreaterThanOrEqual(16);
});

it("TASK-136 fix2 (4): section placement avoids a long connector beyond MAX_RINGS", () => {
  const edges = Array.from({ length: 51 }, (_, i) => ({
    id: `long-${String(i)}`,
    type: "core.connector",
    v: 1,
    order: `c${String(i).padStart(2, "0")}`,
    a: { kind: "point" as const, x: -3000, y: -2500 + i * 100 },
    b: { kind: "point" as const, x: 3000, y: -2500 + i * 100 },
    props: {},
    texts: {},
  }));
  const s = setup({ ...makeScene([]), edges });
  const res = s.editor.execute(
    "core.node.create",
    { type: "core.section", pose: { x: 0, y: 0, w: 200, h: 160, r: 0 } },
    "toolbar",
  );
  expect(res.ok).toBe(true);
  const created = s.scene().nodes.find((n) => n.type === "core.section")!;
  // All 100 rings (<= 2400px) cross the connectors; fallback must clear past x=3000 + 16.
  expect(created.pose.x).toBeGreaterThanOrEqual(3016);
});

it("TASK-137 fix1 (2): exact pointer placement for section skips connector avoidance", () => {
  const s = setup({
    ...makeScene([]),
    edges: [
      {
        id: "e1",
        type: "core.connector",
        v: 1,
        order: "c",
        a: { kind: "point", x: 0, y: 200 },
        b: { kind: "point", x: 600, y: 200 },
        props: {},
        texts: {},
      },
    ],
  });
  const res = s.editor.execute(
    "core.node.create",
    { type: "core.section", pose: { x: 100, y: 120, w: 200, h: 160, r: 0 }, exact: true },
    "toolbar",
  );
  expect(res.ok).toBe(true);
  const created = s.scene().nodes.find((n) => n.type === "core.section")!;
  expect(created.pose).toEqual({ x: 100, y: 120, w: 200, h: 160, r: 0 });
});

it.each([100, 95, 0])(
  "P15: readable port pair for touching or overlapping objects at x=%i",
  (x) => {
    const a = node("a"),
      b = node("b", { pose: { ...a.pose, x } });
    const shape = coreShapes.find((s) => s.type === a.type)!;
    const bound = (target: string) => ({
      kind: "bound" as const,
      target,
      portId: "e",
      fallback: { x: 0, y: 0 },
    });
    const ends = attachConnectorEndpoints(
      {
        type: "core.connector",
        v: 1,
        a: bound(a.id),
        b: bound(b.id),
        props: { autoStart: true, autoEnd: true },
      },
      (id) => {
        const n = id === a.id ? a : b;
        return { node: n, shape, world: worldTransformOf([n.pose]) };
      },
      [],
      undefined,
      24,
    );
    const [start, end] = ends.map(endpointPosition);
    expect(Math.hypot(end!.x - start!.x, end!.y - start!.y)).toBeGreaterThanOrEqual(24);
  },
);

it("R2 E-06: placing within a translated frame adds a member at the same world position in one transaction", () => {
  const frame = node("frame", {
    type: "core.section",
    props: {},
    pose: { x: 150, y: 90, w: 500, h: 400, r: 0 },
  });
  const s = setup(makeScene([frame]));
  s.execute("node.create", { type: "core.rect", placement: "point", pose: { x: 220, y: 150 } });
  expect(s.scene().nodes[1]).toMatchObject({ parentId: "frame", pose: { x: 70, y: 60 } });
  expect(s.submitted).toHaveLength(1);
  s.execute("node.create", {
    type: "core.section",
    placement: "point",
    exact: true,
    pose: { x: 155, y: 94 },
  });
  expect(s.scene().nodes[2]?.parentId).toBeNull();
});

it("R2 E-06: both pointer paste paths put the new root in the destination frame", () => {
  const frame = node("agenda", {
    type: "core.section",
    props: {},
    pose: { x: 100, y: 100, w: 800, h: 500, r: 0 },
  });
  const s = setup(makeScene([frame]));
  s.execute("paste.stickies", { lines: "Notes", at: { x: 230, y: 230 } });
  const [pasted] = s.execute("template.insert", {
    fragment: JSON.parse(JSON.stringify({ nodes: [node("source")], edges: [] })) as JsonValue,
    at: { x: 530, y: 400 },
  }).affected;
  expect(s.scene().nodes[1]).toMatchObject({ parentId: "agenda", pose: { x: 50, y: 50 } });
  expect(s.scene().nodes.find((n) => n.id === pasted)).toMatchObject({
    parentId: "agenda",
    pose: { x: 380, y: 270 },
  });
  expect(s.submitted).toHaveLength(2);
});

it.each(["free", "paste"])(
  "E-06: %s uses a spare spot inside the chosen section, then overlaps at the centre when full",
  (method) => {
    const frame = node("frame", {
      type: "core.section",
      pose: { x: 100, y: 100, w: 360, h: 180, r: 0 },
      props: {},
    });
    const s = setup(
      makeScene([
        frame,
        node("left", { parentId: "frame", pose: { x: 0, y: 0, w: 180, h: 180, r: 0 } }),
      ]),
    );
    if (method === "free") {
      for (let i = 0; i < 2; i++)
        s.execute("node.create", {
          type: "core.sticky",
          placement: "free",
          pose: { x: 110, y: 110, w: 160, h: 160 },
        });
    } else s.execute("paste.stickies", { lines: ["one", "two"], at: { x: 190, y: 190 } });
    const [first, second] = s.scene().nodes.slice(2);
    expect(first?.parentId).toBe("frame");
    expect(first!.pose.x).toBeGreaterThanOrEqual(180);
    expect(first!.pose.x + first!.pose.w).toBeLessThanOrEqual(360);
    expect(second).toMatchObject({ parentId: "frame", pose: { x: 10, y: 10 } });
  },
);

it("R16: duplicate offsets the copied objects together by 16 world units on each axis", () => {
  const original = node("a", { pose: { x: 70, y: 83, w: 180, h: 100, r: 0 } });
  const s = setup(makeScene([original]));
  s.execute("node.duplicate", { ids: ["a"] });
  expect(s.scene().nodes[1]?.pose).toEqual({ ...original.pose, x: 86, y: 99 });
});

it("X-06: size stepping preserves centres and rotation, clamps minimums, scales ink and skips locked nodes in one transaction", () => {
  const pose = { x: 50, y: 70, w: 80, h: 40, r: 0.5 };
  const s = setup(
    makeScene([
      node("a", { pose }),
      node("ink", { type: "core.freehand", pose, props: { points: [0, 0, 80, 40], width: 2 } }),
      node("small", { pose: { ...pose, w: 16, h: 16 } }),
      node("protected", { locked: true, pose }),
    ]),
  );
  s.execute("node.stepSize", { ids: ["a", "ink", "small", "protected"], direction: "shrink" });
  expect(s.submitted).toHaveLength(1);
  const stored = (id: string) => s.scene().nodes.find((n) => n.id === id);
  expect(stored("a")?.pose).toEqual({ ...pose, x: 54, y: 72, w: 72, h: 36 });
  expect(stored("small")?.pose.w).toBe(16);
  expect(stored("protected")?.pose).toEqual(pose);
  expect(stored("ink")?.props["points"]).toEqual([0, 0, 72, 36]);
});

it("X-09: duplicate remaps an internal link and preserves a same-board external link", () => {
  const source = node("source", {
    props: { fill: "#123456", stroke: null, link: { kind: "node", id: "target" } },
  });
  const s = setup(makeScene([source, node("target")]));
  for (const ids of [["source", "target"], ["source"]]) {
    const result = s.execute("node.duplicate", { ids });
    const copied = s.scene().nodes.find((n) => n.id === result.affected[0]);
    expect(copied?.props).toEqual({
      ...source.props,
      link: { kind: "node", id: result.affected[1] ?? "target" },
    });
  }
});

it.each(["same", "other", "legacy"] as const)(
  "X-09: template insert remaps internal targets and checks the %s board origin for external targets",
  (origin) => {
    const linked = (id: string, target: string) =>
      node(id, {
        props: { fill: null, stroke: "border.strong", link: { kind: "node", id: target } },
      });
    const s = setup(makeScene([node("outside")]));
    const fragment = {
      nodes: [linked("a", "b"), linked("b", "outside")],
      edges: [],
      ...(origin === "legacy"
        ? {}
        : { sourceBoardId: origin === "same" ? s.session.boardId : "foreign" }),
    };
    const result = s.execute("template.insert", {
      fragment: JSON.parse(JSON.stringify(fragment)) as JsonValue,
      position: { x: 10, y: 10 },
    });
    const [a, b] = result.affected.map((id) => s.scene().nodes.find((n) => n.id === id));
    expect(a?.props["link"]).toEqual({ kind: "node", id: b?.id });
    expect(b?.props["link"]).toEqual(
      origin === "same" ? { kind: "node", id: "outside" } : undefined,
    );
    expect(b?.props["stroke"]).toBe("border.strong");
  },
);

it.each([false, true])(
  "X-09: a split duplicate resolves a later target across the 100-op boundary (locked=%s)",
  (locked) => {
    const nodes = Array.from({ length: 105 }, (_, i) => node("n" + String(i)));
    const first = nodes[0]!;
    nodes[0] = {
      ...first,
      locked,
      props: { ...first.props, link: { kind: "node", id: "n104" } },
      texts: { label: "Source" },
    };
    nodes[104] = node("n104", { texts: { label: "Target" } });
    const s = setup(makeScene(nodes));
    const result = s.execute("node.duplicate", { ids: nodes.map((n) => n.id) });
    const copies = s.scene().nodes.filter((n) => result.affected.includes(n.id));
    expect(copies.find((n) => n.texts["label"] === "Source")?.props["link"]).toEqual({
      kind: "node",
      id: copies.find((n) => n.texts["label"] === "Target")?.id,
    });
    expect(s.submitted.length).toBeGreaterThan(1);
  },
);
