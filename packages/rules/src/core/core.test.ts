import { describe, expect, it } from "vitest";
import type { Scene, SceneEdge, SceneNode } from "@blanco/model";
import { createRuleSet, migrateScene, runTransaction } from "../index";
import { coreRules, coreShapes } from "./index";

function def(type: string) {
  const shape = coreShapes.find((s) => s.type === type);
  if (!shape) throw new Error(`Missing shape ${type}`);
  return shape;
}
function makeNode(type: string, id = "n1", patch: Partial<SceneNode> = {}): SceneNode {
  const d = def(type).defaults();
  return {
    id,
    type,
    v: 1,
    parentId: null,
    order: "h",
    pose: d.pose,
    props: d.props,
    texts: d.texts,
    assetIds: [],
    ...patch,
  };
}
function makeScene(nodes: readonly SceneNode[] = [], edges: readonly SceneEdge[] = []): Scene {
  return { format: "blanco", version: 1, id: "board", title: "Test", nodes, edges, assets: [] };
}
function portsAt(type: string, w: number, h: number) {
  return def(type).geometry.ports(makeNode(type, "p", { pose: { x: 0, y: 0, w, h, r: 0 } }));
}
function exportText(type: string, text: string) {
  const field = type === "core.sticky" ? "body" : "label";
  const svg = def(type).exportSvg?.(
    makeNode(type, "x", { pose: { x: 0, y: 0, w: 400, h: 200, r: 0 }, texts: { [field]: text } }),
  );
  expect(svg).toBeDefined();
  return svg ?? "";
}

describe("core.text", () => {
  it("hit test inside/edge/outside/tolerance; ports; bounds; validate; accessibleName", () => {
    const s = def("core.text");
    const n = makeNode("core.text", "t", { pose: { x: 0, y: 0, w: 240, h: 48, r: 0 } });
    expect(s.geometry.hitTest(n, { x: 120, y: 24 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 0, y: 0 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 120, y: -1 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 120, y: -1 }, 2)).toBe(true);
    expect(s.geometry.ports(n)).toEqual([]);
    expect(s.geometry.bounds(n)).toEqual({ x: 0, y: 0, w: 240, h: 48, r: 0 });
    expect(s.validate(makeNode("core.text"))).toEqual([]);
    expect(
      s.validate(makeNode("core.text", "bad", { props: { align: "bad" } })).length,
    ).toBeGreaterThan(0);
    expect(s.accessibleName(makeNode("core.text", "a", { texts: { body: "Hello\nworld" } }))).toBe(
      "Text: Hello",
    );
  });
});

describe("core.sticky", () => {
  it("hit test inside/edge/outside/tolerance; ports; bounds; validate; accessibleName", () => {
    const s = def("core.sticky");
    const n = makeNode("core.sticky", "s", { pose: { x: 0, y: 0, w: 200, h: 200, r: 0 } });
    expect(s.geometry.hitTest(n, { x: 100, y: 100 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 200, y: 100 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 100, y: -1 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 100, y: -1 }, 2)).toBe(true);
    expect(portsAt("core.sticky", 100, 80).map((p) => [p.id, p.at, p.accepts])).toEqual([
      ["n", { x: 50, y: 0 }, "both"],
      ["e", { x: 100, y: 40 }, "both"],
      ["s", { x: 50, y: 80 }, "both"],
      ["w", { x: 0, y: 40 }, "both"],
    ]);
    expect(portsAt("core.sticky", 200, 160).map((p) => p.at)).toEqual([
      { x: 100, y: 0 },
      { x: 200, y: 80 },
      { x: 100, y: 160 },
      { x: 0, y: 80 },
    ]);
    expect(s.geometry.bounds(n)).toEqual({ x: 0, y: 0, w: 200, h: 200, r: 0 });
    expect(s.validate(makeNode("core.sticky"))).toEqual([]);
    expect(
      s.validate(makeNode("core.sticky", "bad", { props: { color: "red" } })).length,
    ).toBeGreaterThan(0);
    expect(s.accessibleName(makeNode("core.sticky", "a", { texts: { body: "Ship" } }))).toBe(
      "Sticky note: Ship",
    );
  });
});

