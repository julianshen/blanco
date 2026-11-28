import { expect, it } from "vitest";
import { applyOps } from "./apply";
import type { ApplyEnv, Applied } from "./apply";
import type { Op, ProblemCode } from "./wire";
import type { Scene } from "./scene";
import { canonicalJson } from "./digest";
import { sha256Utf8 } from "./sha256";
import { asset, edge, node, scene } from "./test-fixtures";

function run(input: Scene, ops: readonly Op[], options: Partial<ApplyEnv> = {}): Applied {
  const result = applyOps(input, ops, { requestId: "req", ...options });
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}
// R-24 equivalence is local to inverse assertions; canonical serialization stays lossless.
function normalized(input: Scene): Scene {
  const texts = (values: Readonly<Record<string, string>>): Readonly<Record<string, string>> =>
    Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ""));
  return {
    ...input,
    nodes: input.nodes.map((n) => {
      const { locked, ...rest } = n;
      return { ...rest, ...(locked ? { locked } : {}), texts: texts(n.texts) };
    }),
    edges: input.edges.map((e) => ({ ...e, texts: texts(e.texts) })),
  };
}
function rejects(
  input: Scene,
  ops: readonly Op[],
  code: ProblemCode,
  id: string,
  options: Partial<ApplyEnv> = {},
): void {
  const result = applyOps(input, ops, { requestId: "req", ...options });
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected rejection");
  expect(result.problem.code).toBe(code);
  expect(result.problem.requestId).toBe("req");
  expect(result.problem.retryable).toBe(false);
  expect(result.problem.affected).toEqual([id]);
}

it("R-24: ordered application is atomic and names the failing third object", () => {
  const original = scene({ nodes: [node("n")] });
  const copy: unknown = JSON.parse(JSON.stringify(original));
  rejects(
    original,
    [
      { op: "field.set", target: "node", id: "n", path: ["new"], value: 1 },
      { op: "node.add", node: node("child", { parentId: "n" }) },
      { op: "node.place", id: "missing", parentId: null, order: "h" },
    ],
    "NOT_FOUND",
    "missing",
  );
  expect(original).toEqual(copy);
  const applied = run(original, [
    { op: "node.add", node: node("child", { parentId: "n" }) },
    { op: "field.set", target: "node", id: "child", path: ["new"], value: 2 },
  ]);
  expect(applied.scene.nodes.find((n) => n.id === "child")?.props["new"]).toBe(2);
});

it("R-24: limits admit 100, reject 101 and honor the rebalance override", () => {
  const input = scene({ nodes: [node("n")] });
  const op: Op = { op: "field.unset", target: "node", id: "n", path: ["absent"] };
  expect(run(input, Array<Op>(100).fill(op)).affected).toEqual(["n"]);
  rejects(input, Array<Op>(101).fill(op), "TOO_LARGE", "n");
  expect(run(input, Array<Op>(101).fill(op), { maxOps: 1000 }).affected).toEqual(["n"]);
});

it("R-24: malformed, unexpanded and occupied ids use VALIDATION, not ID_REUSE", () => {
  const input = scene({ nodes: [node("n")], edges: [edge("e")] });
  rejects(input, [{ op: "node.add", node: node("e") }], "VALIDATION", "e");
  rejects(input, [{ op: "edge.put", ...edge("n") }], "VALIDATION", "n");
  rejects(
    input,
    [{ op: "field.set", target: "node", id: "n", path: [], value: 1 }],
    "VALIDATION",
    "n",
  );
  rejects(input, [{ op: "node.place", id: "n", parentId: null, order: "BAD" }], "VALIDATION", "n");
  for (const op of [
    { op: "domain.run", command: "demo.run", input: {} },
    { op: "history.undo", txnId: "t" },
    { op: "history.redo", txnId: "t" },
  ] satisfies Op[]) {
    const result = applyOps(input, [op], { requestId: "req" });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected rejection");
    expect(result.problem.code).toBe("VALIDATION");
    expect(result.problem.retryable).toBe(false);
    expect(result.problem.message).toContain("expanded");
  }
});

