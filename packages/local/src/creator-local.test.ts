import { expect, it } from "vitest";
import { type Result, type SceneNode } from "@blanco/model";
import { coreRules, coreShapes, createRuleSet } from "@blanco/rules";
import { createLocalAdapter } from "./adapter";
import { createMemoryBackend } from "./memory-backend";

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

it("R-28 G-15 hard rules 9 and 11: local creates and copies record the local actor", async () => {
  const backend = createMemoryBackend();
  const rules = value(createRuleSet({ shapes: coreShapes, rules: [coreRules] }));
  const adapter = createLocalAdapter({
    backend,
    actorId: "local-author",
    tabId: "tab",
    clock: { now: () => 0, every: () => () => undefined },
    rules,
  });
  const session = value(await adapter.open({ boardId: "board" }));
  const sticky = {
    id: "new-sticky",
    type: "core.sticky",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 160, h: 160, r: 0 },
    props: { color: "yellow" },
    texts: { body: "new" },
    assetIds: [],
  } satisfies SceneNode;
  try {
    const receipt = value(
      session.submit([
        { op: "node.add", node: sticky },
        { op: "node.add", node: { ...sticky, id: "copied", createdBy: "previous-author" } },
      ]),
    );
    value(await receipt.settled);
    expect(value(await backend.load("board"))?.scene.nodes).toMatchObject([
      { id: "new-sticky", createdBy: "local-author" },
      { id: "copied", createdBy: "local-author" },
    ]);
    value(await value(session.submit([{ op: "history.undo", txnId: receipt.txnId }])).settled);
    expect(session.snapshot().scene.nodes).toEqual([]);
    value(await value(session.submit([{ op: "history.redo", txnId: receipt.txnId }])).settled);
    expect(session.snapshot().scene.nodes.map((node) => node.createdBy)).toEqual([
      "local-author",
      "local-author",
    ]);
  } finally {
    await session.close();
  }
});
