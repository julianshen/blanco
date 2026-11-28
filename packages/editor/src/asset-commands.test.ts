import { describe, expect, it } from "vitest";
import type { Op, Scene, SceneAsset } from "@blanco/model";
import { coreRules, coreShapes, createRuleSet, runTransaction } from "@blanco/rules";
import type { Session } from "@blanco/session";
import { createEditor } from "./create-editor";

describe("TASK-30 core.asset.insert", () => {
  it("D-02: inserts a core.image with asset.attach, node.add, and node.assets in one transaction", async () => {
    const rulesRes = createRuleSet({ shapes: coreShapes, rules: [coreRules] });
    if (!rulesRes.ok) throw new Error(rulesRes.problem.message);

    const assetMeta: SceneAsset = {
      id: "a1",
      sha256: "0".repeat(64),
      name: "photo.png",
      mediaType: "image/png",
      size: 25,
      width: 120,
      height: 80,
    };

    let scene: Scene = {
      format: "blanco",
      version: 1,
      id: "b1",
      title: "b1",
      nodes: [],
      edges: [],
      assets: [],
    };
    let seq = 0;

    const session: Session = {
      boardId: "b1",
      role: "owner",
      capabilities: ["assets"],
      snapshot: () => ({ seq, epoch: 0, pendingIds: [], scene }),
      status: () => ({ kind: "local", durable: true }),
      submit(ops: readonly Op[]) {
        const res = runTransaction(rulesRes.value, {
          context: { scene, actorId: "u1", role: "owner", now: 100, readPrivate: () => undefined },
          ops,
          env: {
            requestId: "r1",
            assetInfo: (id) => (id === "a1" ? assetMeta : undefined),
          },
        });
        if (!res.ok) return res;
        scene = res.value.applied.scene;
        seq += 1;
        return {
          ok: true,
          value: {
            txnId: "r1",
            affected: res.value.applied.affected,
            local: "persisted" as const,
            settled: Promise.resolve({
              ok: true,
              value: { seq, epoch: 0, outcome: "applied", skipped: [] },
            }),
          },
        };
      },
      subscribe: () => () => undefined,
      subscribeStatus: () => () => undefined,
      text: () => {
        throw new Error("unused");
      },
      assets: {
        stage: () => Promise.resolve({ ok: true, value: { assetId: "a1" } }),
        status: (id) => (id === "a1" ? "ready" : "unavailable"),
        retry: () => Promise.resolve({ ok: true, value: { assetId: "a1" } }),
        read: () =>
          Promise.resolve({
            ok: false,
            problem: { code: "NOT_FOUND", message: "unused", requestId: "r", retryable: false },
          }),
      },
      close: () => Promise.resolve(),
    };

    let idSeq = 0;
    const editor = createEditor(session, {
      plugins: [],
      newId: () => `id-${String(++idSeq)}`,
    });

    expect(editor.availability("core.asset.insert", { assetId: "a1" }).available).toBe(true);
    expect(editor.availability("core.asset.insert", { assetId: "missing" }).available).toBe(false);

    const outcome = editor.execute(
      "core.asset.insert",
      { assetId: "a1", pose: { x: 20, y: 30, w: 120, h: 80, r: 0 } },
      "toolbar",
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok && outcome.value.receipt) {
      const settled = await outcome.value.receipt.settled;
      expect(settled.ok).toBe(true);
    }

    expect(scene.assets).toEqual([assetMeta]);
    expect(scene.nodes).toHaveLength(1);
    expect(scene.nodes[0]).toMatchObject({
      type: "core.image",
      props: { assetId: "a1" },
      assetIds: ["a1"],
      pose: { x: 20, y: 30, w: 120, h: 80, r: 0 },
    });

    editor.dispose();
    await session.close();
  });
});