it("arch p15 C-05: missing during a call differs from external tombstones", () => {
  const place: Op = { op: "node.place", id: "n", parentId: null, order: "h" };
  rejects(scene({ nodes: [node("n")] }), [{ op: "node.remove", id: "n" }, place], "NOT_FOUND", "n");
  rejects(scene(), [place], "DELETED", "n", { isTombstoned: (id) => id === "n" });
  rejects(scene(), [{ op: "node.add", node: node("n") }], "DELETED", "n", {
    isTombstoned: (id) => id === "n",
  });
  rejects(
    scene(),
    [{ op: "node.add", node: node("child", { parentId: "gone" }) }],
    "DELETED",
    "child",
    { isTombstoned: (id) => id === "gone" },
  );
  rejects(
    scene(),
    [{ op: "node.add", node: node("child", { parentId: "missing" }) }],
    "NOT_FOUND",
    "child",
  );
});

it("R-24: placement validates parents and cycles while ignoring between", () => {
  const input = scene({ nodes: [node("p"), node("c", { parentId: "p" })] });
  rejects(input, [{ op: "node.place", id: "p", parentId: "c", order: "h" }], "RULE_VIOLATION", "p");
  rejects(input, [{ op: "node.place", id: "p", parentId: "p", order: "h" }], "RULE_VIOLATION", "p");
  rejects(
    input,
    [{ op: "node.place", id: "c", parentId: "missing", order: "h" }],
    "NOT_FOUND",
    "c",
  );
  const pose = { x: 3, y: 4, w: 10, h: 20, r: 0.4 };
  const out = run(input, [
    {
      op: "node.place",
      id: "c",
      parentId: null,
      order: "a",
      pose,
      between: { after: "unknown", before: "other" },
    },
  ]);
  expect(out.scene.nodes.find((n) => n.id === "c")).toEqual({
    ...input.nodes[1],
    parentId: null,
    order: "a",
    pose,
  });
});

it("R-24: locks block node mutation and child creation, while allowing unlock and edge references", () => {
  const input = scene({ nodes: [node("n", { locked: true })], assets: [asset("img")] });
  const mutations: Op[] = [
    { op: "node.place", id: "n", parentId: null, order: "a" },
    { op: "node.remove", id: "n" },
    { op: "node.assets", id: "n", assetIds: ["img"] },
    { op: "field.set", id: "n", target: "node", path: ["x"], value: 1 },
    { op: "field.unset", id: "n", target: "node", path: ["x"] },
    {
      op: "text.replaceIf",
      at: { nodeId: "n", field: "title" },
      expectedHash: sha256Utf8("Walking time"),
      text: "new",
    },
    { op: "text.edit", at: { nodeId: "n", field: "title" }, engine: "yjs-v1", base: "", data: "" },
  ];
  for (const op of mutations) rejects(input, [op], "RULE_VIOLATION", "n");
  expect(
    run(input, [{ op: "node.lock", id: "n", locked: false }]).scene.nodes[0]?.locked,
  ).toBeUndefined();
  rejects(input, [{ op: "node.add", node: node("c", { parentId: "n" }) }], "RULE_VIOLATION", "c");
  expect(
    run(input, [
      {
        op: "edge.put",
        ...edge("e", {
          a: { kind: "bound", target: "n", portId: "unknown", fallback: { x: 0, y: 0 } },
        }),
      },
    ]).affected,
  ).toEqual(["e"]);
});

