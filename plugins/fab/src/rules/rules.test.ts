import { describe, expect, it } from "vitest";
import type { JsonValue, Op, Result, Scene, SceneNode } from "@blanco/model";
import { createRuleSet, runTransaction, type RuleSet } from "@blanco/rules";
import { createFabRules, FAB_MANIFEST, fabShapes } from "./index";

function value<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.problem.message);
  return r.value;
}

function makeNode(
  id: string,
  kind: "plan" | "area" | "equipment" | "obstacle" | "path",
  patch: Partial<SceneNode> = {},
): SceneNode {
  const shape = fabShapes.find((s) => s.type === `blanco.fab.${kind}`);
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

function rs(options?: Parameters<typeof createFabRules>[0]): RuleSet {
  return value(createRuleSet({ shapes: fabShapes, rules: [createFabRules(options)] }));
}

function scene(nodes: readonly SceneNode[]): Scene {
  return {
    format: "blanco",
    version: 1,
    id: "fab-board",
    title: "Fab",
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

describe("TASK-19 U-08 fab rules", () => {
  it("U-08 acceptance: rotating equipment in plan B leaves plan A's record unchanged", () => {
    const eqA = makeNode("eq-a", "equipment", {
      pose: { x: 100, y: 100, w: 200, h: 80, r: 0 },
      props: { planId: "planA", unit: "mm", clearance: 20, sourceId: "EQ-L07" },
      texts: { name: "EQ-L07" },
    });
    const eqB = makeNode("eq-b", "equipment", {
      pose: { x: 100, y: 100, w: 200, h: 80, r: 0 },
      props: { planId: "planB", unit: "mm", clearance: 20, sourceId: "EQ-L07" },
      texts: { name: "EQ-L07" },
    });
    const s0 = scene([
      makeNode("planA", "plan", { texts: { name: "Plan A" } }),
      makeNode("planB", "plan", { props: { sourcePlanId: "planA" }, texts: { name: "Plan B" } }),
      eqA,
      eqB,
    ]);

    const res = value(
      run(rs(), s0, [
        {
          op: "domain.run",
          command: "blanco.fab.placeEquipment",
          input: { planId: "planB", equipmentId: "eq-b", x: 100, y: 100, rotation: 90, unit: "mm" },
        },
      ]),
    );

    const nextA = res.applied.scene.nodes.find((n) => n.id === "eq-a");
    const nextB = res.applied.scene.nodes.find((n) => n.id === "eq-b");
    expect(nextA).toEqual(eqA);
    expect(nextB?.pose.r).toBeCloseTo(Math.PI / 2, 6);
  });

  it("U-08 acceptance: a hard overlap is rejected and a clearance intrusion is a warning", () => {
    const s0 = scene([
      makeNode("planB", "plan"),
      makeNode("eq1", "equipment", {
        pose: { x: 0, y: 0, w: 100, h: 60, r: 0 },
        props: { planId: "planB", unit: "mm", clearance: 30 },
      }),
      makeNode("path1", "path", {
        pose: { x: 115, y: 0, w: 200, h: 40, r: 0 },
        props: { planId: "planB", unit: "mm" },
      }),
      makeNode("obs1", "obstacle", {
        pose: { x: 400, y: 0, w: 80, h: 80, r: 0 },
        props: { planId: "planB", unit: "mm" },
      }),
    ]);
    const set = rs();

    // Clearance intrusion only (100..100+30=130 overlaps path1 at x=115, no hard overlap): commits with warning
    const warnRes = value(
      run(set, s0, [
        {
          op: "domain.run",
          command: "blanco.fab.placeEquipment",
          input: { planId: "planB", equipmentId: "eq1", x: 0, y: 0, rotation: 0, unit: "mm" },
        },
      ]),
    );
    expect(warnRes.warnings).toHaveLength(1);
    expect(warnRes.warnings[0]?.severity).toBe("warning");

    // Hard overlap with obstacle at x=400..480: rejected
    const overlapRes = run(set, s0, [
      {
        op: "domain.run",
        command: "blanco.fab.placeEquipment",
        input: { planId: "planB", equipmentId: "eq1", x: 350, y: 0, rotation: 0, unit: "mm" },
      },
    ]);
    expect(overlapRes.ok).toBe(false);
  });

  it("U-08 product p21: unit conversion across m and mm detects rotated overlap and host options apply", () => {
    const s0 = scene([
      makeNode("planA", "plan", { props: { unit: "m" } }),
      makeNode("eq1", "equipment", {
        pose: { x: 0, y: 0, w: 2, h: 1, r: 0 },
        props: { planId: "planA", unit: "m", clearance: 0 },
      }),
      makeNode("obs1", "obstacle", {
        pose: { x: 1500, y: 0, w: 500, h: 500, r: 0 },
        props: { planId: "planA", unit: "mm" },
      }),
    ]);
    const set = rs({ ruleVersion: "2.1.0", defaultClearanceMm: 100 });

    // Moving eq1 to x=0.4m (0.4..2.4m = 400..2400mm) overlaps obs1 (1500..2000mm)
    expect(
      run(set, s0, [
        {
          op: "domain.run",
          command: "blanco.fab.placeEquipment",
          input: { planId: "planA", equipmentId: "eq1", x: 0.4, y: 0, rotation: 0, unit: "m" },
        },
      ]).ok,
    ).toBe(false);

    // Moving eq1 to x=2.1m (2100..4100mm) is clear of obs1 (1500..2000mm)
    expect(
      run(set, s0, [
        {
          op: "domain.run",
          command: "blanco.fab.placeEquipment",
          input: { planId: "planA", equipmentId: "eq1", x: 2.1, y: 0, rotation: 0, unit: "m" },
        },
      ]).ok,
    ).toBe(true);
  });

  it("hard rule 10: raw node.place cannot create a hard overlap and emits clearance warning", () => {
    const s0 = scene([
      makeNode("planA", "plan"),
      makeNode("eq1", "equipment", {
        pose: { x: 0, y: 0, w: 100, h: 60, r: 0 },
        props: { planId: "planA", unit: "mm", clearance: 25 },
      }),
      makeNode("eq2", "equipment", {
        pose: { x: 300, y: 0, w: 100, h: 60, r: 0 },
        props: { planId: "planA", unit: "mm", clearance: 0 },
      }),
    ]);
    const set = rs();

    // Raw node.place overlapping eq1 is rejected
    expect(
      run(set, s0, [
        {
          op: "node.place",
          id: "eq2",
          parentId: null,
          order: "h",
          pose: { x: 50, y: 0, w: 100, h: 60, r: 0 },
        },
      ]).ok,
    ).toBe(false);

    // Raw node.place inside eq1's clearance envelope (110 < 125) commits with warning
    const warnOut = value(
      run(set, s0, [
        {
          op: "node.place",
          id: "eq2",
          parentId: null,
          order: "h",
          pose: { x: 110, y: 0, w: 100, h: 60, r: 0 },
        },
      ]),
    );
    expect(warnOut.warnings.some((w) => w.severity === "warning")).toBe(true);
  });

  it("hard rule 11: unknown props survive blanco.fab.placeEquipment", () => {
    const s0 = scene([
      makeNode("planA", "plan"),
      makeNode("eq1", "equipment", {
        props: { planId: "planA", unit: "mm", clearance: 0, serial: "FAB-99" },
      }),
    ]);
    const res = value(
      run(rs(), s0, [
        {
          op: "domain.run",
          command: "blanco.fab.placeEquipment",
          input: { planId: "planA", equipmentId: "eq1", x: 10, y: 20, rotation: 45, unit: "mm" },
        },
      ]),
    );
    expect(res.applied.scene.nodes.find((n) => n.id === "eq1")?.props["serial"]).toBe("FAB-99");
  });

  it("hard rule 5 & permissions: shapes, manifest, cross-plan, and viewer rejections", () => {
    expect(FAB_MANIFEST.shapeTypes).toHaveLength(5);
    expect(FAB_MANIFEST.commands).toEqual(["blanco.fab.placeEquipment"]);
    for (const shape of fabShapes) {
      const kind = shape.type.split(".").at(-1) as
        "plan" | "area" | "equipment" | "obstacle" | "path";
      const n = makeNode("x", kind);
      expect(shape.validate(n)).toEqual([]);
      expect(shape.accessibleName(n).length).toBeGreaterThan(0);
    }

    const s0 = scene([
      makeNode("planA", "plan"),
      makeNode("planB", "plan"),
      makeNode("eqA", "equipment", { props: { planId: "planA", unit: "mm", clearance: 0 } }),
    ]);
    const set = rs();

    // Cross-plan placement rejected
    expect(
      run(set, s0, [
        {
          op: "domain.run",
          command: "blanco.fab.placeEquipment",
          input: { planId: "planB", equipmentId: "eqA", x: 0, y: 0, rotation: 0, unit: "mm" },
        },
      ]).ok,
    ).toBe(false);

    // Viewer rejected
    expect(
      run(
        set,
        s0,
        [
          {
            op: "domain.run",
            command: "blanco.fab.placeEquipment",
            input: { planId: "planA", equipmentId: "eqA", x: 0, y: 0, rotation: 0, unit: "mm" },
          },
        ],
        "viewer",
      ).ok,
    ).toBe(false);
  });
});

const plan = (id = "plan") => makeNode(id, "plan");
const spatial = (
  id: string,
  kind: "equipment" | "obstacle" | "path",
  x: number,
  y = 0,
  w = 100,
  h = 60,
  patch: Partial<SceneNode> = {},
) =>
  makeNode(id, kind, {
    pose: { x, y, w, h, r: 0 },
    ...patch,
    props: { planId: "plan", ...patch.props },
  });
const command = (input: Record<string, JsonValue> = {}) => ({
  op: "domain.run" as const,
  command: "blanco.fab.placeEquipment",
  input: { planId: "plan", equipmentId: "e", x: 0, y: 0, rotation: 0, unit: "mm", ...input },
});
const setField = (id: string, key: string, value: JsonValue) => ({
  op: "field.set" as const,
  target: "node" as const,
  id,
  path: [key],
  value,
});
it("U-08 regression: raw planId cannot transfer existing equipment across alternatives", () => {
  const s = scene([plan(), plan("other"), spatial("e", "equipment", 0)]);
  expect(run(rs(), s, [setField("e", "planId", "other")]).ok).toBe(false);
});
it("U-08 regression: raw reparent cannot introduce a nested footprint", () => {
  const area = makeNode("a", "area", {
    pose: { x: 200, y: 0, w: 100, h: 80, r: 0 },
    props: { planId: "plan" },
  });
  const s = scene([plan(), area, spatial("e", "equipment", 0), spatial("o", "obstacle", 250)]);
  expect(run(rs(), s, [{ op: "node.place", id: "e", parentId: "a", order: "h" }]).ok).toBe(false);
});
it("U-08 regression: rejects a legacy nested footprint explicitly", () => {
  const area = makeNode("a", "area", {
    pose: { x: 200, y: 0, w: 100, h: 80, r: 0 },
    props: { planId: "plan" },
  });
  const s = scene([
    plan(),
    area,
    spatial("e", "equipment", 0, 0, 100, 60, { parentId: "a" }),
    spatial("o", "obstacle", 0),
  ]);
  const result = run(rs(), s, [command()]);
  expect(!result.ok && result.problem.message).toContain("plan coordinates");
});
it("U-08 regression: coordinates in a different input unit preserve physical footprint and clearance", () => {
  const s = scene([plan(), spatial("e", "equipment", 0, 0, 100, 60, { props: { clearance: 30 } })]);
  const n = value(run(rs(), s, [command({ x: 1, y: 2, unit: "m" })])).applied.scene.nodes.find(
    (n) => n.id === "e",
  );
  expect(n?.pose).toMatchObject({ x: 1000, y: 2000, w: 100, h: 60 });
  expect(n?.props["clearance"]).toBe(30);
});
it("U-08 regression: host default clearance influences equipment with unset/default envelope", () => {
  const e = spatial("e", "equipment", 0);
  const s = scene([
    plan(),
    { ...e, props: { planId: "plan", unit: "mm", sourceId: null } },
    spatial("o", "obstacle", 120),
  ]);
  expect(value(run(rs({ defaultClearanceMm: 30 }), s, [command()])).warnings).toHaveLength(1);
  expect(
    value(
      run(rs({ defaultClearanceMm: 30 }), scene([plan(), e, spatial("o", "obstacle", 120)]), [
        command(),
      ]),
    ).warnings,
  ).toHaveLength(0);
});
it("U-08 regression: oversized finite clearance cannot silently lose its warning", () => {
  const s = scene([plan(), spatial("e", "equipment", 0), spatial("o", "obstacle", 120)]);
  const result = run(rs(), s, [setField("e", "clearance", Number.MAX_VALUE)]);
  expect(!result.ok && result.problem.message).toContain("numeric range");
});
it("U-08 regression: area plan reference validates on raw creation", () => {
  const s = scene([plan()]);
  const n = makeNode("area", "area", { props: { planId: "ghost" } });
  expect(run(rs(), s, [{ op: "node.add", node: n }]).ok).toBe(false);
});
it("U-08 regression: schema extra field rejects", () => {
  expect(
    run(rs(), scene([plan(), spatial("e", "equipment", 0)]), [command({ extra: true })]).ok,
  ).toBe(false);
});
it("U-08 regression: 90 degree rotation creates collision where zero degrees is clear", () => {
  const s = scene([
    plan(),
    spatial("e", "equipment", 0, 0, 100, 20),
    spatial("o", "obstacle", 40, 40, 20, 10),
  ]);
  expect(run(rs(), s, [command()]).ok).toBe(true);
  expect(run(rs(), s, [command({ rotation: 90 })]).ok).toBe(false);
});
it("U-08 regression: raw fields validate hard overlap and warn on new clearance", () => {
  const s = scene([plan(), spatial("e", "equipment", 0), spatial("o", "obstacle", 120)]);
  expect(run(rs(), s, [setField("e", "unit", "m")]).ok).toBe(false);
  expect(value(run(rs(), s, [setField("e", "clearance", 30)])).warnings).toHaveLength(1);
  expect(run(rs(), s, [{ op: "node.remove", id: "plan" }]).ok).toBe(false);
});
it("U-08 regression: raw connector cannot bind nonexistent array-index port", () => {
  const s = scene([plan(), spatial("e", "equipment", 0)]);
  expect(
    run(rs(), s, [
      {
        op: "edge.put",
        id: "edge",
        type: "blanco.fab.link",
        v: 1,
        order: "h",
        props: {},
        a: { kind: "bound", target: "e", portId: "0", fallback: { x: 0, y: 0 } },
        b: { kind: "point", x: 1, y: 1 },
      },
    ]),
  ).toMatchObject({
    ok: false,
    problem: { code: "VALIDATION", message: "Invalid port or endpoint direction" },
  });
});
it("U-08 regression: crossing material routes can coexist", () => {
  const s = scene([plan(), spatial("p", "path", 0)]);
  expect(run(rs(), s, [{ op: "node.add", node: spatial("q", "path", 20) }]).ok).toBe(true);
});
it("U-08 regression: cannot introduce a spatial child under a foreign ancestor", async () => {
  const { coreShapes, coreRules } = await import("@blanco/rules");
  const set = value(
    createRuleSet({ shapes: [...fabShapes, ...coreShapes], rules: [createFabRules(), coreRules] }),
  );
  const group = { ...makeNode("g", "area"), type: "core.group", props: {}, texts: {} };
  const s = scene([plan(), group, spatial("e", "equipment", 0)]);
  expect(run(set, s, [{ op: "node.place", id: "e", parentId: "g", order: "h" }]).ok).toBe(false);
});

it.each(["viewer", "commenter"] as const)(
  "arch p11: denies %s before dispatching plugin commands",
  (role) => {
    const rules = createFabRules();
    const context = { scene: scene([]), actorId: "u", role, now: 0, readPrivate: () => undefined };
    for (const command of ["blanco.fab.unknown", "blanco.fab.placeEquipment"]) {
      expect(rules.authorizeAndExpand(context, command, null), command).toMatchObject({
        ok: false,
        problem: { code: "PERMISSION_DENIED", retryable: false },
      });
    }
  },
);
