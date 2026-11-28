import { describe, expect, it } from "vitest";
import { canonicalJson, keyBetween, type Scene, type SceneNode } from "@blanco/model";
import { createRuleSet, runTransaction, type RuleSet } from "@blanco/rules";
import { createKanbanRules, kanbanShapes } from "./index";

function value<T>(r: { ok: true; value: T } | { ok: false; problem: { message: string } }): T {
  if (!r.ok) throw new Error(r.problem.message);
  return r.value;
}
function board(id = "board"): SceneNode {
  return {
    id,
    type: "blanco.kanban.board",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 760, h: 320, r: 0 },
    props: {},
    texts: { title: "Board" },
    assetIds: [],
  };
}
function column(
  id: string,
  parentId = "board",
  order = "h",
  wipLimit: number | null = null,
): SceneNode {
  return {
    id,
    type: "blanco.kanban.column",
    v: 1,
    parentId,
    order,
    pose: { x: 0, y: 0, w: 240, h: 280, r: 0 },
    props: { wipLimit },
    texts: { title: id },
    assetIds: [],
  };
}
function card(
  id: string,
  parentId: string,
  order: string,
  extra: Partial<SceneNode> = {},
): SceneNode {
  const base: SceneNode = {
    id,
    type: "blanco.kanban.card",
    v: 1,
    parentId,
    order,
    pose: { x: 12, y: 44, w: 216, h: 64, r: 0 },
    props: { taskId: id, assignee: null, deadline: null, tags: [], checklist: {} },
    texts: { title: id, acceptance: "" },
    assetIds: [],
  };
  return {
    ...base,
    ...extra,
    props: { ...base.props, ...(extra.props ?? {}) },
    texts: { ...base.texts, ...(extra.texts ?? {}) },
  };
}
function scene(nodes: SceneNode[]): Scene {
  return { format: "blanco", version: 1, id: "s", title: "s", nodes, edges: [], assets: [] };
}
function rs(hardWip: boolean): RuleSet {
  return value(createRuleSet({ shapes: kanbanShapes, rules: [createKanbanRules({ hardWip })] }));
}
function run(set: RuleSet, s: Scene, ops: Parameters<typeof runTransaction>[1]["ops"]) {
  return runTransaction(set, {
    context: { scene: s, actorId: "u", role: "editor", now: 1, readPrivate: () => undefined },
    ops,
    env: { requestId: "r" },
  });
}
function tr46Scene(): Scene {
  const base = scene([
    board("launch-board"),
    column("backlog", "launch-board", "d", null),
    column("doing", "launch-board", "h", 3),
    column("review", "launch-board", "p", 3),
    card("TR-41", "backlog", "h", {
      props: { taskId: "TR-41", assignee: "ian", tags: [], checklist: {} },
    }),
    card("TR-45", "backlog", "p", {
      props: { taskId: "TR-45", assignee: "ian", tags: [], checklist: {} },
    }),
    card("TR-43", "doing", "h", {
      props: { taskId: "TR-43", assignee: "ian", tags: [], checklist: {} },
    }),
    card("TR-46", "doing", "p", {
      props: { taskId: "TR-46", assignee: "yuki", tags: [], checklist: {} },
      texts: { title: "Walking time", acceptance: "卡片顯示" },
    }),
    card("TR-38", "review", "p", {
      props: { taskId: "TR-38", assignee: "yuki", tags: [], checklist: {} },
    }),
  ]);
  return base;
}