it("R-24: a locked section protects descendants and rejects new or incoming children", () => {
  const input = scene({
    nodes: [
      node("section", { type: "core.section", locked: true }),
      node("group", { parentId: "section" }),
      node("child", { parentId: "group" }),
      node("outside"),
    ],
    assets: [asset("img")],
  });
  const writes: Op[] = [
    { op: "node.place", id: "child", parentId: "group", order: "z" },
    { op: "node.place", id: "child", parentId: null, order: "a" },
    { op: "node.remove", id: "child" },
    { op: "node.assets", id: "child", assetIds: ["img"] },
    { op: "field.set", target: "node", id: "child", path: ["rank"], value: 1 },
    { op: "field.unset", target: "node", id: "child", path: ["rank"] },
    {
      op: "text.replaceIf",
      at: { nodeId: "child", partId: "part", field: "title" },
      expectedHash: sha256Utf8(""),
      text: "new",
    },
    {
      op: "text.edit",
      at: { nodeId: "child", field: "title" },
      engine: "yjs-v1",
      base: "",
      data: "",
    },
  ];
  for (const write of writes) rejects(input, [write], "RULE_VIOLATION", "child");
  rejects(
    input,
    [{ op: "node.add", node: node("new", { parentId: "child" }) }],
    "RULE_VIOLATION",
    "new",
  );
  rejects(
    input,
    [{ op: "node.place", id: "outside", parentId: "group", order: "a" }],
    "RULE_VIOLATION",
    "outside",
  );
  rejects(
    input,
    [{ op: "node.place", id: "outside", parentId: "section", order: "a" }],
    "RULE_VIOLATION",
    "outside",
  );

  const lockedChild = run(input, [{ op: "node.lock", id: "child", locked: true }]);
  expect(lockedChild.scene.nodes.find(({ id }) => id === "child")?.locked).toBe(true);
  rejects(
    lockedChild.scene,
    [
      { op: "node.lock", id: "child", locked: false },
      { op: "node.remove", id: "child" },
    ],
    "RULE_VIOLATION",
    "child",
  );
});

it("R-24: lock inheritance reads each operation's current scene and preserves inverse replay", () => {
  const unlocked = scene({
    nodes: [node("section"), node("child", { parentId: "section" }), node("outside")],
  });
  const locked = run(unlocked, [{ op: "node.lock", id: "section", locked: true }]).scene;
  rejects(
    unlocked,
    [
      { op: "node.lock", id: "section", locked: true },
      { op: "node.place", id: "child", parentId: null, order: "a" },
    ],
    "RULE_VIOLATION",
    "child",
  );
  const modified = run(locked, [
    { op: "node.lock", id: "section", locked: false },
    { op: "node.place", id: "outside", parentId: "section", order: "z" },
    { op: "node.add", node: node("new", { parentId: "section", locked: true }) },
    { op: "field.set", target: "node", id: "child", path: ["rank"], value: 1 },
    { op: "node.lock", id: "section", locked: true },
  ]);
  expect(modified.scene.nodes.find(({ id }) => id === "outside")?.parentId).toBe("section");
  expect(canonicalJson(run(modified.scene, modified.inverse).scene)).toBe(canonicalJson(locked));
});

it("R-24: deletion requires children and bound edges to be removed first", () => {
  const bound = edge("e", {
    a: { kind: "bound", target: "p", portId: "p", fallback: { x: 1, y: 2 } },
  });
  rejects(
    scene({ nodes: [node("p"), node("c", { parentId: "p" })] }),
    [{ op: "node.remove", id: "p" }],
    "VALIDATION",
    "p",
  );
  rejects(
    scene({ nodes: [node("p")], edges: [bound] }),
    [{ op: "node.remove", id: "p" }],
    "VALIDATION",
    "p",
  );
  const input = scene({ nodes: [node("p"), node("c", { parentId: "p" })], edges: [bound] });
  const out = run(input, [
    { op: "edge.remove", id: "e" },
    { op: "node.remove", id: "c" },
    { op: "node.remove", id: "p" },
  ]);
  expect(out.removed).toEqual(["e", "c", "p"]);
  expect(canonicalJson(run(out.scene, out.inverse).scene)).toBe(canonicalJson(input));
});

