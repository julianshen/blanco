import { describe, expect, it } from "vitest";
import type { Op, Result, Scene, SceneNode } from "@blanco/model";
import { coreRules, coreShapes, createRuleSet } from "@blanco/rules";
import type { Session } from "@blanco/session";
import { createSharedAdapter } from "./index";
import { createAuthority, type Authority } from "./testing/authority";

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

const rules = must(createRuleSet({ shapes: coreShapes, rules: [coreRules] }));
const rect = coreShapes.find(({ type }) => type === "core.rect");
if (!rect) throw new Error("Missing core rectangle");
const defaults = rect.defaults();

function node(id: string): SceneNode {
  return { ...defaults, id, order: "h", type: "core.rect", v: 1, parentId: null, assetIds: [] };
}

function seed(): Scene {
  return {
    format: "blanco",
    version: 1,
    id: "room",
    title: "Room",
    nodes: [node("card")],
    edges: [],
    assets: [],
  };
}

function add(id: string): Op {
  return { op: "node.add", node: node(id) };
}

function setup(): Authority {
  return createAuthority(seed(), rules);
}

async function open(h: Authority): Promise<Session> {
  return must(await createSharedAdapter(h.options("a")).open({ boardId: "room" }));
}

describe("R-25 hard rule 9", () => {
  it("rejects changed operations and dependencies under one id without sending a second frame", async () => {
    const h = setup();
    const a = await open(h);
    await h.flush();
    const first = a.submit([add("one")], { txnId: "same-ops" });
    expect(first.ok).toBe(true);
    await h.flush();
    const sentAfterFirst = h.sent.length;
    expect(sentAfterFirst).toBe(1);

    const changedOps = a.submit([add("two")], { txnId: "same-ops" });
    expect(changedOps).toMatchObject({ ok: false, problem: { code: "ID_REUSE" } });
    expect(h.sent).toHaveLength(sentAfterFirst);

    const firstWithDeps = a.submit([add("three")], { txnId: "same-deps" });
    expect(firstWithDeps.ok).toBe(true);
    await h.flush();
    const sentAfterDeps = h.sent.length;
    expect(sentAfterDeps).toBe(2);
    const changedDeps = a.submit([add("three")], {
      txnId: "same-deps",
      dependsOn: ["one"],
    });
    expect(changedDeps).toMatchObject({ ok: false, problem: { code: "ID_REUSE" } });
    expect(h.sent).toHaveLength(sentAfterDeps);
    expect(h.accepted).toHaveLength(2);
    await a.close();
  });
});
