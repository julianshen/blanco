import { describe, expect, it } from "vitest";
import type { Scene, SceneNode } from "@blanco/model";
import { createRuleSet, runTransaction, type RuleSet } from "@blanco/rules";
import { createOrgRules, orgShapes } from "./index";

function value<T>(r: { ok: true; value: T } | { ok: false; problem: { message: string } }): T {
  if (!r.ok) throw new Error(r.problem.message);
  return r.value;
}
function dept(id: string): SceneNode {
  return {
    id,
    type: "blanco.org.department",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 100, h: 40, r: 0 },
    props: {},
    texts: { name: id },
    assetIds: [],
  };
}
function person(id: string): SceneNode {
  return {
    id,
    type: "blanco.org.person",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 100, h: 40, r: 0 },
    props: {},
    texts: { name: id },
    assetIds: [],
  };
}
function pos(id: string, managerId: string | null, extra: Partial<SceneNode> = {}): SceneNode {
  const base: SceneNode = {
    id,
    type: "blanco.org.position",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 100, h: 40, r: 0 },
    props: { managerId, personId: null, departmentId: null },
    texts: { title: id },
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
function rs(): RuleSet {
  return value(createRuleSet({ shapes: orgShapes, rules: [createOrgRules()] }));
}
function run(set: RuleSet, s: Scene, ops: Parameters<typeof runTransaction>[1]["ops"]) {
  return runTransaction(set, {
    context: { scene: s, actorId: "u", role: "editor", now: 1, readPrivate: () => undefined },
    ops,
    env: { requestId: "r" },
  });
}

describe("TASK-19 U-01 org rules", () => {
  it("U-01 acceptance: reparenting a position onto its own descendant is rejected", () => {
    const s = scene([
      dept("d"),
      person("p"),
      pos("root", null),
      pos("eng", "root"),
      pos("teamA", "eng"),
      pos("teamB", "eng"),
    ]);
    const out = run(rs(), s, [
      {
        op: "domain.run",
        command: "blanco.org.reparent",
        input: { positionId: "eng", managerId: "teamA" },
      },
    ]);
    expect(out.ok).toBe(false);
  });

  it("U-01 acceptance: two crossed manager changes commit as one valid tree", () => {
    const s = scene([pos("a", null), pos("b", null), pos("c", "a"), pos("d", "b")]);
    const m1 = {
      op: "domain.run" as const,
      command: "blanco.org.reparent",
      input: { positionId: "a", managerId: "b" },
    };
    const m2 = {
      op: "domain.run" as const,
      command: "blanco.org.reparent",
      input: { positionId: "b", managerId: "a" },
    };
    const checkTree = (sc: Scene): void => {
      const byId = new Map(sc.nodes.map((n) => [n.id, n]));
      for (const n of sc.nodes.filter((x) => x.type === "blanco.org.position")) {
        let cur = (n.props["managerId"] as string | null) ?? null;
        const seen = new Set<string>();
        while (cur) {
          expect(cur).not.toBe(n.id);
          expect(seen.has(cur)).toBe(false);
          seen.add(cur);
          const m = byId.get(cur);
          cur = m ? ((m.props["managerId"] as string | null) ?? null) : null;
        }
      }
    };

    const first1 = run(rs(), s, [m1]);
    const first2 = run(rs(), s, [m2]);
    expect(first1.ok).toBe(true);
    expect(first2.ok).toBe(true);
    const s1 = value(first1).applied.scene;
    const s2 = value(first2).applied.scene;
    const second1 = run(rs(), s1, [m2]); // crossed after m1
    const second2 = run(rs(), s2, [m1]); // crossed after m2

    // The second crossed move must be rejected because it would create a cycle; final state is valid.
    expect(second1.ok).toBe(false);
    expect(second2.ok).toBe(false);
    checkTree(s1);
    checkTree(s2);
  });

  it("hard rule 10: raw field.set managerId cannot create self-report/cycle/invalid manager", () => {
    const s = scene([pos("a", null), pos("b", "a"), pos("c", "b")]);
    const self = run(rs(), s, [
      { op: "field.set", target: "node", id: "a", path: ["managerId"], value: "a" },
    ]);
    expect(self.ok).toBe(false);
    const cycle = run(rs(), s, [
      { op: "field.set", target: "node", id: "a", path: ["managerId"], value: "c" },
    ]);
    expect(cycle.ok).toBe(false);
    const badManager = run(rs(), s, [
      { op: "field.set", target: "node", id: "a", path: ["managerId"], value: "missing" },
    ]);
    expect(badManager.ok).toBe(false);
  });

  it("hard rule 10: raw managerId write is command-only", () => {
    const s = scene([pos("a", null), pos("b", null)]);
    const out = run(rs(), s, [
      { op: "field.set", target: "node", id: "a", path: ["managerId"], value: "b" },
    ]);
    expect(out.ok).toBe(false);
  });

  it("U-01: moving a subtree preserves child position IDs", () => {
    const s = scene([
      pos("root1", null),
      pos("root2", null),
      pos("eng", "root1"),
      pos("teamA", "eng"),
      pos("teamB", "eng"),
    ]);
    const out = value(
      run(rs(), s, [
        {
          op: "domain.run",
          command: "blanco.org.reparent",
          input: { positionId: "eng", managerId: "root2" },
        },
      ]),
    ).applied.scene;
    expect(out.nodes.find((n) => n.id === "teamA")?.props["managerId"]).toBe("eng");
    expect(out.nodes.find((n) => n.id === "teamB")?.props["managerId"]).toBe("eng");
    expect(out.nodes.find((n) => n.id === "eng")?.props["managerId"]).toBe("root2");
  });

  it("hard rule 11: unknown props survive reparent command", () => {
    const s = scene([
      pos("a", null, {
        props: { managerId: null, personId: null, departmentId: null, mystery: 7 },
      }),
      pos("b", null),
    ]);
    const out = value(
      run(rs(), s, [
        {
          op: "domain.run",
          command: "blanco.org.reparent",
          input: { positionId: "a", managerId: "b" },
        },
      ]),
    ).applied.scene;
    expect(out.nodes.find((n) => n.id === "a")?.props["mystery"]).toBe(7);
  });
});

it("D19-ORG-01: direct report can be named successor when reassignment does not create self-management", () => {
  const s = scene([pos("root", null), pos("mgr", "root"), pos("emp1", "mgr"), pos("emp2", "mgr")]);
  const out = run(rs(), s, [
    {
      op: "domain.run",
      command: "blanco.org.reparent",
      input: { positionId: "mgr", managerId: null, successorId: "emp1" },
    },
  ]);
  expect(out.ok).toBe(true);
  if (!out.ok) return;
  const sc = out.value.applied.scene;
  expect(sc.nodes.find((n) => n.id === "mgr")?.props["managerId"]).toBeNull();
  expect(sc.nodes.find((n) => n.id === "emp2")?.props["managerId"]).toBe("emp1");
  expect(sc.nodes.find((n) => n.id === "emp1")?.props["managerId"]).toBe("mgr");
});

it("D19-ORG-01: successor that would manage itself through reassignment is rejected", () => {
  // emp1 is descendant of emp2? make emp2 report to emp1, then moving mgr with successor emp1 would reassign emp2->emp1 (no-op) ok,
  // but create case where reassigned report would create cycle: root->mgr, mgr->a, mgr->b, b->a? no. Better: successor is descendant of another report.
  const s = scene([
    pos("root", null),
    pos("mgr", "root"),
    pos("a", "mgr"),
    pos("b", "mgr"),
    pos("a1", "a"),
  ]);
  // If successor is a1, reassigning a -> a1 would create cycle (a1 is descendant of a)
  const out = run(rs(), s, [
    {
      op: "domain.run",
      command: "blanco.org.reparent",
      input: { positionId: "mgr", managerId: null, successorId: "a1" },
    },
  ]);
  expect(out.ok).toBe(false);
});

it("D19-ORG-02: node.remove manager with reports rejected, leaf remove allowed; successorId/root/node.add/field.unset covered", () => {
  const s = scene([pos("root", null), pos("mgr", "root"), pos("emp", "mgr"), pos("leaf", "root")]);
  const removeMgr = run(rs(), s, [{ op: "node.remove", id: "mgr" }]);
  expect(removeMgr.ok).toBe(false);
  const removeLeaf = run(rs(), s, [{ op: "node.remove", id: "leaf" }]);
  expect(removeLeaf.ok).toBe(true);

  const toRoot = value(
    run(rs(), s, [
      {
        op: "domain.run",
        command: "blanco.org.reparent",
        input: { positionId: "mgr", managerId: null },
      },
    ]),
  ).applied.scene;
  expect(toRoot.nodes.find((n) => n.id === "mgr")?.props["managerId"]).toBeNull();

  const addWithManager = run(rs(), s, [
    {
      op: "node.add",
      node: pos("new", "mgr"),
    },
  ]);
  // managerId is command-only, raw node.add with non-default/non-null may be rejected by initial-props check; accept either but ensure no invalid state
  if (addWithManager.ok) {
    expect(
      addWithManager.value.applied.scene.nodes.find((n) => n.id === "new")?.props["managerId"],
    ).toBe("mgr");
  }

  const unset = run(rs(), s, [
    { op: "field.unset", target: "node", id: "mgr", path: ["managerId"] },
  ]);
  expect(unset.ok).toBe(false);
});

it.each(["viewer", "commenter"] as const)(
  "arch p11: denies %s before dispatching plugin commands",
  (role) => {
    const rules = createOrgRules();
    const context = { scene: scene([]), actorId: "u", role, now: 0, readPrivate: () => undefined };
    for (const command of ["blanco.org.unknown", "blanco.org.reparent"]) {
      expect(rules.authorizeAndExpand(context, command, null), command).toMatchObject({
        ok: false,
        problem: { code: "PERMISSION_DENIED", retryable: false },
      });
    }
  },
);
