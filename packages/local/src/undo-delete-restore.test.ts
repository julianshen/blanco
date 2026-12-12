import type { Op, Result, SceneEdge, SceneNode } from "@blanco/model";
import { coreRules, coreShapes, createRuleSet } from "@blanco/rules";
import type { Session, SubmitOptions } from "@blanco/session";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createLocalAdapter } from "./adapter";
import { createMemoryBackend } from "./memory-backend";
import { planHistoryOp } from "./undo";

const boardId = "board";
const actorId = "owner";

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

function node(id: string): SceneNode {
  return {
    id,
    type: "core.sticky",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 160, h: 160, r: 0 },
    props: { color: "yellow" },
    texts: { body: id },
    assetIds: [],
  };
}

let backend: ReturnType<typeof createMemoryBackend>;
let session: Session;

beforeEach(async () => {
  backend = createMemoryBackend();
  session = unwrap(
    await createLocalAdapter({
      backend,
      clock: { now: () => 1_000, every: () => () => undefined },
      actorId,
      tabId: "tab",
      rules: unwrap(createRuleSet({ shapes: coreShapes, rules: [coreRules] })),
    }).open({ boardId }),
  );
});

afterEach(async () => {
  await session.close();
});

async function submit(ops: readonly Op[], options?: SubmitOptions) {
  const receipt = unwrap(session.submit(ops, options));
  const settlement = unwrap(await receipt.settled);
  expect(settlement.outcome).toBe("applied");
  expect(settlement.skipped).toEqual([]);
  return receipt.txnId;
}

it("restores a deleted source with its dangling object link through Undo and Redo", async () => {
  const source = node("source");
  const link = { kind: "node", id: "target" };
  await submit([
    { op: "node.add", node: { ...source, props: { ...source.props, link } } },
    { op: "node.add", node: node("target") },
  ]);
  await submit([{ op: "node.remove", id: "target" }]);
  const original = session.snapshot().scene.nodes;
  const deletion = await submit([{ op: "node.remove", id: source.id }]);
  await submit([{ op: "history.undo", txnId: deletion }]);
  expect(session.snapshot().scene.nodes).toEqual(original);
  await submit([{ op: "history.redo", txnId: deletion }]);
  expect(session.snapshot().scene.nodes).toEqual([]);
});

it("TASK-126 hard rule 5: local Undo of a node delete restores its original record and ID", async () => {
  await submit([{ op: "node.add", node: node("note") }]);
  const original = session.snapshot().scene.nodes;
  const deleted = await submit([{ op: "node.remove", id: "note" }]);
  expect(session.snapshot().scene.nodes).toEqual([]);
  await submit([{ op: "history.undo", txnId: deleted }]);
  expect(session.snapshot().scene.nodes).toEqual(original);
  expect(session.snapshot().scene.nodes[0]?.id).toBe("note");
});

it("TASK-126 hard rule 5: local Undo of an edge delete restores its original record and ID", async () => {
  const connector: SceneEdge = {
    id: "connector",
    type: "core.connector",
    v: 1,
    order: "h",
    a: { kind: "point", x: 5, y: 8 },
    b: { kind: "point", x: 32, y: 55 },
    props: { route: "straight", endArrow: "arrow" },
    texts: { label: "Original connection" },
  };
  await submit([{ op: "edge.put", ...connector }]);
  const deleted = await submit([{ op: "edge.remove", id: connector.id }]);
  expect(session.snapshot().scene.edges).toEqual([]);
  await submit([{ op: "history.undo", txnId: deleted }]);
  expect(session.snapshot().scene.edges).toEqual([connector]);
});

it("TASK-126 hard rules 5 and 10: ordinary node.add cannot reuse a tombstone before or after unrelated Undo", async () => {
  await submit([{ op: "node.add", node: node("deleted") }]);
  await submit([{ op: "node.remove", id: "deleted" }]);
  const reuse: Op = { op: "node.add", node: node("deleted") };
  expect(session.submit([reuse])).toMatchObject({ ok: false, problem: { code: "DELETED" } });

  const unrelated = await submit([{ op: "node.add", node: node("unrelated") }]);
  await submit([{ op: "history.undo", txnId: unrelated }]);
  expect(session.submit([reuse])).toMatchObject({ ok: false, problem: { code: "DELETED" } });
  expect(session.snapshot().scene.nodes).toEqual([]);
});

it("TASK-126 hard rules 5 and 10: Undo exempts only the IDs deleted by the reversed transaction or contiguous group", async () => {
  await submit([
    { op: "node.add", node: node("older") },
    { op: "node.add", node: node("single") },
    { op: "node.add", node: node("first") },
    { op: "node.add", node: node("last") },
  ]);
  await submit([{ op: "node.remove", id: "older" }], { undoGroup: "delete" });
  const single = await submit([{ op: "node.remove", id: "single" }]);
  const plan = async (txnId: string) => {
    const stored = unwrap(await backend.load(boardId));
    if (!stored) throw new Error("Missing persisted board");
    const planned = planHistoryOp({ op: "history.undo", txnId }, stored.journal, actorId);
    if (!planned) throw new Error("Missing Undo plan");
    return planned;
  };
  expect((await plan(single)).exemptTombstoneIds).toEqual(new Set(["single"]));

  await submit([{ op: "node.remove", id: "first" }], { undoGroup: "delete" });
  const last = await submit([{ op: "node.remove", id: "last" }], { undoGroup: "delete" });
  expect((await plan(last)).exemptTombstoneIds).toEqual(new Set(["first", "last"]));
  await submit([{ op: "history.undo", txnId: last }]);
  expect(
    session
      .snapshot()
      .scene.nodes.map(({ id }) => id)
      .sort(),
  ).toEqual(["first", "last"]);
});
