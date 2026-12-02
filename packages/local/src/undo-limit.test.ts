import { IDBFactory } from "fake-indexeddb";
import { expect, it } from "vitest";
import { HISTORY_STACK_LIMIT, type Op, type Result, type SceneNode } from "@blanco/model";
import { coreRules, coreShapes, createRuleSet } from "@blanco/rules";
import type { Settlement } from "@blanco/session";
import { createLocalAdapter } from "./adapter";
import { createIndexedDbBackend } from "./idb-backend";
import { MAX_UNDO_WINDOW } from "./undo";

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

it("OD2-06, R-25: the local undo window uses the shared history limit", () => {
  expect(MAX_UNDO_WINDOW).toBe(HISTORY_STACK_LIMIT);
});

it("OD2-06, R-25: local undo reaches the shared cap and the older receipt survives reopen", async () => {
  const factory = new IDBFactory();
  const rect = coreShapes.find(({ type }) => type === "core.rect");
  if (!rect) throw new Error("Missing core rectangle");
  const node: SceneNode = {
    ...rect.defaults(),
    id: "card",
    type: "core.rect",
    v: 1,
    order: "h",
    parentId: null,
    assetIds: [],
  };
  const rules = unwrap(createRuleSet({ shapes: coreShapes, rules: [coreRules] }));
  const open = async () =>
    unwrap(
      await createLocalAdapter({
        backend: createIndexedDbBackend({ factory }),
        clock: { now: () => 1_000, every: () => () => undefined },
        actorId: "owner",
        tabId: "tab",
        rules,
      }).open({ boardId: "board" }),
    );
  const oldest: Op = { op: "node.add", node };
  const oldestId = "older-than-undo-window";
  const session = await open();
  let oldestSettlement: Settlement;
  try {
    oldestSettlement = unwrap(await unwrap(session.submit([oldest], { txnId: oldestId })).settled);
    const moves: string[] = [];
    for (let i = 1; i <= HISTORY_STACK_LIMIT; i += 1) {
      const move = unwrap(
        session.submit([
          {
            op: "node.place",
            id: node.id,
            parentId: null,
            order: node.order,
            pose: { ...node.pose, x: node.pose.x + i },
          },
        ]),
      );
      expect(unwrap(await move.settled).outcome).toBe("applied");
      moves.push(move.txnId);
    }
    for (const txnId of moves.toReversed()) {
      expect(session.history?.undoTarget()).toBe(txnId);
      const undo = unwrap(session.submit([{ op: "history.undo", txnId }]));
      expect(unwrap(await undo.settled).outcome).toBe("applied");
    }
    expect(session.history?.undoTarget()).toBeNull();
    expect(session.submit([{ op: "history.undo", txnId: oldestId }])).toMatchObject({
      ok: false,
      problem: { code: "RULE_VIOLATION" },
    });
    expect(session.snapshot().scene.nodes).toEqual([{ ...node, createdBy: "owner" }]);
  } finally {
    await session.close();
  }

  const reopened = await open();
  try {
    const beforeRetry = reopened.snapshot();
    const retry = unwrap(reopened.submit([oldest], { txnId: oldestId }));
    expect(unwrap(await retry.settled)).toEqual(oldestSettlement);
    expect(reopened.snapshot()).toEqual(beforeRetry);
  } finally {
    await reopened.close();
  }
});