it("R-24: edge upsert retains current texts and validates targets", () => {
  const input = scene({ nodes: [node("n")] });
  const original = edge("e", { texts: { label: "old" } });
  const out = run(input, [
    { op: "edge.put", ...original },
    { op: "edge.put", ...original, texts: { label: "ignored" }, props: { route: "curve" } },
  ]);
  expect(out.scene.edges[0]?.texts).toEqual({ label: "old" });
  expect(out.scene.edges[0]?.props).toEqual({ route: "curve" });
  expect(out.affected).toEqual(["e"]);
  rejects(
    input,
    [
      {
        op: "edge.put",
        ...edge("bad", {
          b: { kind: "bound", target: "missing", portId: "p", fallback: { x: 0, y: 0 } },
        }),
      },
    ],
    "NOT_FOUND",
    "bad",
  );
});

it("R-24: assets require known metadata and attach has no inverse", () => {
  const input = scene({ nodes: [node("n")] });
  rejects(input, [{ op: "node.assets", id: "n", assetIds: ["lost"] }], "NOT_FOUND", "n");
  rejects(input, [{ op: "asset.attach", assetId: "lost" }], "NOT_FOUND", "lost");
  const out = run(
    input,
    [
      { op: "asset.attach", assetId: "img" },
      { op: "node.assets", id: "n", assetIds: ["img"] },
    ],
    { assetInfo: asset },
  );
  expect(out.scene.assets).toEqual([asset("img")]);
  expect(out.inverse).toEqual([{ op: "node.assets", id: "n", assetIds: [] }]);
  expect(run(out.scene, [{ op: "asset.attach", assetId: "img" }]).scene.assets).toHaveLength(1);
});

it("R-24: field paths traverse objects only, create parents and undo without residue", () => {
  const input = scene({ nodes: [node("n", { props: { scalar: 1, list: [] } })] });
  for (const key of ["scalar", "list"])
    for (const op of ["field.set", "field.unset"] as const) {
      const operation: Op =
        op === "field.set"
          ? { op, target: "node", id: "n", path: [key, "child"], value: 1 }
          : { op, target: "node", id: "n", path: [key, "child"] };
      rejects(input, [operation], "VALIDATION", "n");
    }
  const out = run(input, [
    { op: "field.set", target: "node", id: "n", path: ["new", "nested", "x"], value: 7 },
    { op: "field.unset", target: "node", id: "n", path: ["absent", "x"] },
  ]);
  expect(out.affected).toEqual(["n"]);
  expect(out.scene.nodes[0]?.props["new"]).toEqual({ nested: { x: 7 } });
  expect(canonicalJson(run(out.scene, out.inverse).scene)).toBe(canonicalJson(input));
});

it("R-24: text hash conflicts, missing keys, parts, edges and injected text engines", () => {
  const input = scene({ nodes: [node("n")], edges: [edge("e", { texts: { label: "edge" } })] });
  rejects(
    input,
    [
      {
        op: "text.replaceIf",
        at: { nodeId: "n", field: "title" },
        expectedHash: sha256Utf8("wrong"),
        text: "new",
      },
    ],
    "CONFLICT",
    "n",
  );
  const edit: Op = {
    op: "text.edit",
    at: { nodeId: "n", field: "title" },
    engine: "yjs-v1",
    base: "base",
    data: "data",
  };
  rejects(input, [edit], "VALIDATION", "n");
  const out = run(
    input,
    [
      {
        op: "text.replaceIf",
        at: { nodeId: "n", partId: "p", field: "label" },
        expectedHash: sha256Utf8(""),
        text: "part",
      },
      {
        op: "text.replaceIf",
        at: { edgeId: "e", field: "label" },
        expectedHash: sha256Utf8("edge"),
        text: "changed",
      },
      edit,
    ],
    { textEngine: (current) => ({ ok: true, value: current + "!" }) },
  );
  expect(out.scene.nodes[0]?.texts).toEqual({ title: "Walking time!", "p/label": "part" });
  expect(out.scene.edges[0]?.texts).toEqual({ label: "changed" });
});