describe("core.rect", () => {
  it("hit test inside/edge/outside/tolerance; ports; bounds; validate; accessibleName", () => {
    const s = def("core.rect");
    const n = makeNode("core.rect", "r", { pose: { x: 0, y: 0, w: 160, h: 120, r: 0 } });
    expect(s.geometry.hitTest(n, { x: 80, y: 60 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 160, y: 60 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 161, y: 60 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 161, y: 60 }, 2)).toBe(true);
    expect(portsAt("core.rect", 100, 60).map((p) => p.id)).toEqual(["n", "e", "s", "w"]);
    expect(portsAt("core.rect", 200, 120).map((p) => p.at)).toEqual([
      { x: 100, y: 0 },
      { x: 200, y: 60 },
      { x: 100, y: 120 },
      { x: 0, y: 60 },
    ]);
    expect(s.geometry.bounds(n)).toEqual({ x: 0, y: 0, w: 160, h: 120, r: 0 });
    expect(s.validate(makeNode("core.rect"))).toEqual([]);
    expect(
      s.validate(makeNode("core.rect", "bad", { props: { fill: 1, stroke: null } })).length,
    ).toBeGreaterThan(0);
    expect(s.accessibleName(makeNode("core.rect", "a", { texts: { label: "Box" } }))).toBe(
      "Rectangle: Box",
    );
  });
});

describe("core.ellipse", () => {
  it("hit test inside/edge/outside/tolerance; ports; bounds; validate; accessibleName", () => {
    const s = def("core.ellipse");
    const n = makeNode("core.ellipse", "e", { pose: { x: 0, y: 0, w: 160, h: 120, r: 0 } });
    expect(s.geometry.hitTest(n, { x: 80, y: 60 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 160, y: 60 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 0, y: 0 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 0, y: 60 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: -1, y: 60 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: -1, y: 60 }, 2)).toBe(true);
    expect(portsAt("core.ellipse", 100, 80).map((p) => p.at)).toEqual([
      { x: 50, y: 0 },
      { x: 100, y: 40 },
      { x: 50, y: 80 },
      { x: 0, y: 40 },
    ]);
    expect(portsAt("core.ellipse", 300, 180).map((p) => p.id)).toEqual(["n", "e", "s", "w"]);
    expect(s.geometry.bounds(n)).toEqual({ x: 0, y: 0, w: 160, h: 120, r: 0 });
    expect(s.validate(makeNode("core.ellipse"))).toEqual([]);
    expect(
      s.validate(makeNode("core.ellipse", "bad", { props: { fill: null, stroke: null, extra: 1 } }))
        .length,
    ).toBeGreaterThan(0);
    expect(s.accessibleName(makeNode("core.ellipse", "a", { texts: { label: "Oval" } }))).toBe(
      "Ellipse: Oval",
    );
  });
});

describe("core.diamond", () => {
  it("hit test inside/edge/outside/tolerance; ports; bounds; validate; accessibleName", () => {
    const s = def("core.diamond");
    const n = makeNode("core.diamond", "d", { pose: { x: 0, y: 0, w: 160, h: 120, r: 0 } });
    expect(s.geometry.hitTest(n, { x: 80, y: 60 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 80, y: 0 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 0, y: 0 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 80, y: -1 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 80, y: -1 }, 2)).toBe(true);
    expect(portsAt("core.diamond", 100, 80).map((p) => [p.id, p.at])).toEqual([
      ["n", { x: 50, y: 0 }],
      ["e", { x: 100, y: 40 }],
      ["s", { x: 50, y: 80 }],
      ["w", { x: 0, y: 40 }],
    ]);
    expect(portsAt("core.diamond", 200, 160).map((p) => p.at)).toEqual([
      { x: 100, y: 0 },
      { x: 200, y: 80 },
      { x: 100, y: 160 },
      { x: 0, y: 80 },
    ]);
    expect(s.geometry.bounds(n)).toEqual({ x: 0, y: 0, w: 160, h: 120, r: 0 });
    expect(s.validate(makeNode("core.diamond"))).toEqual([]);
    expect(
      s.validate(makeNode("core.diamond", "bad", { props: { fill: null, stroke: 123 } })).length,
    ).toBeGreaterThan(0);
    expect(s.accessibleName(makeNode("core.diamond", "a", { texts: { label: "Decision" } }))).toBe(
      "Diamond: Decision",
    );
  });
});

