import { expect, it } from "vitest";
import {
  canonicalJson,
  validateScene,
  type JsonValue,
  type Op,
  type Scene,
  type SceneEdge,
  type SceneNode,
} from "@blanco/model";
import { coreRules, coreShapes, createRuleSet, migrateScene, runTransaction } from "@blanco/rules";
import {
  TABLE_COMMANDS,
  createTableRules,
  fieldPortId,
  tableEntity,
  tableEntityV2,
  tableFields,
} from "./index";

function table(id: string): SceneNode {
  return {
    ...tableEntity.defaults(),
    id,
    type: "table.entity",
    v: 1,
    parentId: null,
    order: id,
    assetIds: [],
  };
}

function board(): Scene {
  return {
    format: "blanco",
    version: 1,
    id: "tables",
    title: "Tables",
    nodes: [table("a"), table("b")],
    edges: [],
    assets: [],
  };
}

function ruleSet(shape = tableEntity) {
  const rules = createRuleSet({
    shapes: [...coreShapes, shape],
    rules: [coreRules, createTableRules()],
  });
  if (!rules.ok) throw new Error(rules.problem.message);
  return rules.value;
}

function transact(scene: Scene, ops: readonly Op[]) {
  return runTransaction(ruleSet(), {
    context: { scene, actorId: "owner", role: "owner", now: 0, readPrivate: () => undefined },
    ops,
    env: { requestId: "tables" },
  });
}

function change(scene: Scene, ops: readonly Op[]): Scene {
  const result = transact(scene, ops);
  if (!result.ok) throw new Error(result.problem.message);
  return result.value.applied.scene;
}

function field(command: string, input: JsonValue): Op {
  return { op: "domain.run", command, input };
}

function add(scene: Scene, nodeId: string, partId: string, name = partId): Scene {
  return change(scene, [
    field(TABLE_COMMANDS.add, { nodeId, partId, name, type: "uuid", key: true }),
  ]);
}

function entity(scene: Scene, id: string): SceneNode {
  const node = scene.nodes.find((node) => node.id === id);
  if (!node) throw new Error(`Missing table ${id}`);
  return node;
}

it("P-01: the defaults validate and malformed fields are rejected", () => {
  const empty = table("a");
  expect(tableEntity.validate(empty)).toEqual([]);
  const malformed = {
    ...empty,
    props: { fields: { f: { partId: "another", name: "", type: "text", key: false, order: "h" } } },
  };
  expect(tableEntity.validate(malformed)).not.toEqual([]);
  expect(tableEntity.accessibleName({ ...empty, texts: { title: "Orders" } })).toBe("Orders");
});

it("A-06: migration adds a v2 field attribute and a throwing migration leaves the original readable", () => {
  const original = add(add(board(), "a", "customer-id"), "b", "order-id");
  const before = canonicalJson(original);
  const ports = tableEntity.geometry.ports(entity(original, "a"));
  const migrated = migrateScene(original, ruleSet(tableEntityV2));
  if (!migrated.ok) throw new Error(migrated.problem.message);
  expect(migrated.value.migrated).toEqual(["a", "b"]);
  const node = entity(migrated.value.scene, "a");
  expect(node.v).toBe(2);
  expect(tableFields(node)[0]).toMatchObject({ partId: "customer-id", nullable: false });
  expect(tableEntityV2.geometry.ports(node)).toEqual(ports);

  const broken = ruleSet({
    ...tableEntityV2,
    migrateOne(record, from) {
      if (record.id === "b") throw new Error("Reference migration failed");
      return tableEntityV2.migrateOne(record, from);
    },
  });
  expect(() => migrateScene(original, broken)).toThrow("Reference migration failed");
  expect(canonicalJson(original)).toBe(before);
  expect(validateScene(original)).toEqual([]);
});

it("arch p10: connected ports keep the same part IDs after rename and reorder", () => {
  let scene = add(add(add(board(), "a", "original"), "a", "later"), "b", "foreign");
  const old = tableEntity.geometry.ports(entity(scene, "a"));
  const edge = {
    op: "edge.put",
    id: "fk",
    type: "core.connector",
    v: 1,
    order: "k",
    props: {},
    texts: {},
    a: {
      kind: "bound",
      target: "a",
      portId: fieldPortId("later", "right"),
      fallback: { x: 0, y: 0 },
    },
    b: {
      kind: "bound",
      target: "b",
      portId: fieldPortId("foreign", "left"),
      fallback: { x: 0, y: 0 },
    },
  } as const;
  scene = change(scene, [edge]);
  const attached = scene.edges[0];
  scene = change(scene, [
    field(TABLE_COMMANDS.rename, { nodeId: "a", partId: "later", name: "customer_id" }),
  ]);
  scene = change(scene, [
    field(TABLE_COMMANDS.move, { nodeId: "a", partId: "later", direction: "up" }),
  ]);
  expect(scene.edges).toEqual([attached]);
  expect(tableFields(entity(scene, "a")).map(({ partId, name }) => [partId, name])).toEqual([
    ["later", "customer_id"],
    ["original", "original"],
  ]);
  const ports = tableEntity.geometry.ports(entity(scene, "a"));
  expect(ports.map(({ id }) => id).sort()).toEqual(old.map(({ id }) => id).sort());
  expect(ports.find(({ id }) => id === edge.a.portId)?.partId).toBe("later");
  expect(ports.find(({ id }) => id === edge.a.portId)?.at.y).toBeLessThan(
    old.find(({ id }) => id === edge.a.portId)?.at.y ?? 0,
  );
  expect(
    transact(scene, [field(TABLE_COMMANDS.remove, { nodeId: "a", partId: "later" })]),
  ).toMatchObject({
    ok: false,
    problem: { code: "RULE_VIOLATION", message: "Remove the connected relationships first" },
  });
  expect(
    transact(scene, [{ op: "field.unset", target: "node", id: "a", path: ["fields", "later"] }]),
  ).toMatchObject({
    ok: false,
    problem: { message: "A relationship targets a removed table field" },
  });
  scene = change(scene, [
    { op: "edge.remove", id: edge.id },
    field(TABLE_COMMANDS.remove, { nodeId: "a", partId: "later" }),
  ]);
  expect(transact(scene, [edge])).toMatchObject({ ok: false, problem: { code: "VALIDATION" } });
});

