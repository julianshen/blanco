import { describe, expect, it } from "vitest";
import type { Scene, SceneNode } from "@blanco/model";
import { createRuleSet, runTransaction, type RuleSet } from "@blanco/rules";
import {
  acceptedWorkshopVote,
  createWorkshopRules,
  workshopCompensation,
  workshopShapes,
} from "./index";

function value<T>(r: { ok: true; value: T } | { ok: false; problem: { message: string } }): T {
  if (!r.ok) throw new Error(r.problem.message);
  return r.value;
}
function round(id: string, patch: Partial<SceneNode> = {}): SceneNode {
  const base: SceneNode = {
    id,
    type: "blanco.workshop.round",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 100, h: 40, r: 0 },
    props: { budgetPerMember: 1, deadline: 1000, closed: false, localPractice: false },
    texts: { title: id },
    assetIds: [],
  };
  return {
    ...base,
    ...patch,
    props: { ...base.props, ...(patch.props ?? {}) },
    texts: { ...base.texts, ...(patch.texts ?? {}) },
  };
}
function candidate(
  id: string,
  roundId: string,
  ideaId: string,
  votes: Record<string, number> = {},
): SceneNode {
  return {
    id,
    type: "blanco.workshop.candidate",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 100, h: 40, r: 0 },
    props: { roundId, ideaId, votes },
    texts: {},
    assetIds: [],
  };
}
function scene(nodes: SceneNode[]): Scene {
  return { format: "blanco", version: 1, id: "s", title: "s", nodes, edges: [], assets: [] };
}
function rs(): RuleSet {
  return value(createRuleSet({ shapes: workshopShapes, rules: [createWorkshopRules()] }));
}
function run(
  set: RuleSet,
  s: Scene,
  ops: Parameters<typeof runTransaction>[1]["ops"],
  now = 500,
  actorId = "a1",
) {
  const privateState = new Map<string, unknown>();
  return runTransaction(set, {
    context: {
      scene: s,
      actorId,
      role: "editor",
      now,
      readPrivate: (k) => privateState.get(k) as never,
    },
    ops,
    env: { requestId: "r" },
  });
}
function runWithPrivate(
  set: RuleSet,
  s: Scene,
  ops: Parameters<typeof runTransaction>[1]["ops"],
  now: number,
  actorId: string,
  privateState: Map<string, unknown>,
) {
  return runTransaction(set, {
    context: {
      scene: s,
      actorId,
      role: "editor",
      now,
      readPrivate: (k) => privateState.get(k) as never,
    },
    ops,
    env: { requestId: "r" },
  });
}