describe("core.freehand", () => {
  it("hit test inside/edge/outside/tolerance; ports; bounds; validate; accessibleName", () => {
    const s = def("core.freehand");
    const n = makeNode("core.freehand", "f", {
      props: { points: [0, 0, 100, 100], width: 2 },
      pose: { x: 0, y: 0, w: 100, h: 100, r: 0 },
    });
    expect(s.geometry.hitTest(n, { x: 50, y: 50 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 0, y: 1 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 0, y: 3 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 0, y: 3 }, 2)).toBe(true);
    expect(s.geometry.ports(n)).toEqual([]);
    expect(
      s.geometry.bounds(
        makeNode("core.freehand", "b", { props: { points: [10, 20, 50, 80], width: 6 } }),
      ),
    ).toEqual({ x: 7, y: 17, w: 46, h: 66, r: 0 });
    expect(s.validate(makeNode("core.freehand"))).toEqual([]);
    expect(
      s.validate(makeNode("core.freehand", "bad", { props: { points: [0, 0, 1], width: 2 } }))
        .length,
    ).toBeGreaterThan(0);
    expect(
      s.validate(
        makeNode("core.freehand", "c1", {
          props: { points: [0, 0, 10, 10], width: 2, stroke: "accent.blue" },
        }),
      ),
    ).toEqual([]);
    expect(
      s.validate(
        makeNode("core.freehand", "c1b", {
          props: { points: [0, 0, 10, 10], width: 2, stroke: "#ff0000" },
        }),
      ),
    ).toEqual([]);
    expect(
      s.validate(
        makeNode("core.freehand", "c2", {
          props: { points: [0, 0, 10, 10], width: 2, stroke: 123 },
        }),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      s.validate(
        makeNode("core.freehand", "c3", {
          props: { points: [0, 0, 10, 10], width: 2, stroke: "not-a-color" },
        }),
      ).length,
    ).toBeGreaterThan(0);
    expect(s.accessibleName(makeNode("core.freehand"))).toBe("Freehand");
  });
});

describe("core.image", () => {
  it("hit test inside/edge/outside/tolerance; ports; bounds; validate; accessibleName", () => {
    const s = def("core.image");
    const n = makeNode("core.image", "i", { pose: { x: 0, y: 0, w: 160, h: 120, r: 0 } });
    expect(s.geometry.hitTest(n, { x: 80, y: 60 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 0, y: 120 }, 0)).toBe(true);
    expect(s.geometry.hitTest(n, { x: -1, y: 60 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: -1, y: 60 }, 2)).toBe(true);
    expect(portsAt("core.image", 100, 80).map((p) => p.id)).toEqual(["n", "e", "s", "w"]);
    expect(portsAt("core.image", 200, 160).map((p) => p.at.y)).toEqual([0, 80, 160, 80]);
    expect(s.geometry.bounds(n)).toEqual({ x: 0, y: 0, w: 160, h: 120, r: 0 });
    expect(
      s.validate(makeNode("core.image", "ok", { props: { assetId: "a1" }, assetIds: ["a1"] })),
    ).toEqual([]);
    expect(
      s.validate(makeNode("core.image", "bad", { props: { assetId: "missing" }, assetIds: [] }))
        .length,
    ).toBeGreaterThan(0);
    expect(s.accessibleName(makeNode("core.image", "a", { texts: { alt: "Logo" } }))).toBe(
      "Image: Logo",
    );
  });
});

describe("core.section", () => {
  it("hit test inside/edge/outside/tolerance on title strip; ports; bounds; validate; accessibleName", () => {
    const s = def("core.section");
    const n = makeNode("core.section", "sec", { pose: { x: 0, y: 0, w: 480, h: 320, r: 0 } });
    expect(s.geometry.hitTest(n, { x: 240, y: 16 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 0, y: 32 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 240, y: 33 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 240, y: 33 }, 2)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 240, y: 200 }, 0)).toBe(false);
    expect(s.geometry.ports(n)).toEqual([]);
    expect(s.geometry.bounds(n)).toEqual({ x: 0, y: 0, w: 480, h: 320, r: 0 });
    // G-17: a sensible section default instead of 800 × 600.
    expect(s.defaults().pose).toMatchObject({ w: 480, h: 320 });
    expect(s.validate(makeNode("core.section"))).toEqual([]);
    expect(
      s.validate(makeNode("core.section", "bad", { props: { extra: true } })).length,
    ).toBeGreaterThan(0);
    expect(s.accessibleName(makeNode("core.section", "a", { texts: { title: "Backlog" } }))).toBe(
      "Section: Backlog",
    );
  });
});