it("hard rule 10: duplicate names are rejected through both commands and raw operations", () => {
  const scene = add(add(board(), "a", "one"), "a", "two");
  expect(
    transact(scene, [field(TABLE_COMMANDS.rename, { nodeId: "a", partId: "two", name: "one" })]),
  ).toMatchObject({
    ok: false,
    problem: { message: "Field name one already exists" },
  });
  expect(
    transact(scene, [
      {
        op: "field.set",
        target: "node",
        id: "a",
        path: ["fields", "two", "name"],
        value: "one",
      },
    ]),
  ).toMatchObject({
    ok: false,
    problem: { code: "VALIDATION", message: "Field name one already exists" },
  });
  expect(
    createTableRules().authorizeAndExpand(
      { scene, actorId: "viewer", role: "viewer", now: 0, readPrivate: () => undefined },
      TABLE_COMMANDS.remove,
      { nodeId: "a", partId: "two" },
    ),
  ).toMatchObject({ ok: false, problem: { code: "PERMISSION_DENIED" } });
});

it("P-05: removing the plugin blocks writes to tables while preserving loaded records", () => {
  const scene = add(board(), "a", "example");
  const onlyCore = createRuleSet({ shapes: coreShapes, rules: [coreRules] });
  if (!onlyCore.ok) throw new Error(onlyCore.problem.message);
  const attempt = (ops: readonly Op[]) =>
    runTransaction(onlyCore.value, {
      context: { scene, actorId: "owner", role: "owner", now: 0, readPrivate: () => undefined },
      env: { requestId: "tables" },
      ops,
    });
  const before = canonicalJson(scene);
  const problems = [
    attempt([{ op: "node.add", node: table("c") }]),
    attempt([{ op: "field.unset", target: "node", id: "a", path: ["fields", "example"] }]),
    attempt([field(TABLE_COMMANDS.remove, { nodeId: "a", partId: "example" })]),
  ];
  for (const result of problems) expect(result.ok).toBe(false);
  expect(canonicalJson(scene)).toBe(before);
});

it("TASK54-01, P-05: a known table can be edited beside an unknown table node", () => {
  const unknown = {
    ...table("widget"),
    type: "table.widget",
    v: 8,
    props: { payload: { nesting: [1, "原文", null] } },
    texts: { label: "Future widget" },
  };
  const base = board();
  const scene = { ...base, nodes: [...base.nodes, unknown] };
  expect(validateScene(scene)).toEqual([]);

  const edited = add(scene, "a", "first");

  expect(tableFields(entity(edited, "a")).map(({ partId }) => partId)).toEqual(["first"]);
  expect(entity(edited, unknown.id)).toEqual(unknown);
  expect(validateScene(edited)).toEqual([]);
});

it("TASK54-01, P-05: a known table can be edited beside an unknown table edge", () => {
  const base = add(board(), "a", "anchor");
  const unknown: SceneEdge = {
    id: "future",
    type: "table.futureLink",
    v: 9,
    order: "k",
    props: { payload: { nesting: [true, "原文"] } },
    texts: { label: "Future relationship" },
    a: {
      kind: "bound",
      target: "a",
      portId: fieldPortId("anchor", "right"),
      fallback: { x: 10, y: 50 },
    },
    b: { kind: "point", x: 20, y: 60 },
  };
  const scene = { ...base, edges: [unknown] };
  expect(validateScene(scene)).toEqual([]);

  const edited = add(scene, "a", "second");

  expect(tableFields(entity(edited, "a")).map(({ partId }) => partId)).toEqual([
    "anchor",
    "second",
  ]);
  expect(edited.edges).toEqual([unknown]);
  expect(
    transact(edited, [{ op: "edge.put", ...unknown, type: "core.connector", v: 1 }]),
  ).toMatchObject({ ok: false, problem: { message: "Unsupported table type change" } });
});

it("hard rule 10: the table namespace cannot be used to invent or retype an edge", () => {
  const base = board();
  const edge = {
    op: "edge.put",
    id: "edge",
    type: "core.connector",
    v: 1,
    order: "k",
    props: {},
    texts: {},
    a: { kind: "point", x: 0, y: 0 },
    b: { kind: "point", x: 10, y: 50 },
  } as const;
  expect(transact(base, [{ ...edge, type: "table.fake" }])).toMatchObject({
    ok: false,
    problem: { message: "Unsupported table type change" },
  });
  const withEdge = change(base, [edge]);
  expect(transact(withEdge, [{ ...edge, type: "table.fake" }])).toMatchObject({
    ok: false,
    problem: { message: "Unsupported table type change" },
  });
});
