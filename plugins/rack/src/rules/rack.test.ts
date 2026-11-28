import { expect, it } from "vitest";
import {
  canonicalJson,
  type JsonValue,
  type Op,
  type Result,
  type Scene,
  type SceneNode,
} from "@blanco/model";
import { createRuleSet, runTransaction } from "@blanco/rules";
import { createRackRules, rackShapes, rackUtilization, RACK_MANIFEST } from "./index";
function value<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.problem.message);
  return r.value;
}
function node(id: string, kind = "equipment", props: Record<string, JsonValue> = {}): SceneNode {
  const shape = rackShapes.find((s) => s.type === `blanco.rack.${kind}`);
  if (!shape) throw new Error(kind);
  return {
    id,
    type: shape.type,
    v: 1,
    parentId: null,
    order: "h",
    ...shape.defaults(),
    props: { ...shape.defaults().props, ...props },
    assetIds: [],
  };
}
function scene(nodes: readonly SceneNode[] = [node("rack", "rack"), node("a"), node("b")]): Scene {
  return { id: "board", format: "blanco", version: 1, title: "", nodes, edges: [], assets: [] };
}
function run(s: Scene, ops: readonly Op[]) {
  return runTransaction(value(createRuleSet({ shapes: rackShapes, rules: [createRackRules()] })), {
    context: { scene: s, actorId: "actor", role: "owner", now: 0, readPrivate: () => undefined },
    ops,
    env: { requestId: "test" },
  });
}
function mount(id = "a", startU = 1, heightU = 2, face = "front", depthGroup = "default"): Op {
  return {
    op: "domain.run",
    command: "blanco.rack.mount",
    input: { equipmentId: id, rackId: "rack", startU, heightU, face, depthGroup },
  };
}
it("U-07 product p20: 19 unique U of 42 round to 45 percent across faces and depth groups", () => {
  let s = value(run(scene(), [mount("a", 1, 19), mount("b", 1, 19, "rear")])).applied.scene;
  expect(rackUtilization(s, "rack")).toEqual({ usedU: 19, capacityU: 42, percent: 45 });
  s = value(run(s, [mount("b", 1, 19, "front", "shallow")])).applied.scene;
  expect(rackUtilization(s, "rack")?.usedU).toBe(19);
});
it.each([false, true])(
  "U-07 arch p21: last 2U race commits exactly one in either order (%s)",
  (reverse) => {
    const ops = [mount("a", 41, 2), mount("b", 41, 2)];
    if (reverse) ops.reverse();
    const first = value(run(scene(), [ops[0]!]));
    const before = canonicalJson(first.applied.scene);
    expect(run(first.applied.scene, [ops[1]!]).ok).toBe(false);
    const mounted = first.applied.scene.nodes.filter((n) => n.props["rackId"] === "rack");
    expect(mounted).toHaveLength(1);
    expect(
      first.applied.scene.nodes.find((n) => n.id === (reverse ? "a" : "b"))?.props["rackId"],
    ).toBeNull();
    expect(canonicalJson(first.applied.scene)).toBe(before);
  },
);
it("U-07 product p20: moving rack plan pose leaves all slot metadata unchanged", () => {
  const mounted = value(run(scene(), [mount()])).applied.scene;
  const equipment = mounted.nodes.find((n) => n.id === "a");
  const next = value(
    run(mounted, [
      {
        op: "node.place",
        id: "rack",
        parentId: null,
        order: "m",
        pose: { x: 200, y: 300, w: 120, h: 300, r: 90 },
      },
    ]),
  ).applied.scene;
  expect(next.nodes.find((n) => n.id === "a")).toEqual(equipment);
});
it("U-07 product p20: both faces conflict with front and rear, while separate faces coexist", () => {
  for (const face of ["front", "rear"]) {
    const s = value(run(scene(), [mount("a", 10, 2, "both")])).applied.scene;
    expect(run(s, [mount("b", 11, 1, face)]).ok).toBe(false);
  }
  expect(run(scene(), [mount("a", 1, 2, "front"), mount("b", 1, 2, "rear")]).ok).toBe(true);
  expect(run(scene(), [mount("a", 1, 2, "front"), mount("b", 1, 2, "both")]).ok).toBe(false);
});
it("U-07 arch p21: occupied interior units, bounds and non-integer slots reject atomically", () => {
  const s = value(run(scene(), [mount("a", 10, 1)])).applied.scene;
  expect(run(s, [mount("b", 9, 3)]).ok).toBe(false);
  for (const [start, height] of [
    [0, 1],
    [42, 2],
    [1, 0],
    [1, 1.5],
    [1.5, 1],
    [Number.MAX_SAFE_INTEGER, 2],
  ])
    expect(run(scene(), [mount("a", start, height)]).ok).toBe(false);
  expect(run(scene(), [mount("a", 42, 1)]).ok).toBe(true);
  expect(run(scene(), [mount("a", 1, 2), mount("b", 2, 1)]).ok).toBe(false);
});
it("hard rule 10 U-07: raw mounting fields, nested paths and initial props cannot bypass mount", () => {
  for (const key of ["rackId", "startU", "heightU", "face", "depthGroup"]) {
    expect(
      run(scene(), [
        {
          op: "field.set",
          target: "node",
          id: "a",
          path: [key],
          value: key === "rackId" ? "rack" : 3,
        },
      ]).ok,
    ).toBe(false);
    expect(run(scene(), [{ op: "field.unset", target: "node", id: "a", path: [key] }]).ok).toBe(
      false,
    );
    expect(
      run(scene(), [{ op: "field.set", target: "node", id: "a", path: [key, "x"], value: 1 }]).ok,
    ).toBe(false);
  }
  expect(
    run(scene(), [
      { op: "node.add", node: node("forged", "equipment", { rackId: "rack", startU: 1 }) },
    ]).ok,
  ).toBe(false);
});
it("hard rule 10 U-07: raw rack shrink or removal cannot leave out-of-bounds or dangling mounts", () => {
  const s = value(run(scene(), [mount("a", 41, 2)])).applied.scene;
  expect(
    run(s, [{ op: "field.set", target: "node", id: "rack", path: ["capacityU"], value: 41 }]).ok,
  ).toBe(false);
  expect(run(s, [{ op: "node.remove", id: "rack" }]).ok).toBe(false);
  for (const capacityU of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])
    expect(run(scene(), [{ op: "node.add", node: node("bad", "rack", { capacityU }) }]).ok).toBe(
      false,
    );
});
it("hard rule 10 U-07: validateFinal sees slot violations even when a raw placement or edge triggers it", () => {
  const invalid = scene([
    node("rack", "rack"),
    node("a", "equipment", { rackId: "rack", startU: 1, heightU: 2 }),
    node("b", "equipment", { rackId: "rack", startU: 2, heightU: 2 }),
  ]);
  expect(run(invalid, [{ op: "node.place", id: "rack", parentId: null, order: "m" }]).ok).toBe(
    false,
  );
  const edgeResult = run(invalid, [
    {
      op: "edge.put",
      id: "e",
      type: "blanco.rack.link",
      v: 1,
      order: "h",
      a: { kind: "point", x: 0, y: 0 },
      b: { kind: "point", x: 10, y: 10 },
      props: {},
    },
  ]);
  expect(!edgeResult.ok && edgeResult.problem.message).toContain("Rack units conflict");
});
it("hard rule 11 U-07: mount, remount and unassign preserve unknown props, photos and annotations", () => {
  const original = node("a", "equipment", {
    vendor: { flag: ["opaque"] },
    photos: { photo1: { assetId: "image1" } },
    annotations: { note1: { text: "inspect" } },
  });
  let s = value(run(scene([node("rack", "rack"), original]), [mount()])).applied.scene;
  s = value(run(s, [mount("a", 2, 2, "both")])).applied.scene;
  s = value(
    run(s, [
      { op: "domain.run", command: "blanco.rack.mount", input: { equipmentId: "a", rackId: null } },
    ]),
  ).applied.scene;
  const n = s.nodes.find((n) => n.id === "a")!;
  expect(n.props["rackId"]).toBeNull();
  expect(n.props["startU"]).toBeNull();
  for (const key of ["vendor", "photos", "annotations"])
    expect(n.props[key]).toEqual(original.props[key]);
  expect(n.pose).toEqual(original.pose);
});
it("U-07 arch p21: strict command schema and missing or wrong-type targets reject", () => {
  for (const input of [
    { equipmentId: "missing", rackId: null },
    { equipmentId: "rack", rackId: null },
    { equipmentId: "a", rackId: "missing", startU: 1, heightU: 1, face: "front" },
    { equipmentId: "a", rackId: null, startU: 1 },
    { equipmentId: "a", rackId: "rack", startU: 1, heightU: 1, face: "side" },
  ])
    expect(run(scene(), [{ op: "domain.run", command: "blanco.rack.mount", input }]).ok).toBe(
      false,
    );
});
it("hard rule 5 U-07: object definitions use stable metadata keys and stable attachment ports", () => {
  expect(RACK_MANIFEST.shapeTypes).toHaveLength(3);
  for (const shape of rackShapes) {
    const n = node("n", shape.type.split(".").at(-1));
    expect(shape.validate(n)).toEqual([]);
    expect(shape.geometry.ports(n).map((p) => p.id)).toEqual(["center"]);
    expect(shape.geometry.bounds(n).x).toBe(0);
  }
  expect(
    run(scene(), [
      { op: "node.add", node: node("bad", "equipment", { photos: [{ assetId: "a" }] }) },
    ]).ok,
  ).toBe(false);
  expect(
    createRackRules().onTargetRemoved(
      {
        id: "e",
        type: "blanco.rack.link",
        v: 1,
        order: "h",
        props: {},
        texts: {},
        a: { kind: "point", x: 0, y: 0 },
        b: { kind: "point", x: 1, y: 1 },
      },
      "a",
    ),
  ).toBe("free-endpoint");
});
it("U-07 arch p21: malformed JSON face values cannot impersonate a face token", () => {
  const input = { equipmentId: "a", rackId: "rack", startU: 1, heightU: 1, face: ["front"] };
  expect(run(scene(), [{ op: "domain.run", command: "blanco.rack.mount", input }]).ok).toBe(false);
  const invalid = node("a", "equipment", { face: ["front"] });
  expect(rackShapes.find((s) => s.type === invalid.type)!.validate(invalid).length).toBeGreaterThan(
    0,
  );
});
it("U-07 product p20: utilization merges partial ranges and does not allocate per U", () => {
  let s = scene([
    node("rack", "rack", { capacityU: Number.MAX_SAFE_INTEGER }),
    node("a"),
    node("b"),
  ]);
  s = value(run(s, [mount("a", 1, Number.MAX_SAFE_INTEGER), mount("b", 1, 1, "rear")])).applied
    .scene;
  expect(rackUtilization(s, "rack")).toEqual({
    capacityU: Number.MAX_SAFE_INTEGER,
    usedU: Number.MAX_SAFE_INTEGER,
    percent: 100,
  });
  s = value(run(scene(), [mount("a", 1, 10), mount("b", 5, 15, "rear")])).applied.scene;
  expect(rackUtilization(s, "rack")?.usedU).toBe(19);
  expect(rackUtilization(scene(), "missing")).toBeNull();
});
it("hard rule 10 U-07: permission and locks reject mounting without mutating input", () => {
  const s = scene([node("rack", "rack"), { ...node("a"), locked: true }]);
  expect(run(s, [mount()]).ok).toBe(false);
  expect(
    createRackRules().authorizeAndExpand(
      { scene: scene(), actorId: "viewer", role: "viewer", now: 0, readPrivate: () => undefined },
      "blanco.rack.mount",
      { equipmentId: "a", rackId: null },
    ).ok,
  ).toBe(false);
});

it.each(["viewer", "commenter"] as const)(
  "arch p11: denies %s before dispatching plugin commands",
  (role) => {
    const rules = createRackRules();
    const context = { scene: scene([]), actorId: "u", role, now: 0, readPrivate: () => undefined };
    for (const command of ["blanco.rack.unknown", "blanco.rack.mount"]) {
      expect(rules.authorizeAndExpand(context, command, null), command).toMatchObject({
        ok: false,
        problem: { code: "PERMISSION_DENIED", retryable: false },
      });
    }
  },
);