describe("TASK-17 kanban rules", () => {
  it("U-03: raw node.place into full column rejected with hardWip and warns without; same via blanco.kanban.move", () => {
    const full = scene([
      board(),
      column("c1", "board", "h", 1),
      card("a", "c1", "h"),
      card("b", "other", "h"),
      column("other", "board", "p", 10),
    ]);
    const move: Parameters<typeof runTransaction>[1]["ops"][number] = {
      op: "node.place",
      id: "b",
      parentId: "c1",
      order: "p",
    };
    const hard = run(rs(true), full, [move]);
    expect(hard.ok).toBe(false);
    if (!hard.ok) expect(hard.problem.code).toBe("RULE_VIOLATION");

    const soft = run(rs(false), full, [move]);
    expect(soft.ok).toBe(true);
    if (soft.ok) expect(soft.value.warnings.some((w) => w.severity === "warning")).toBe(true);

    const cmd = {
      op: "domain.run" as const,
      command: "blanco.kanban.move",
      input: { cardId: "b", columnId: "c1", position: { at: "last" as const } },
    };
    const hardCmd = run(rs(true), full, [cmd]);
    expect(hardCmd.ok).toBe(false);
    const softCmd = run(rs(false), full, [cmd]);
    expect(softCmd.ok).toBe(true);
    if (softCmd.ok) expect(softCmd.value.warnings.some((w) => w.severity === "warning")).toBe(true);
  });

  it("U-03: two concurrent moves of one card applied in either order leave it in exactly one column", () => {
    const s = scene([board(), column("c1"), column("c2", "board", "p"), card("card", "c1", "h")]);
    const m1 = {
      op: "domain.run" as const,
      command: "blanco.kanban.move",
      input: { cardId: "card", columnId: "c1", position: { at: "last" as const } },
    };
    const m2 = {
      op: "domain.run" as const,
      command: "blanco.kanban.move",
      input: { cardId: "card", columnId: "c2", position: { at: "last" as const } },
    };
    for (const [first, second] of [
      [m1, m2],
      [m2, m1],
    ] as const) {
      const out = value(run(rs(false), value(run(rs(false), s, [first])).applied.scene, [second]));
      const cards = out.applied.scene.nodes.filter(
        (n) => n.type === "blanco.kanban.card" && n.id === "card",
      );
      expect(cards).toHaveLength(1);
      expect(["c1", "c2"]).toContain(cards[0]?.parentId);
    }
  });

  it("A raw node.place of card onto board or root is rejected", () => {
    const s = scene([board(), column("c1"), card("card", "c1", "h")]);
    const toBoard = run(rs(false), s, [
      { op: "node.place", id: "card", parentId: "board", order: "h" },
    ]);
    expect(toBoard.ok).toBe(false);
    const toRoot = run(rs(false), s, [
      { op: "node.place", id: "card", parentId: null, order: "h" },
    ]);
    expect(toRoot.ok).toBe(false);
  });

  it("Moving within a column with each anchor kind produces keys that sort as asked", () => {
    const s = scene([
      board(),
      column("c1"),
      card("a", "c1", "a"),
      card("b", "c1", "h"),
      card("c", "c1", "p"),
    ]);
    const move = (
      position:
        | { at: "first" | "last" }
        | { at: "before" | "after"; id: string }
        | { at: "key"; order: string },
    ) =>
      value(
        run(rs(false), s, [
          {
            op: "domain.run",
            command: "blanco.kanban.move",
            input: { cardId: "b", columnId: "c1", position },
          },
        ]),
      ).applied.scene;
    const byFirst = move({ at: "first" }).nodes.find((n) => n.id === "b")?.order;
    const byLast = move({ at: "last" }).nodes.find((n) => n.id === "b")?.order;
    const byBefore = move({ at: "before", id: "a" }).nodes.find((n) => n.id === "b")?.order;
    const byAfter = move({ at: "after", id: "c" }).nodes.find((n) => n.id === "b")?.order;
    const keyRes = keyBetween("a", "h");
    if (!keyRes.ok) throw new Error(keyRes.reason);
    const key = keyRes.value;
    const byKey = move({ at: "key", order: key }).nodes.find((n) => n.id === "b")?.order;
    expect(byFirst! < "a").toBe(true);
    expect(byLast! > "p").toBe(true);
    expect(byBefore! < "a").toBe(true);
    expect(byAfter! > "p").toBe(true);
    expect(byKey).toBe(key);
  });

  it("TR-46 scene passes validateFinal and moving TR-46 to review gives expected parent and order", () => {
    const s = tr46Scene();
    const ok = run(rs(false), s, []);
    expect(ok.ok).toBe(true);

    const moved = value(
      run(rs(false), s, [
        {
          op: "domain.run",
          command: "blanco.kanban.move",
          input: { cardId: "TR-46", columnId: "review", position: { at: "last" } },
        },
      ]),
    ).applied.scene;
    const tr46 = moved.nodes.find((n) => n.id === "TR-46");
    expect(tr46?.parentId).toBe("review");
    expect((tr46?.order ?? "") > "p").toBe(true);
  });

  it("hard rule 11: unknown props on a card survive a move", () => {
    const s = scene([
      board(),
      column("c1"),
      column("c2", "board", "p"),
      card("card", "c1", "h", {
        props: {
          taskId: "x",
          assignee: null,
          deadline: null,
          tags: [],
          checklist: {},
          mystery: { keep: true },
        },
      }),
    ]);
    const moved = value(
      run(rs(false), s, [
        {
          op: "domain.run",
          command: "blanco.kanban.move",
          input: { cardId: "card", columnId: "c2", position: { at: "last" } },
        },
      ]),
    ).applied.scene;
    expect(moved.nodes.find((n) => n.id === "card")?.props["mystery"]).toEqual({ keep: true });
  });

  it("U-03: raw node.place to board/root rejected and WIP only checks affected columns [draft]", () => {
    const s = scene([
      board(),
      column("full", "board", "h", 1),
      card("a", "full", "h"),
      card("b", "full", "p"),
      column("other", "board", "p", 10),
      card("c", "other", "h"),
    ]);
    // pre-existing overfull column should not block unrelated edit in other column
    const unrelated = run(rs(true), s, [
      { op: "field.set", target: "node", id: "c", path: ["title"], value: "ok" },
    ]);
    expect(unrelated.ok).toBe(true);
  });

  it("moving card to its own position is a no-op plan", () => {
    const s = scene([board(), column("c1"), card("a", "c1", "a"), card("b", "c1", "h")]);
    const out = value(
      run(rs(false), s, [
        {
          op: "domain.run",
          command: "blanco.kanban.move",
          input: { cardId: "b", columnId: "c1", position: { at: "last" } },
        },
      ]),
    );
    expect(out.normalized).toHaveLength(0);
    expect(canonicalJson(out.applied.scene)).toBe(canonicalJson(s));
  });
});

it.each(["viewer", "commenter"] as const)(
  "arch p11: denies %s before dispatching plugin commands",
  (role) => {
    const rules = createKanbanRules({ hardWip: false });
    const context = { scene: scene([]), actorId: "u", role, now: 0, readPrivate: () => undefined };
    for (const command of ["blanco.kanban.unknown", "blanco.kanban.move"]) {
      expect(rules.authorizeAndExpand(context, command, null), command).toMatchObject({
        ok: false,
        problem: { code: "PERMISSION_DENIED", retryable: false },
      });
    }
  },
);