describe("core.group", () => {
  it("hit test never hits; ports; bounds; validate; accessibleName", () => {
    const s = def("core.group");
    const n = makeNode("core.group", "g", { pose: { x: 0, y: 0, w: 100, h: 100, r: 0 } });
    expect(s.geometry.hitTest(n, { x: 50, y: 50 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 0, y: 0 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: -1, y: 50 }, 10)).toBe(false);
    expect(s.geometry.ports(n)).toEqual([]);
    expect(s.geometry.bounds(n)).toEqual({ x: 0, y: 0, w: 100, h: 100, r: 0 });
    expect(s.validate(makeNode("core.group"))).toEqual([]);
    expect(
      s.validate(makeNode("core.group", "bad", { props: { extra: 1 } })).length,
    ).toBeGreaterThan(0);
    expect(s.accessibleName(makeNode("core.group"))).toBe("Group");
  });
});

describe("core exportSvg escaping (RV8-02)", () => {
  it("escapes &, <, >, \" and ' and drops disallowed XML 1.0 control chars", () => {
    const raw = "A & B < C > D \"Q\" 'S'\u0001\u0008\u000B\u000C\u000E\u001F\u007F";
    for (const type of ["core.sticky", "core.rect", "core.ellipse", "core.diamond"]) {
      const svg = exportText(type, raw);
      expect(svg).toContain("A &amp; B &lt; C &gt; D &quot;Q&quot; &apos;S&apos;");
      expect(svg).not.toContain("\u0001");
      expect(svg).not.toContain("\u0008");
      expect(svg).not.toContain("\u000B");
      expect(svg).not.toContain("\u000C");
      expect(svg).not.toContain("\u000E");
      expect(svg).not.toContain("\u001F");
    }
    expect("exportSvg" in def("core.text")).toBe(false);
    expect("exportSvg" in def("core.image")).toBe(false);
    expect("exportSvg" in def("core.section")).toBe(false);
    expect("exportSvg" in def("core.group")).toBe(false);
  });
});

