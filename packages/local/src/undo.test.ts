import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { canonicalJson } from "@blanco/model";
import type { Op, Result, SceneNode } from "@blanco/model";
import { createRuleSet } from "@blanco/rules";
import type { ShapeDefinition } from "@blanco/rules";
import { createLocalAdapter } from "./adapter";
import type { LocalBackend, LocalClock } from "./backend";
import { createIndexedDbBackend } from "./idb-backend";
import { createMemoryBackend } from "./memory-backend";
import { MAX_UNDO_WINDOW } from "./undo";

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.problem.message);
  return r.value;
}

function makeNode(id: string, parentId: string | null = null, order = "h"): SceneNode {
  return {
    id,
    type: "test.card",
    v: 1,
    parentId,
    order,
    pose: { x: 0, y: 0, w: 10, h: 10, r: 0 },
    props: {},
    texts: { title: "hello" },
    assetIds: [],
  };
}

function makeClock() {
  let now = 1000;
  const clock: LocalClock = {
    now: () => now,
    every: () => () => undefined,
  };
  return {
    clock,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

function makeRules(options: { wipLimitOnColA?: () => number | undefined } = {}) {
  const card: ShapeDefinition = {
    type: "test.card",
    v: 1,
    defaults: () => makeNode("a"),
    validate: () => [],
    migrateOne: (n, from) => ({ ok: true, value: { ...n, v: from + 1 } }),
    geometry: { bounds: (n) => n.pose, hitTest: () => true, ports: () => [] },
    accessibleName: (n) => n.id,
    fieldAccess: () => "writable",
  };
  return unwrap(
    createRuleSet({
      shapes: [card],
      rules: [
        {
          pluginId: "test",
          version: "1",
          authorizeAndExpand: () => ({
            ok: true,
            value: { ops: [], privateWrites: [], warnings: [] },
          }),
          validateFinal: (_ctx, scene) => {
            const limit = options.wipLimitOnColA?.();
            if (limit !== undefined) {
              const count = scene.nodes.filter((n) => n.parentId === "colA").length;
              if (count > limit) {
                return [
                  {
                    id: "colA",
                    path: ["parentId"],
                    code: "RULE_VIOLATION",
                    message: "Column A WIP limit exceeded",
                  },
                ];
              }
            }
            return [];
          },
          onTargetRemoved: () => "free-endpoint",
        },
      ],
    }),
  );
}

async function openSession(backend: LocalBackend, actorId = "owner", rules = makeRules()) {
  return unwrap(
    await createLocalAdapter({
      backend,
      clock: makeClock().clock,
      actorId,
      tabId: "tab-1",
      rules,
    }).open({ boardId: "board" }),
  );
}

function seeded(seedInit: number): () => number {
  let state = seedInit >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

describe("local personal undo and redo (TASK-13 linear stack redesign)", () => {
  it("exposes history capability and HistoryPort; undo then redo restores exact canonicalJson", async () => {
    const session = await openSession(createMemoryBackend());
    expect(session.capabilities).toEqual(["history", "export", "assets"]);
    expect(session.history).toBeDefined();
    expect(session.history?.undoTarget()).toBeNull();
    expect(session.history?.redoTarget()).toBeNull();

    const listener = vi.fn();
    const unsub = session.history!.subscribe(listener);

    unwrap(
      await unwrap(
        session.submit([
          { op: "node.add", node: makeNode("a") },
          { op: "field.set", target: "node", id: "a", path: ["label"], value: "v1" },
        ]),
      ).settled,
    );
    const beforeSecondJson = canonicalJson(session.snapshot().scene);
    expect(listener).toHaveBeenCalled();

    const secondReceipt = unwrap(
      session.submit([{ op: "field.set", target: "node", id: "a", path: ["label"], value: "v2" }]),
    );
    unwrap(await secondReceipt.settled);
    const afterSecondJson = canonicalJson(session.snapshot().scene);
    expect(session.history?.undoTarget()).toBe(secondReceipt.txnId);

    const undoSettlement = unwrap(
      await unwrap(session.submit([{ op: "history.undo", txnId: secondReceipt.txnId }])).settled,
    );
    expect(undoSettlement.outcome).toBe("applied");
    expect(undoSettlement.skipped).toEqual([]);
    expect(canonicalJson(session.snapshot().scene)).toBe(beforeSecondJson);
    expect(session.history?.redoTarget()).toBe(secondReceipt.txnId);

    const redoSettlement = unwrap(
      await unwrap(session.submit([{ op: "history.redo", txnId: secondReceipt.txnId }])).settled,
    );
    expect(redoSettlement.outcome).toBe("applied");
    expect(redoSettlement.skipped).toEqual([]);
    expect(canonicalJson(session.snapshot().scene)).toBe(afterSecondJson);
    expect(session.history?.undoTarget()).toBe(secondReceipt.txnId);
    expect(session.history?.redoTarget()).toBeNull();

    unsub();
    await session.close();
  });

  it("R-19: undo that would overfill a column under a hard WIP limit is noop with the rule's reason", async () => {
    let limit = 1;
    const rules = makeRules({ wipLimitOnColA: () => limit });
    const session = await openSession(createMemoryBackend(), "owner", rules);
    unwrap(
      await unwrap(
        session.submit([
          { op: "node.add", node: makeNode("colA") },
          { op: "node.add", node: makeNode("c1", "colA", "a") },
        ]),
      ).settled,
    );
    const moveOut = unwrap(
      session.submit([{ op: "node.place", id: "c1", parentId: null, order: "c" }]),
    );
    unwrap(await moveOut.settled);

    // Host lowers WIP limit to 0 before undo
    limit = 0;
    const res = unwrap(
      await unwrap(session.submit([{ op: "history.undo", txnId: moveOut.txnId }])).settled,
    );
    expect(res.outcome).toBe("noop");
    expect(res.skipped).toEqual([
      { id: "c1", field: "placement", reason: "Column A WIP limit exceeded" },
    ]);
    expect(session.snapshot().scene.nodes.find((n) => n.id === "c1")?.parentId).toBeNull();
    await session.close();
  });

  it("undoes and redoes an undoGroup of three transactions as one", async () => {
    const session = await openSession(createMemoryBackend());
    unwrap(await unwrap(session.submit([{ op: "node.add", node: makeNode("a") }])).settled);
    const initialJson = canonicalJson(session.snapshot().scene);

    const g1 = unwrap(
      session.submit([{ op: "field.set", target: "node", id: "a", path: ["step"], value: 1 }], {
        undoGroup: "g-drag",
      }),
    );
    const g2 = unwrap(
      session.submit([{ op: "field.set", target: "node", id: "a", path: ["step"], value: 2 }], {
        undoGroup: "g-drag",
      }),
    );
    const g3 = unwrap(
      session.submit([{ op: "field.set", target: "node", id: "a", path: ["step"], value: 3 }], {
        undoGroup: "g-drag",
      }),
    );
    await Promise.all([g1.settled, g2.settled, g3.settled]);
    const finalJson = canonicalJson(session.snapshot().scene);

    expect(session.history?.undoTarget()).toBe(g3.txnId);
    const undoRes = unwrap(
      await unwrap(session.submit([{ op: "history.undo", txnId: g3.txnId }])).settled,
    );
    expect(undoRes.outcome).toBe("applied");
    expect(canonicalJson(session.snapshot().scene)).toBe(initialJson);
    expect(session.history?.redoTarget()).toBe(g3.txnId);

    const redoRes = unwrap(
      await unwrap(session.submit([{ op: "history.redo", txnId: g3.txnId }])).settled,
    );
    expect(redoRes.outcome).toBe("applied");
    expect(canonicalJson(session.snapshot().scene)).toBe(finalJson);
    expect(session.history?.redoTarget()).toBeNull();
    await session.close();
  });

  it("a new ordinary transaction after an undo clears the redo target", async () => {
    const session = await openSession(createMemoryBackend());
    const r1 = unwrap(session.submit([{ op: "node.add", node: makeNode("a") }]));
    unwrap(await r1.settled);
    unwrap(await unwrap(session.submit([{ op: "history.undo", txnId: r1.txnId }])).settled);
    expect(session.history?.redoTarget()).toBe(r1.txnId);

    unwrap(await unwrap(session.submit([{ op: "node.add", node: makeNode("b") }])).settled);
    expect(session.history?.redoTarget()).toBeNull();
    await session.close();
  });

  it("persists undo and redo targets across IndexedDB reopen", async () => {
    const factory = new IDBFactory();
    const s1 = await openSession(createIndexedDbBackend({ factory }));
    const r1 = unwrap(s1.submit([{ op: "node.add", node: makeNode("a") }]));
    const r2 = unwrap(
      s1.submit([{ op: "field.set", target: "node", id: "a", path: ["x"], value: 1 }]),
    );
    await Promise.all([r1.settled, r2.settled]);
    unwrap(await unwrap(s1.submit([{ op: "history.undo", txnId: r2.txnId }])).settled);
    await s1.close();

    const s2 = await openSession(createIndexedDbBackend({ factory }));
    expect(s2.history?.undoTarget()).toBe(r1.txnId);
    expect(s2.history?.redoTarget()).toBe(r2.txnId);
    unwrap(await unwrap(s2.submit([{ op: "history.redo", txnId: r2.txnId }])).settled);
    expect(s2.snapshot().scene.nodes.find((n) => n.id === "a")?.props["x"]).toBe(1);
    expect(s2.history?.undoTarget()).toBe(r2.txnId);
    expect(s2.history?.redoTarget()).toBeNull();
    await s2.close();
  });

  it("rejects non-target history ops with RULE_VIOLATION and mixed history ops with VALIDATION", async () => {
    const session = await openSession(createMemoryBackend());
    const r1 = unwrap(session.submit([{ op: "node.add", node: makeNode("a") }]));
    const r2 = unwrap(
      session.submit([{ op: "field.set", target: "node", id: "a", path: ["x"], value: 1 }]),
    );
    await Promise.all([r1.settled, r2.settled]);

    const wrongUndo = session.submit([{ op: "history.undo", txnId: r1.txnId }]);
    expect(wrongUndo.ok).toBe(false);
    if (!wrongUndo.ok) expect(wrongUndo.problem.code).toBe("RULE_VIOLATION");

    const wrongRedo = session.submit([{ op: "history.redo", txnId: r2.txnId }]);
    expect(wrongRedo.ok).toBe(false);
    if (!wrongRedo.ok) expect(wrongRedo.problem.code).toBe("RULE_VIOLATION");

    const mixed: Op[] = [
      { op: "history.undo", txnId: r2.txnId },
      { op: "node.add", node: makeNode("b") },
    ];
    const mixedRes = session.submit(mixed);
    expect(mixedRes.ok).toBe(false);
    if (!mixedRes.ok) expect(mixedRes.problem.code).toBe("VALIDATION");
    await session.close();
  });

  it("RV13-03 & RV13-12: two-step stack and repeated undo/redo/undo cycles work cleanly", async () => {
    const session = await openSession(createMemoryBackend());
    unwrap(await unwrap(session.submit([{ op: "node.add", node: makeNode("a") }])).settled);
    const t1 = unwrap(
      session.submit([{ op: "field.set", target: "node", id: "a", path: ["x"], value: 1 }]),
    );
    const t2 = unwrap(
      session.submit([{ op: "field.set", target: "node", id: "a", path: ["x"], value: 2 }]),
    );
    await Promise.all([t1.settled, t2.settled]);

    unwrap(await unwrap(session.submit([{ op: "history.undo", txnId: t2.txnId }])).settled);
    unwrap(await unwrap(session.submit([{ op: "history.undo", txnId: t1.txnId }])).settled);
    expect(session.history?.redoTarget()).toBe(t1.txnId);

    unwrap(await unwrap(session.submit([{ op: "history.redo", txnId: t1.txnId }])).settled);
    expect(session.history?.redoTarget()).toBe(t2.txnId);
    unwrap(await unwrap(session.submit([{ op: "history.redo", txnId: t2.txnId }])).settled);
    expect(session.snapshot().scene.nodes.find((n) => n.id === "a")?.props["x"]).toBe(2);

    // Second undo cycle on t2
    const u2Again = unwrap(
      await unwrap(session.submit([{ op: "history.undo", txnId: t2.txnId }])).settled,
    );
    expect(u2Again.outcome).toBe("applied");
    expect(session.snapshot().scene.nodes.find((n) => n.id === "a")?.props["x"]).toBe(1);
    await session.close();
  });

  it("RV13-04: redo of a node creation succeeds repeatedly without tombstone collision", async () => {
    const session = await openSession(createMemoryBackend());
    const addA = unwrap(session.submit([{ op: "node.add", node: makeNode("a") }]));
    unwrap(await addA.settled);
    const afterAdd = canonicalJson(session.snapshot().scene);

    for (let cycle = 0; cycle < 2; cycle += 1) {
      const undoRes = unwrap(
        await unwrap(session.submit([{ op: "history.undo", txnId: addA.txnId }])).settled,
      );
      expect(undoRes.outcome).toBe("applied");
      expect(session.snapshot().scene.nodes).toHaveLength(0);

      const redoRes = unwrap(
        await unwrap(session.submit([{ op: "history.redo", txnId: addA.txnId }])).settled,
      );
      expect(redoRes.outcome).toBe("applied");
      expect(canonicalJson(session.snapshot().scene)).toBe(afterAdd);
    }
    await session.close();
  });

  it("RV13-06 & R-24: oversized undoGroup (150 ops) and 200-op single inverse undo/redo cleanly", async () => {
    const session = await openSession(createMemoryBackend());
    unwrap(await unwrap(session.submit([{ op: "node.add", node: makeNode("a") }])).settled);
    const beforeGroup = canonicalJson(session.snapshot().scene);

    const makePropsOps = (start: number, count: number): Op[] =>
      Array.from({ length: count }, (_, i) => ({
        op: "field.set" as const,
        target: "node" as const,
        id: "a",
        path: [`p${String(start + i)}`],
        value: start + i,
      }));

    const r1 = unwrap(session.submit(makePropsOps(0, 50), { undoGroup: "g-big" }));
    const r2 = unwrap(session.submit(makePropsOps(50, 50), { undoGroup: "g-big" }));
    const r3 = unwrap(session.submit(makePropsOps(100, 50), { undoGroup: "g-big" }));
    await Promise.all([r1.settled, r2.settled, r3.settled]);
    const afterGroup = canonicalJson(session.snapshot().scene);

    const undoRes = unwrap(
      await unwrap(session.submit([{ op: "history.undo", txnId: r3.txnId }])).settled,
    );
    expect(undoRes.outcome).toBe("applied");
    expect(canonicalJson(session.snapshot().scene)).toBe(beforeGroup);

    const redoRes = unwrap(
      await unwrap(session.submit([{ op: "history.redo", txnId: r3.txnId }])).settled,
    );
    expect(redoRes.outcome).toBe("applied");
    expect(canonicalJson(session.snapshot().scene)).toBe(afterGroup);

    // 100-node transaction produces 200 inverse ops (R-24 2x limit)
    const add100: Op[] = Array.from({ length: 100 }, (_, i) => ({
      op: "node.add" as const,
      node: makeNode(`n${String(i)}`),
    }));
    const bigAdd = unwrap(session.submit(add100));
    unwrap(await bigAdd.settled);
    const set100: Op[] = Array.from({ length: 100 }, (_, i) => ({
      op: "node.lock" as const,
      id: `n${String(i)}`,
      locked: true,
    }));
    const lock100 = unwrap(session.submit(set100));
    unwrap(await lock100.settled);
    const undoLock = unwrap(
      await unwrap(session.submit([{ op: "history.undo", txnId: lock100.txnId }])).settled,
    );
    expect(undoLock.outcome).toBe("applied");
    await session.close();
  });

  it("RV13-07 & RV13-11: retrying noop undo or grouped redo after IndexedDB reopen returns identical settlement and affected", async () => {
    const factory = new IDBFactory();
    let limit = 1;
    const rules = makeRules({ wipLimitOnColA: () => limit });
    const s1 = await openSession(createIndexedDbBackend({ factory }), "owner", rules);
    unwrap(
      await unwrap(
        s1.submit([
          { op: "node.add", node: makeNode("colA") },
          { op: "node.add", node: makeNode("c1", "colA", "a") },
        ]),
      ).settled,
    );
    const moveOut = unwrap(s1.submit([{ op: "node.place", id: "c1", parentId: null, order: "c" }]));
    unwrap(await moveOut.settled);

    limit = 0;
    const noopFirst = unwrap(
      await unwrap(s1.submit([{ op: "history.undo", txnId: moveOut.txnId }], { txnId: "retry-u" }))
        .settled,
    );
    expect(noopFirst.outcome).toBe("noop");
    await s1.close();

    const s2 = await openSession(createIndexedDbBackend({ factory }), "owner", rules);
    const noopRetried = unwrap(
      await unwrap(s2.submit([{ op: "history.undo", txnId: moveOut.txnId }], { txnId: "retry-u" }))
        .settled,
    );
    expect(noopRetried).toEqual(noopFirst);

    // Grouped redo affected preservation across reopen
    limit = 10;
    unwrap(await unwrap(s2.submit([{ op: "node.add", node: makeNode("n2") }])).settled);
    const g1 = unwrap(
      s2.submit([{ op: "field.set", target: "node", id: "colA", path: ["x"], value: 1 }], {
        undoGroup: "g-aff",
      }),
    );
    const g2 = unwrap(
      s2.submit([{ op: "field.set", target: "node", id: "n2", path: ["y"], value: 2 }], {
        undoGroup: "g-aff",
      }),
    );
    await Promise.all([g1.settled, g2.settled]);
    unwrap(await unwrap(s2.submit([{ op: "history.undo", txnId: g2.txnId }])).settled);
    const redoFirst = unwrap(
      s2.submit([{ op: "history.redo", txnId: g2.txnId }], { txnId: "retry-redo" }),
    );
    const redoFirstSettled = unwrap(await redoFirst.settled);
    expect(redoFirst.affected).toEqual(["colA", "n2"]);
    await s2.close();

    const s3 = await openSession(createIndexedDbBackend({ factory }), "owner", rules);
    const redoRetried = unwrap(
      s3.submit([{ op: "history.redo", txnId: g2.txnId }], { txnId: "retry-redo" }),
    );
    expect(redoRetried.affected).toEqual(["colA", "n2"]);
    expect(unwrap(await redoRetried.settled)).toEqual(redoFirstSettled);
    await s3.close();
  });

  it("enforces the shared undo limit, actor ownership, and rollback notifications", async () => {
    const backend = createMemoryBackend();
    const sAlice = await openSession(backend, "alice");
    unwrap(await unwrap(sAlice.submit([{ op: "node.add", node: makeNode("a") }])).settled);
    for (let i = 0; i < MAX_UNDO_WINDOW; i += 1) {
      unwrap(
        await unwrap(
          sAlice.submit([{ op: "field.set", target: "node", id: "a", path: ["k"], value: i }]),
        ).settled,
      );
    }
    for (let i = 0; i < MAX_UNDO_WINDOW; i += 1) {
      const target = sAlice.history?.undoTarget();
      expect(target).not.toBeNull();
      unwrap(await unwrap(sAlice.submit([{ op: "history.undo", txnId: target! }])).settled);
    }
    // The original node.add is outside the shared-limit ordinary undo window.
    expect(sAlice.history?.undoTarget()).toBeNull();
    await sAlice.close();

    // Another actor's newer ordinary commit hides earlier actor's undoTarget
    const sBob = await openSession(backend, "bob");
    unwrap(
      await unwrap(
        sBob.submit([{ op: "field.set", target: "node", id: "a", path: ["b"], value: 1 }]),
      ).settled,
    );
    await sBob.close();
    const sAlice2 = await openSession(backend, "alice");
    expect(sAlice2.history?.undoTarget()).toBeNull();
    await sAlice2.close();

    // Rollback on failed undo restores undoTarget/redoTarget and notifies listeners
    let failUndoWrite = false;
    const failingBackend = createMemoryBackend({
      fail: (group) => (group === "applyTransaction" && failUndoWrite ? "UNAVAILABLE" : null),
    });
    const sFail = await openSession(failingBackend);
    const add = unwrap(sFail.submit([{ op: "node.add", node: makeNode("x") }]));
    unwrap(await add.settled);
    const targetCalls = vi.fn();
    sFail.history?.subscribe(targetCalls);
    failUndoWrite = true;
    const failedUndo = await unwrap(sFail.submit([{ op: "history.undo", txnId: add.txnId }]))
      .settled;
    expect(failedUndo.ok).toBe(false);
    expect(sFail.history?.undoTarget()).toBe(add.txnId);
    expect(sFail.history?.redoTarget()).toBeNull();
    expect(targetCalls.mock.calls.length).toBeGreaterThanOrEqual(2);
    await sFail.close();
  });

  it("RV13-16: completed Bob redo does not hide Alice redo after reopen", async () => {
    const backend = createMemoryBackend();
    let session = await openSession(backend, "seed");
    unwrap(await unwrap(session.submit([{ op: "node.add", node: makeNode("a") }])).settled);
    await session.close();
    session = await openSession(backend, "bob");
    const b = unwrap(
      session.submit([{ op: "field.set", target: "node", id: "a", path: ["x"], value: 1 }]),
    );
    unwrap(await b.settled);
    await session.close();
    session = await openSession(backend, "alice");
    const a = unwrap(
      session.submit([{ op: "field.set", target: "node", id: "a", path: ["x"], value: 2 }]),
    );
    unwrap(await a.settled);
    unwrap(await unwrap(session.submit([{ op: "history.undo", txnId: a.txnId }])).settled);
    await session.close();
    session = await openSession(backend, "bob");
    unwrap(await unwrap(session.submit([{ op: "history.undo", txnId: b.txnId }])).settled);
    unwrap(await unwrap(session.submit([{ op: "history.redo", txnId: b.txnId }])).settled);
    await session.close();
    session = await openSession(backend, "alice");
    expect(session.history!.redoTarget()).toBe(a.txnId);
    unwrap(await unwrap(session.submit([{ op: "history.redo", txnId: a.txnId }])).settled);
    expect(session.snapshot().scene.nodes[0]?.props["x"]).toBe(2);
    await session.close();
  });

  it.each(["alice", "bob"])(
    "RV13-17: an intervening %s record splits a reused group",
    async (middleActor) => {
      const backend = createMemoryBackend();
      let session = await openSession(backend, "alice");
      unwrap(await unwrap(session.submit([{ op: "node.add", node: makeNode("a") }])).settled);
      const first = unwrap(
        session.submit([{ op: "field.set", target: "node", id: "a", path: ["x"], value: 1 }], {
          undoGroup: "g",
        }),
      );
      unwrap(await first.settled);
      await session.close();
      session = await openSession(backend, middleActor);
      const middle = unwrap(
        session.submit([{ op: "field.set", target: "node", id: "a", path: ["x"], value: 2 }], {
          undoGroup: "h",
        }),
      );
      unwrap(await middle.settled);
      await session.close();
      session = await openSession(backend, "alice");
      const last = unwrap(
        session.submit([{ op: "field.set", target: "node", id: "a", path: ["x"], value: 3 }], {
          undoGroup: "g",
        }),
      );
      unwrap(await last.settled);
      unwrap(await unwrap(session.submit([{ op: "history.undo", txnId: last.txnId }])).settled);
      expect(session.snapshot().scene.nodes[0]?.props["x"]).toBe(2);
      const loaded = unwrap(await backend.load("board"))!;
      expect(loaded.journal.find((r) => r.txnId === first.txnId)?.undoneBy).toBeUndefined();
      expect(loaded.journal.find((r) => r.txnId === middle.txnId)?.undoneBy).toBeUndefined();
      await session.close();
    },
  );

  it("RV13-18: independent core model check over a bounded actor/group/reopen sample", async () => {
    type Actor = "alice" | "bob";
    interface Entry {
      actor: Actor;
      group: string | undefined;
      ids: string[];
      active: boolean;
    }
    interface Reference {
      entries: Entry[];
      snapshots: Record<string, number>[];
      cursor: number;
    }
    const seed = 20261129;
    const sequences = 100;
    const random = seeded(seed);
    const factory = new IDBFactory();
    let grouped = 0,
      switches = 0,
      undos = 0,
      redos = 0,
      reopens = 0;
    for (let run = 0; run < sequences; run++) {
      const boardId = `oracle-${String(run)}`;
      const backend = run < 20 ? createIndexedDbBackend({ factory }) : createMemoryBackend();
      const rules = makeRules();
      const clock = makeClock().clock;
      const open = async (actorId: string) =>
        unwrap(
          await createLocalAdapter({ backend, rules, clock, actorId, tabId: "oracle" }).open({
            boardId,
          }),
        );
      let session = await open("seed");
      const base = {
        format: "blanco" as const,
        version: 1 as const,
        id: boardId,
        title: "",
        nodes: [makeNode("a")],
        edges: [],
        assets: [],
      };
      unwrap(await unwrap(session.submit([{ op: "node.add", node: makeNode("a") }])).settled);
      await session.close();
      let actor: Actor = "alice";
      session = await open(actor);
      const references: Record<Actor, Reference> = {
        alice: { entries: [], snapshots: [{}], cursor: 0 },
        bob: { entries: [], snapshots: [{}], cursor: 0 },
      };
      const boardEntries: Entry[] = [];
      let lastOrdinary: Entry | undefined;
      let serial = 0;
      const trace: string[] = [];
      const targets = () => {
        const top = boardEntries.findLast((entry) => entry.active);
        const ref = references[actor];
        return {
          undo: top?.actor === actor ? (top.ids.at(-1) ?? null) : null,
          redo: ref.entries[ref.cursor]?.ids.at(-1) ?? null,
        };
      };
      const check = (): void => {
        const label = `seed=${String(seed)} run=${String(run)} trace=${trace.join("; ")}`;
        const expected = {
          ...base,
          nodes: [
            {
              ...makeNode("a"),
              createdBy: "seed",
              props: {
                ...references.alice.snapshots[references.alice.cursor],
                ...references.bob.snapshots[references.bob.cursor],
              },
            },
          ],
        };
        expect(canonicalJson(session.snapshot().scene), label).toBe(canonicalJson(expected));
        const expectedTargets = targets();
        expect(session.history!.undoTarget(), label).toBe(expectedTargets.undo);
        expect(session.history!.redoTarget(), label).toBe(expectedTargets.redo);
      };
      try {
        check();
        for (let step = 0; step < 40; step++) {
          // A fixed deep/grouped prefix guarantees coverage; the rest varies from a reproducible seed.
          const prefix = ["do", "do", "do", "undo", "undo", "redo", "reopen", "redo"] as const;
          const roll = random();
          const action =
            step < prefix.length
              ? (prefix[step] ?? "do")
              : roll < 0.45
                ? "do"
                : roll < 0.66
                  ? "undo"
                  : roll < 0.82
                    ? "redo"
                    : roll < 0.92
                      ? "switch"
                      : "reopen";
          if (action === "switch") {
            await session.close();
            actor = actor === "alice" ? "bob" : "alice";
            session = await open(actor);
            switches++;
            trace.push(`switch ${actor}`);
          } else if (action === "reopen") {
            await session.close();
            session = await open(actor);
            reopens++;
            trace.push("reopen");
          } else if (action === "do") {
            const group =
              step < 2
                ? "g"
                : step === 2
                  ? "h"
                  : random() < 0.7
                    ? random() < 0.5
                      ? "g"
                      : "h"
                    : undefined;
            const id = `r${String(run)}-t${String(++serial)}`;
            const key = `${actor}-f${String(serial % 4)}`;
            trace.push(`do ${actor} ${id} ${group ?? "-"} ${key}=${String(serial)}`);
            // The oracle computes the expected edit itself and truncates both actors' redo cursors.
            for (const ref of Object.values(references)) {
              ref.entries.splice(ref.cursor);
              ref.snapshots.splice(ref.cursor + 1);
            }
            const ref = references[actor];
            const next = { ...ref.snapshots[ref.cursor], [key]: serial };
            if (
              group !== undefined &&
              lastOrdinary?.active &&
              lastOrdinary.actor === actor &&
              lastOrdinary.group === group
            ) {
              lastOrdinary.ids.push(id);
              ref.snapshots[ref.cursor] = next;
              grouped++;
            } else {
              const entry: Entry = { actor, group, ids: [id], active: true };
              boardEntries.push(entry);
              ref.entries.push(entry);
              ref.snapshots.push(next);
              ref.cursor++;
              lastOrdinary = entry;
            }
            const result = unwrap(
              session.submit(
                [{ op: "field.set", target: "node", id: "a", path: [key], value: serial }],
                { txnId: id, ...(group === undefined ? {} : { undoGroup: group }) },
              ),
            );
            expect(unwrap(await result.settled).outcome).toBe("applied");
          } else {
            const expected = targets();
            const target = action === "undo" ? expected.undo : expected.redo;
            trace.push(`${action} ${actor} ${target ?? "unavailable"}`);
            // Availability comes from the oracle. Never let an implementation null target suppress a transition.
            check();
            if (target !== null) {
              const ref = references[actor];
              if (action === "undo") {
                ref.entries[ref.cursor - 1]!.active = false;
                ref.cursor--;
                undos++;
              } else {
                ref.entries[ref.cursor]!.active = true;
                ref.cursor++;
                redos++;
              }
              lastOrdinary = undefined;
              const result = unwrap(
                session.submit([
                  { op: action === "undo" ? "history.undo" : "history.redo", txnId: target },
                ]),
              );
              expect(unwrap(await result.settled).outcome).toBe("applied");
            }
          }
          check();
        }
      } catch (cause) {
        throw new Error(`seed=${String(seed)} run=${String(run)} trace=${trace.join("; ")}`, {
          cause,
        });
      } finally {
        await session.close();
      }
    }
    for (const count of [grouped, switches, undos, redos, reopens])
      expect(count).toBeGreaterThan(0);
  });
});