describe("TASK-19 U-02 workshop rules", () => {
  it.each([false, true])(
    "R-25 U-02 R-19: changing practice mode cannot reopen a closed round (previous localPractice: %s)",
    (localPractice) => {
      const s = scene([round("r", { props: { closed: true, localPractice } })]);
      expect(
        run(rs(), s, [
          {
            op: "field.set",
            target: "node",
            id: "r",
            path: ["localPractice"],
            value: !localPractice,
          },
          { op: "field.set", target: "node", id: "r", path: ["closed"], value: false },
        ]),
      ).toMatchObject({
        ok: false,
        problem: { code: "RULE_VIOLATION", message: "A closed voting round cannot be reopened" },
      });
    },
  );

  it("R-25 R-19: accepted vote effects require the matching ledger delta and preserve other contributions", () => {
    const rules = createWorkshopRules();
    const s = scene([round("r"), candidate("c", "r", "a", { a2: 1 })]);
    const context = {
      scene: s,
      actorId: "a1",
      role: "editor" as const,
      now: 500,
      readPrivate: () => 0,
    };
    const plan = value(
      rules.authorizeAndExpand(context, "blanco.workshop.vote", {
        roundId: "r",
        ideaId: "a",
        delta: 1,
      }),
    );
    const effect = acceptedWorkshopVote(context, plan);
    expect(effect).toEqual({
      roundId: "r",
      candidateId: "c",
      ideaId: "a",
      actorId: "a1",
      delta: 1,
    });
    if (!effect) throw new Error("Expected a paired vote effect");
    expect(workshopCompensation(s, effect)).toMatchObject({ input: { delta: -1 } });
    expect(
      acceptedWorkshopVote(context, {
        ...plan,
        privateWrites: [{ key: "blanco.workshop.budget:r:a1", value: 0 }],
      }),
    ).toBeUndefined();
    expect(
      acceptedWorkshopVote(context, {
        ...plan,
        ops: [{ op: "field.set", target: "node", id: "c", path: ["votes"], value: { a1: 1 } }],
      }),
    ).toBeUndefined();
  });
  it("U-02 acceptance: with one point left, two votes from two sessions of one actor commit one; resend changes nothing; late after deadline rejected", () => {
    const s = scene([
      round("r1", {
        props: { budgetPerMember: 1, deadline: 1000, closed: false, localPractice: false },
      }),
      candidate("c1", "r1", "i1"),
    ]);
    const set = rs();
    const priv = new Map<string, unknown>();
    const v1 = {
      op: "domain.run" as const,
      command: "blanco.workshop.vote",
      input: { roundId: "r1", ideaId: "i1", delta: 1 as const },
    };
    const first = value(runWithPrivate(set, s, [v1], 500, "actor", priv));
    for (const w of first.privateWrites) priv.set(w.key, w.value);
    const second = runWithPrivate(set, first.applied.scene, [v1], 500, "actor", priv);
    // resend should not add; either rejected as budget exceeded or no-op depending on modeling; must not add vote
    if (second.ok) {
      for (const w of second.value.privateWrites) priv.set(w.key, w.value);
      const cand = second.value.applied.scene.nodes.find((n) => n.id === "c1");
      expect((cand?.props["votes"] as Record<string, number>)["actor"]).toBe(1);
    } else {
      const cand = first.applied.scene.nodes.find((n) => n.id === "c1");
      expect((cand?.props["votes"] as Record<string, number>)["actor"]).toBe(1);
    }
    // concurrent from two sessions same actor: apply both to same base
    const a = value(runWithPrivate(set, s, [v1], 500, "actor", new Map()));
    const b = runWithPrivate(
      set,
      a.applied.scene,
      [v1],
      500,
      "actor",
      new Map([["blanco.workshop.budget:r1:actor", 1]]),
    );
    expect(b.ok).toBe(false);
    const afterDeadline = runWithPrivate(set, s, [v1], 1001, "actor", new Map());
    expect(afterDeadline.ok).toBe(false);
    const atDeadline = runWithPrivate(set, s, [v1], 1000, "actor", new Map());
    expect(atDeadline.ok).toBe(true);
  });

  it("hard rule 10: raw votes field.set is command-only and cannot bypass budget/deadline/closed", () => {
    const s = scene([
      round("r1", {
        props: { budgetPerMember: 1, deadline: 1000, closed: false, localPractice: false },
      }),
      candidate("c1", "r1", "i1"),
    ]);
    const set = rs();
    // Within-budget raw write still fails because votes is command-only (kills fieldAccess mutants).
    const rawWithinBudget = run(set, s, [
      { op: "field.set", target: "node", id: "c1", path: ["votes"], value: { actor: 1 } },
    ]);
    expect(rawWithinBudget.ok).toBe(false);
    const rawForgedAdd = run(set, s, [
      { op: "node.add", node: candidate("c2", "r1", "i2", { actor: 1 }) },
    ]);
    expect(rawForgedAdd.ok).toBe(false);
    const closed = scene([
      round("r1", {
        props: { budgetPerMember: 1, deadline: 1000, closed: true, localPractice: false },
      }),
      candidate("c1", "r1", "i1"),
    ]);
    const voteClosed = run(
      set,
      closed,
      [
        {
          op: "domain.run",
          command: "blanco.workshop.vote",
          input: { roundId: "r1", ideaId: "i1", delta: 1 },
        },
      ],
      500,
      "actor",
    );
    expect(voteClosed.ok).toBe(false);
  });

  it("local practice uses the public tally without reading or writing the shared budget [draft]", () => {
    const s = scene([
      round("r1", {
        props: { budgetPerMember: 2, deadline: null, closed: false, localPractice: true },
      }),
      candidate("c1", "r1", "i1"),
    ]);
    const set = rs();
    const out = value(
      runWithPrivate(
        set,
        s,
        [
          {
            op: "domain.run",
            command: "blanco.workshop.vote",
            input: { roundId: "r1", ideaId: "i1", delta: 1 },
          },
        ],
        500,
        "actor",
        new Map([["blanco.workshop.budget:r1:actor", 2]]),
      ),
    );
    expect(out.privateWrites).toHaveLength(0);
    expect(
      (
        out.applied.scene.nodes.find((n) => n.id === "c1")?.props["votes"] as Record<string, number>
      )["actor"],
    ).toBe(1);
  });

  it("hard rule 11: unknown props survive vote command", () => {
    const s = scene([
      round("r1", {
        props: {
          budgetPerMember: 2,
          deadline: 1000,
          closed: false,
          localPractice: false,
          mystery: "keep",
        },
      }),
      candidate("c1", "r1", "i1", {}),
    ]);
    const sWithCandidateProp = scene([
      s.nodes[0]!,
      {
        ...candidate("c1", "r1", "i1", {}),
        props: { roundId: "r1", ideaId: "i1", votes: {}, tag: "keep-cand" },
      },
    ]);
    const out = value(
      run(
        rs(),
        sWithCandidateProp,
        [
          {
            op: "domain.run",
            command: "blanco.workshop.vote",
            input: { roundId: "r1", ideaId: "i1", delta: 1 },
          },
        ],
        500,
        "actor",
      ),
    ).applied.scene;
    expect(out.nodes.find((n) => n.id === "r1")?.props["mystery"]).toBe("keep");
    expect(out.nodes.find((n) => n.id === "c1")?.props["tag"]).toBe("keep-cand");
  });

  it("U-02: retracting below zero is rejected and valid retraction decrements private budget", () => {
    const s = scene([round("r1"), candidate("c1", "r1", "i1"), candidate("c2", "r1", "i2")]);
    const set = rs();
    const priv = new Map<string, unknown>();
    const retractEmpty = runWithPrivate(
      set,
      s,
      [
        {
          op: "domain.run",
          command: "blanco.workshop.vote",
          input: { roundId: "r1", ideaId: "i1", delta: -1 },
        },
      ],
      500,
      "actor",
      priv,
    );
    expect(retractEmpty.ok).toBe(false);

    const cast = value(
      runWithPrivate(
        set,
        s,
        [
          {
            op: "domain.run",
            command: "blanco.workshop.vote",
            input: { roundId: "r1", ideaId: "i1", delta: 1 },
          },
        ],
        500,
        "actor",
        priv,
      ),
    );
    for (const w of cast.privateWrites) priv.set(w.key, w.value);
    expect(priv.get("blanco.workshop.budget:r1:actor")).toBe(1);

    // Retracting on c2 (0 votes) while holding a vote on c1 (spent=1) must still reject (kills nextCount < 0 mutant).
    const retractOther = runWithPrivate(
      set,
      cast.applied.scene,
      [
        {
          op: "domain.run",
          command: "blanco.workshop.vote",
          input: { roundId: "r1", ideaId: "i2", delta: -1 },
        },
      ],
      500,
      "actor",
      priv,
    );
    expect(retractOther.ok).toBe(false);

    const retracted = value(
      runWithPrivate(
        set,
        cast.applied.scene,
        [
          {
            op: "domain.run",
            command: "blanco.workshop.vote",
            input: { roundId: "r1", ideaId: "i1", delta: -1 },
          },
        ],
        500,
        "actor",
        priv,
      ),
    );
    for (const w of retracted.privateWrites) priv.set(w.key, w.value);
    expect(priv.get("blanco.workshop.budget:r1:actor")).toBe(0);
    expect(retracted.applied.scene.nodes.find((n) => n.id === "c1")?.props["votes"]).toEqual({});
  });

  it("U-02: actor is taken from context.actorId and ignores spoofed input actorId", () => {
    const s = scene([round("r1"), candidate("c1", "r1", "i1")]);
    const res = value(
      run(
        rs(),
        s,
        [
          {
            op: "domain.run",
            command: "blanco.workshop.vote",
            input: { roundId: "r1", ideaId: "i1", delta: 1, actorId: "spoofed" },
          },
        ],
        500,
        "realActor",
      ),
    );
    expect(res.applied.scene.nodes.find((n) => n.id === "c1")?.props["votes"]).toEqual({
      realActor: 1,
    });
  });

  it("U-02: readPrivate budget blocks voting even when visible candidate votes are absent", () => {
    const s = scene([round("r1"), candidate("c1", "r1", "i1")]);
    const priv = new Map<string, unknown>([["blanco.workshop.budget:r1:actor", 1]]);
    const res = runWithPrivate(
      rs(),
      s,
      [
        {
          op: "domain.run",
          command: "blanco.workshop.vote",
          input: { roundId: "r1", ideaId: "i1", delta: 1 },
        },
      ],
      500,
      "actor",
      priv,
    );
    expect(res.ok).toBe(false);
  });

  it("budget is shared across candidates in same round (uses context.now/readPrivate)", () => {
    const s = scene([
      round("r1", {
        props: { budgetPerMember: 1, deadline: 1000, closed: false, localPractice: false },
      }),
      candidate("c1", "r1", "i1"),
      candidate("c2", "r1", "i2"),
    ]);
    const set = rs();
    const priv = new Map<string, unknown>();
    const first = value(
      runWithPrivate(
        set,
        s,
        [
          {
            op: "domain.run",
            command: "blanco.workshop.vote",
            input: { roundId: "r1", ideaId: "i1", delta: 1 },
          },
        ],
        100,
        "actor",
        priv,
      ),
    );
    for (const w of first.privateWrites) priv.set(w.key, w.value);
    const second = runWithPrivate(
      set,
      first.applied.scene,
      [
        {
          op: "domain.run",
          command: "blanco.workshop.vote",
          input: { roundId: "r1", ideaId: "i2", delta: 1 },
        },
      ],
      100,
      "actor",
      priv,
    );
    expect(second.ok).toBe(false);
  });
});

it.each(["viewer", "commenter"] as const)(
  "arch p11: denies %s before dispatching plugin commands",
  (role) => {
    const rules = createWorkshopRules();
    const context = { scene: scene([]), actorId: "u", role, now: 0, readPrivate: () => undefined };
    for (const command of ["blanco.workshop.unknown", "blanco.workshop.vote"]) {
      expect(rules.authorizeAndExpand(context, command, null), command).toMatchObject({
        ok: false,
        problem: { code: "PERMISSION_DENIED", retryable: false },
      });
    }
  },
);