it("hard rule 11: unknown plugin payloads and dangerous property names stay inert", () => {
  const input = scene({
    nodes: [node("n", { type: "unknown.plugin", props: { unknown: { keep: [3, 2, 1] } } })],
  });
  const before: unknown = JSON.parse(JSON.stringify(input));
  const out = run(input, [
    { op: "field.set", target: "node", id: "n", path: ["__proto__", "polluted"], value: true },
  ]);
  expect("polluted" in {}).toBe(false);
  expect(out.scene.nodes[0]?.props["unknown"]).toEqual({ keep: [3, 2, 1] });
  expect(input).toEqual(before);
  expect(canonicalJson(run(out.scene, out.inverse).scene)).toBe(canonicalJson(input));
});

it("R-24: direct inverses restore absent defaults without touching connected objects", () => {
  const input = scene({
    nodes: [node("p"), node("c", { parentId: "p", locked: true })],
    edges: [
      edge("e", { a: { kind: "bound", target: "p", portId: "p", fallback: { x: 0, y: 0 } } }),
    ],
  });
  for (const op of [
    { op: "node.lock", id: "p", locked: true },
    {
      op: "text.replaceIf",
      at: { nodeId: "p", field: "new" },
      expectedHash: sha256Utf8(""),
      text: "created",
    },
  ] satisfies Op[]) {
    const applied = run(input, [op]);
    expect(applied.inverse).toHaveLength(1);
    const restored = run(applied.scene, applied.inverse, { maxOps: 2 });
    expect(restored.affected).toEqual(["p"]);
    expect(canonicalJson(restored.scene)).toBe(canonicalJson(input));
    expect(restored.removed).toEqual([]);
  }
});

it("R-24: 500 seeded transactions of 1–10 operations satisfy the inverse property", () => {
  let seed = 93173;
  const seen = new Set<string>();
  const lengths = new Set<number>();
  const random = (max: number): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % max;
  };
  for (let trial = 0; trial < 500; trial++) {
    const input = scene({
      nodes: [
        node("n", {
          type: "unknown.plugin",
          ...(trial % 2 === 0 ? {} : { locked: false }),
          props: { opaque: { keep: [1, true, null] } },
        }),
        node("parent"),
        node("spare"),
      ],
      edges: [edge("e", { texts: { label: "before" } }), edge("spare-edge")],
      assets: [asset("img")],
    });
    const ops: Op[] = [];
    const count = 1 + random(10);
    const currentTexts: Record<string, string> = { title: "Walking time" };
    let spareNode = true,
      spareEdge = true;
    for (let i = 0; i < count; i++) {
      switch (random(12)) {
        case 0:
          ops.push({
            op: "field.set",
            target: "node",
            id: "n",
            path: ["new", String(random(4))],
            value: random(100),
          });
          break;
        case 1:
          ops.push({
            op: "field.unset",
            target: "node",
            id: "n",
            path: ["new", String(random(4))],
          });
          break;
        case 2:
          ops.push({
            op: "node.place",
            id: "n",
            parentId: random(2) ? "parent" : null,
            order: random(2) ? "a" : "z",
          });
          break;
        case 3:
          ops.push({ op: "node.assets", id: "n", assetIds: random(2) ? ["img"] : [] });
          break;
        case 4:
          ops.push({ op: "edge.put", ...edge("e"), props: { value: random(9) } });
          break;
        case 5:
          ops.push({
            op: "field.set",
            target: "edge",
            id: "e",
            path: ["other"],
            value: random(99),
          });
          break;
        case 6:
          ops.push({ op: "node.lock", id: "n", locked: false });
          break;
        case 7:
          ops.push({
            op: "node.add",
            node: node(`new-${String(i)}`, { parentId: "parent", locked: random(2) === 1 }),
          });
          break;
        case 8:
          ops.push({
            op: "edge.put",
            ...edge(`new-edge-${String(i)}`, { texts: { label: "new" } }),
          });
          break;
        case 9: {
          const next = random(3) ? `text-${String(random(100))}` : "";
          const field = random(2) ? "title" : "extra";
          ops.push({
            op: "text.replaceIf",
            at: { nodeId: "n", field },
            expectedHash: sha256Utf8(currentTexts[field] ?? ""),
            text: next,
          });
          currentTexts[field] = next;
          break;
        }
        case 10:
          ops.push(
            spareNode
              ? { op: "node.remove", id: "spare" }
              : { op: "field.unset", target: "node", id: "n", path: ["absent"] },
          );
          spareNode = false;
          break;
        case 11:
          ops.push(
            spareEdge
              ? { op: "edge.remove", id: "spare-edge" }
              : { op: "field.unset", target: "edge", id: "e", path: ["absent"] },
          );
          spareEdge = false;
          break;
      }
    }
    const before: unknown = JSON.parse(JSON.stringify(input));
    lengths.add(ops.length);
    for (const op of ops) seen.add(op.op);
    const applied = run(input, ops, { maxOps: 10 });
    expect(applied.inverse.length).toBeLessThanOrEqual(2 * ops.length);
    expect(input).toEqual(before);
    expect(applied.scene.nodes.find((n) => n.id === "n")?.props["opaque"]).toEqual({
      keep: [1, true, null],
    });
    expect(
      canonicalJson(normalized(run(applied.scene, applied.inverse, { maxOps: 20 }).scene)),
    ).toBe(canonicalJson(normalized(input)));
  }
  expect([...lengths].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect([...seen].sort()).toEqual([
    "edge.put",
    "edge.remove",
    "field.set",
    "field.unset",
    "node.add",
    "node.assets",
    "node.lock",
    "node.place",
    "node.remove",
    "text.replaceIf",
  ]);
});