describe("core rules connector pipeline (RV8-03)", () => {
  it("creates, changes and removes core.connector through runTransaction; rejects invalid props", () => {
    const rs = createRuleSet({ shapes: coreShapes, rules: [coreRules] });
    expect(rs.ok).toBe(true);
    if (!rs.ok) return;
    const sticky = makeNode("core.sticky", "s1");
    const conn: SceneEdge = {
      id: "e1",
      type: "core.connector",
      v: 1,
      a: { kind: "bound", target: "s1", portId: "e", fallback: { x: 200, y: 100 } },
      b: { kind: "point", x: 300, y: 100 },
      order: "h",
      props: { route: "straight", startArrow: "none", endArrow: "arrow" },
      texts: { label: "ok" },
    };
    const ctx = (s: Scene) => ({
      scene: s,
      actorId: "u",
      role: "editor" as const,
      now: 1,
      readPrivate: (_key: string) => undefined,
    });
    const created = runTransaction(rs.value, {
      context: ctx(makeScene([sticky])),
      ops: [{ op: "edge.put", ...conn }],
      env: { requestId: "r1" },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const changed = runTransaction(rs.value, {
      context: ctx(created.value.applied.scene),
      ops: [
        {
          op: "edge.put",
          ...conn,
          props: { route: "elbow", startArrow: "arrow", endArrow: "none" },
        },
      ],
      env: { requestId: "r2" },
    });
    expect(changed.ok).toBe(true);
    if (!changed.ok) return;
    expect(changed.value.applied.scene.edges[0]?.props).toEqual({
      route: "elbow",
      startArrow: "arrow",
      endArrow: "none",
    });
    for (const [field, valid, invalid] of [
      ["stroke", "presence.4", "url(other)"],
      ["stroke", "status.success", "surface.panel"],
      ["stroke", "action.primary", "accent.blue"],
      ["stroke", "text.primary", "sticky.purple"],
      ["strokeWidth", "thick", 5],
      ["dash", "dotted", "dots"],
    ] as const) {
      for (const [value, ok] of [
        [valid, true],
        [invalid, false],
      ] as const) {
        const result = runTransaction(rs.value, {
          context: ctx(created.value.applied.scene),
          ops: [{ op: "field.set", target: "edge", id: conn.id, path: [field], value }],
          env: { requestId: "B08" },
        });
        expect(result.ok, field).toBe(ok);
      }
    }
    const removed = runTransaction(rs.value, {
      context: ctx(changed.value.applied.scene),
      ops: [{ op: "edge.remove", id: "e1" }],
      env: { requestId: "r3" },
    });
    expect(removed.ok).toBe(true);
    if (removed.ok) expect(removed.value.applied.scene.edges).toHaveLength(0);

    const bad = runTransaction(rs.value, {
      context: ctx(makeScene([sticky])),
      ops: [
        { op: "edge.put", ...conn, props: { route: "bad", startArrow: "none", endArrow: "arrow" } },
      ],
      env: { requestId: "r4" },
    });
    expect(bad.ok).toBe(false);
  });
});

describe("guideline v2 §3.2 and §3.3", () => {
  it("Pen export converts the Konva cardinal spline to a matching SVG path", () => {
    const svg = def("core.freehand").exportSvg?.(
      makeNode("core.freehand", "pen", {
        props: { points: [0, 0, 25, 20, 75, -20, 100, 0], width: 4 },
      }),
    );
    expect(svg).toContain("<path");
    expect(svg).toContain('d="M 0 0 Q');
    expect(svg).toContain(" C ");
    expect(svg).toContain('100 0"');
    expect(svg).not.toContain("<polyline");
  });

  it("a two-point Pen stroke exports as a round-capped dot path", () => {
    const svg = def("core.freehand").exportSvg?.(
      makeNode("core.freehand", "pen", { props: { points: [10, 20, 10, 20], width: 2 } }),
    );
    expect(svg).toContain('d="M 10 20 L 10 20"');
  });

  it("the outside frame title selects the frame while the empty interior does not", () => {
    const s = def("core.section");
    const n = makeNode("core.section", "frame", { pose: { x: 0, y: 0, w: 400, h: 300, r: 0 } });
    expect(s.geometry.hitTest(n, { x: 20, y: -10 }, 24)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 20, y: -24 }, 24)).toBe(true);
    expect(s.geometry.hitTest(n, { x: 20, y: -25 }, 24)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 20, y: -10 }, 0)).toBe(false);
    expect(s.geometry.hitTest(n, { x: 200, y: 150 }, 24)).toBe(false);
  });
});

it("R-29 hard rule 10: Undo restores a deleted legacy section and an existing section cannot change angle", () => {
  const rules = createRuleSet({ shapes: coreShapes, rules: [coreRules] });
  if (!rules.ok) throw new Error(rules.problem.message);
  const n = makeNode("core.section", "s");
  const rotated = { ...n, pose: { ...n.pose, r: 0.5 } };
  const context = {
    scene: makeScene([n]),
    actorId: "author",
    role: "editor" as const,
    now: 1,
    readPrivate: () => undefined,
  };
  const env = { requestId: "section" };
  const original = makeScene([rotated]);
  const deleted = runTransaction(rules.value, {
    context: { ...context, scene: original },
    env,
    ops: [{ op: "node.remove", id: rotated.id }],
  });
  if (!deleted.ok) throw new Error(deleted.problem.message);
  expect(deleted.value.applied.scene.nodes).toEqual([]);
  const restored = runTransaction(rules.value, {
    context: { ...context, scene: deleted.value.applied.scene },
    env,
    ops: deleted.value.applied.inverse,
  });
  expect(restored).toMatchObject({ ok: true, value: { applied: { scene: original } } });
  expect(
    runTransaction(rules.value, {
      context,
      env,
      ops: [{ op: "node.place", parentId: null, order: n.order, id: n.id, pose: rotated.pose }],
    }),
  ).toMatchObject({
    ok: false,
    problem: { code: "RULE_VIOLATION", message: "Sections cannot rotate" },
  });
  expect(
    runTransaction(rules.value, {
      context: { ...context, scene: makeScene([rotated]) },
      env,
      ops: [
        {
          op: "node.place",
          parentId: null,
          order: n.order,
          id: n.id,
          pose: { ...rotated.pose, x: 42 },
        },
      ],
    }),
  ).toMatchObject({ ok: true });
});