it("R-24: missing edges and tombstoned bound targets use exact problem codes", () => {
  rejects(scene(), [{ op: "edge.remove", id: "missing" }], "NOT_FOUND", "missing");
  rejects(
    scene(),
    [
      {
        op: "edge.put",
        ...edge("e", {
          a: { kind: "bound", target: "gone", portId: "p", fallback: { x: 0, y: 0 } },
        }),
      },
    ],
    "DELETED",
    "e",
    { isTombstoned: (id) => id === "gone" },
  );
});

it("R-24: absent edge labels round trip and injected failures leave no partial scene", () => {
  const input = scene({ nodes: [node("n")], edges: [edge("e")] });
  const text: Op = {
    op: "text.replaceIf",
    at: { edgeId: "e", field: "label" },
    expectedHash: sha256Utf8(""),
    text: "new",
  };
  const applied = run(input, [text]);
  expect(canonicalJson(normalized(run(applied.scene, applied.inverse, { maxOps: 20 }).scene))).toBe(
    canonicalJson(normalized(input)),
  );
  const before: unknown = JSON.parse(JSON.stringify(input));
  rejects(
    input,
    [
      text,
      {
        op: "text.edit",
        at: { nodeId: "n", field: "title" },
        engine: "yjs-v1",
        base: "",
        data: "",
      },
    ],
    "CONFLICT",
    "n",
    {
      textEngine: () => ({
        ok: false,
        problem: {
          code: "CONFLICT",
          requestId: "engine",
          retryable: false,
          message: "engine rejected",
        },
      }),
    },
  );
  expect(input).toEqual(before);
});