it("TASK-137 fix2 (5): core.freehand geometry.bounds reads points in a single pass without copying", () => {
  const backing: number[] = [];
  for (let i = 0; i < 2000; i++) backing.push(i * 2, i);
  let reads = 0;
  const proxy = new Proxy(backing, {
    get(target, prop, receiver) {
      if (typeof prop === "string" && /^\d+$/u.test(prop)) {
        reads++;
      }
      return Reflect.get(target, prop, receiver) as unknown;
    },
  });
  const shape = def("core.freehand");
  const freehand = makeNode("core.freehand", "f1", { props: { points: proxy, width: 2 } });
  const bounds = shape.geometry.bounds(freehand);
  expect(bounds.w).toBeGreaterThan(0);
  // 4,000 numbers: copying + scanning reads >= 8,000; single pass reads 4,000 (<= 5,000).
  expect(reads).toBeLessThanOrEqual(5000);
});
it("X-04: freehand v1 accepts stored marker properties and rejects unknown keys", () => {
  const shape = def("core.freehand");
  const props = {
    points: [0, 0],
    width: 8,
    stroke: "marker.green",
    highlighter: true,
  };
  expect(shape.validate(makeNode("core.freehand", "marker", { props }))).toEqual([]);
  expect(
    shape.validate(makeNode("core.freehand", "marker", { props: { ...props, futureProp: true } })),
  ).toContainEqual({ path: ["futureProp"], message: "Unknown property futureProp" });
  expect(
    shape.validate(makeNode("core.freehand", "marker", { props: { ...props, highlighter: 3 } })),
  ).not.toEqual([]);
});

it("X-04: loading a stored v1 board preserves ordinary ink and the marker's known properties", () => {
  const rules = createRuleSet({ shapes: coreShapes, rules: [coreRules] });
  if (!rules.ok) throw new Error(rules.problem.message);
  const ink = makeNode("core.freehand", "ink", { props: { points: [0, 0, 4, 12], width: 2 } });
  const marker = makeNode("core.freehand", "marker", {
    order: "m",
    props: { points: [0, 0], width: 8, stroke: "marker.yellow", highlighter: true },
  });
  const scene = makeScene([ink, marker]);
  expect(migrateScene(scene, rules.value)).toEqual({ ok: true, value: { scene, migrated: [] } });
});

describe.each(["core.triangle", "core.star", "core.callout", "core.blockArrow"])("%s", (type) => {
  it("uses closed shape defaults, server validation, migration and accessible labels", () => {
    const shape = def(type);
    expect(shape.defaults()).toEqual(def("core.rect").defaults());
    const n = makeNode(type);
    expect(shape.validate(n)).toEqual([]);
    expect(
      shape.validate({ ...n, props: { ...n.props, fillPattern: "hatch", fillOpacity: 50 } }),
    ).toEqual([]);
    for (const props of [{ pattern: "solid" }, { fillOpacity: 35 }, { fill: "#ABCDEF" }]) {
      expect(shape.validate({ ...n, props: { ...n.props, ...props } }).length).toBeGreaterThan(0);
    }
    expect(shape.migrateOne({ ...n, v: 0 }, 0).ok).toBe(false);
    expect(shape.accessibleName({ ...n, texts: { label: "First\nSecond" } })).toContain(": First");
    expect(shape.geometry.bounds(n)).toEqual({ ...n.pose, x: 0, y: 0, r: 0 });
    expect(shape.geometry.hitTest(n, { x: 0, y: 0 }, 0)).toBe(false);
    expect(shape.geometry.hitTest(n, { x: n.pose.w / 2, y: n.pose.h / 2 }, 0)).toBe(true);
    expect(shape.geometry.ports(n).every((p) => p.accepts === "both")).toBe(true);
    expect(exportText(type, "<hi>")).toContain("&lt;hi&gt;");
  });
});