it("R-24: malformed runtime payloads do not throw or leak partial results", () => {
  const malformed = [
    null,
    { op: "not.an.operation", id: "n" },
    { op: "field.set", target: "node", id: "n", path: ["x"], value: NaN },
  ];
  for (const op of malformed) {
    const result = applyOps(scene({ nodes: [node("n")] }), [op] as unknown as Op[], {
      requestId: "req",
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected rejection");
    expect(result.problem.code).toBe("VALIDATION");
    expect(result.problem.retryable).toBe(false);
  }
});

it("R-24: imported defaults survive unrelated operations and disappear only when touched", () => {
  const input = scene({
    nodes: [node("n", { locked: false, texts: { title: "", "p/label": "", keep: "" } })],
    edges: [edge("e", { texts: { label: "", keep: "" } })],
  });
  const unrelated = run(input, [
    { op: "field.set", target: "node", id: "n", path: ["x"], value: 1 },
    { op: "edge.put", ...edge("e") },
  ]);
  expect(unrelated.scene.nodes[0]?.locked).toBe(false);
  expect(unrelated.scene.nodes[0]?.texts).toEqual(input.nodes[0]?.texts);
  expect(unrelated.scene.edges[0]?.texts).toEqual(input.edges[0]?.texts);
  for (const at of [
    { nodeId: "n", field: "title" },
    { nodeId: "n", partId: "p", field: "label" },
    { edgeId: "e", field: "label" },
  ]) {
    for (const op of [
      { op: "text.replaceIf", at, expectedHash: sha256Utf8(""), text: "" },
      { op: "text.edit", at, engine: "yjs-v1", base: "", data: "" },
    ] satisfies Op[]) {
      const out = run(input, [op], { textEngine: () => ({ ok: true, value: "" }) });
      const object = "nodeId" in at ? out.scene.nodes[0] : out.scene.edges[0];
      const key = "partId" in at ? "p/label" : at.field;
      expect(Object.hasOwn(object?.texts ?? {}, key)).toBe(false);
      expect(object?.texts["keep"]).toBe("");
      expect(out.inverse).toEqual([
        { op: "text.replaceIf", at, expectedHash: sha256Utf8(""), text: "" },
      ]);
      expect(canonicalJson(normalized(run(out.scene, out.inverse).scene))).toBe(
        canonicalJson(normalized(input)),
      );
    }
  }
  const unlocked = run(input, [{ op: "node.lock", id: "n", locked: false }]);
  expect(Object.hasOwn(unlocked.scene.nodes[0] ?? {}, "locked")).toBe(false);
  expect(input.nodes[0]?.locked).toBe(false);
});

it("R-24: 100 locked additions need exactly 200 inverse operations and replay atomically", () => {
  const input = scene();
  const ops: Op[] = Array.from({ length: 100 }, (_, i) => ({
    op: "node.add",
    node: node(`n${String(i)}`, { locked: true }),
  }));
  const out = run(input, ops);
  expect(out.inverse).toHaveLength(200);
  const restored = run(out.scene, out.inverse, { maxOps: 200 });
  expect(canonicalJson(restored.scene)).toBe(canonicalJson(input));
});

it("R-24: removed reports only net removals after remove and re-add", () => {
  const input = scene({ nodes: [node("n"), node("gone")], edges: [edge("e")] });
  const out = run(input, [
    { op: "node.remove", id: "n" },
    { op: "edge.remove", id: "e" },
    { op: "node.add", node: node("n") },
    { op: "edge.put", ...edge("e") },
    { op: "node.remove", id: "gone" },
  ]);
  expect(out.removed).toEqual(["gone"]);
});

it("R-24: unexpected errors thrown by injected callbacks propagate instead of becoming VALIDATION", () => {
  const input = scene({ nodes: [node("n")] });
  expect(() =>
    applyOps(
      input,
      [
        {
          op: "text.edit",
          at: { nodeId: "n", field: "title" },
          engine: "yjs-v1",
          base: "",
          data: "",
        },
      ],
      {
        requestId: "req",
        textEngine: () => {
          throw new Error("boom in textEngine");
        },
      },
    ),
  ).toThrow("boom in textEngine");

  expect(() =>
    applyOps(input, [{ op: "asset.attach", assetId: "img-1" }], {
      requestId: "req",
      assetInfo: () => {
        throw new Error("boom in assetInfo");
      },
    }),
  ).toThrow("boom in assetInfo");
});
