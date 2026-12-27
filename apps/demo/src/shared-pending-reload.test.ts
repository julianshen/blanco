import { IDBFactory } from "fake-indexeddb";
import { expect, it } from "vitest";
import { collectRuleSet } from "@blanco/editor";
import { createIndexedDbPendingStore } from "@blanco/local";
import type { Result, SceneNode } from "@blanco/model";
import { createSharedAdapter } from "@blanco/shared-client";
import { createAuthority } from "@blanco/shared-client/testing";

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

const rules = must(collectRuleSet([]));
const scope = { boardId: "room", actorId: "alice" };
function card(id: string): SceneNode {
  const rect = rules.shape("core.rect");
  if (!rect) throw new Error("Missing rectangle");
  return { ...rect.defaults(), id, type: rect.type, v: 1, order: id, parentId: null, assetIds: [] };
}

function setup() {
  const factory = new IDBFactory();
  const store = () => createIndexedDbPendingStore({ factory, name: "pending" });
  const authority = createAuthority(
    {
      format: "blanco",
      version: 1,
      id: scope.boardId,
      title: "Room",
      nodes: [card("a")],
      edges: [],
      assets: [],
    },
    rules,
    { assets: {} },
  );
  async function open() {
    const adapter = createSharedAdapter({
      ...authority.options(scope.actorId),
      pendingStore: store(),
    });
    const session = must(await adapter.open({ boardId: scope.boardId }));
    await authority.flush();
    return session;
  }
  return { factory, store, authority, open };
}

// The pre-fix v2 writer stored "" for omitted descriptions and had no presence flag.
async function useOldJournal(factory: IDBFactory, id: string) {
  await new Promise<void>((resolve, reject) => {
    const request = factory.open("pending", 2);
    request.onerror = () => {
      reject(request.error ?? new Error("open"));
    };
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("journal", "readwrite");
      const journal = tx.objectStore("journal");
      const row = journal.get([scope.boardId, 1, id]);
      row.onsuccess = () => {
        const stored = row.result as Record<string, unknown>;
        delete stored["hasWireDescription"];
        journal.put(stored);
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error("journal"));
      };
    };
  });
}

it.each(["described", "old journal", "old journal text", "empty", "omitted", "text", "asset"])(
  "R8-J: replay the exact IndexedDB transaction once after losing its ACK (%s)",
  async (kind) => {
    const { factory, authority, store, open } = setup();
    const first = await open();
    const textEdit = kind === "text" || kind === "old journal text";
    if (textEdit) {
      const binding = first.text({ nodeId: "a", field: "label" });
      const start = binding.anchorAt(0);
      must(binding.replace(start, start, "hello"));
      binding.release();
    } else if (kind === "asset") {
      const file = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
      const { assetId } = must(await first.assets.stage(file, "image.png"));
      must(await first.assets.retry(assetId));
      must(first.submit([{ op: "asset.attach", assetId }], { description: "Attach photo" }));
    } else {
      must(
        first.submit([{ op: "node.add", node: card("b") }], {
          dependsOn: [],
          ...(kind === "omitted" ? {} : { description: kind === "empty" ? "" : "Create object" }),
        }),
      );
    }
    await expect.poll(() => authority.sent.length).toBe(1);
    await authority.flush((frame) => frame.t !== "ack");
    const original = authority.sent[0]!.txn;
    expect(original).not.toHaveProperty("dependsOn");
    if (kind === "empty") expect(original.description).toBe("");
    if (kind === "omitted" || textEdit) expect(original).not.toHaveProperty("description");
    if (textEdit) expect(original.ops[0]?.op).toBe("text.edit");
    const lost = authority.take((frame) => frame.t === "ack").frame;
    expect(lost).toMatchObject({ txnId: original.id, seq: 1, outcome: "applied" });
    expect(first.snapshot().seq).toBe(1);
    expect(first.outboxStatus().pending).toBe(1);
    await first.close();
    if (kind === "old journal" || kind === "old journal text")
      await useOldJournal(factory, original.id);

    const reopened = await open();
    try {
      await expect.poll(() => authority.sent.length).toBe(2);
      expect(authority.sent[1]?.txn).toStrictEqual(original);
      expect(authority.accepted).toHaveLength(1);
      const replay = authority.take((frame) => frame.t === "ack");
      expect(replay.frame).toEqual(lost);
      replay.deliver();
      await expect.poll(() => reopened.outboxStatus().pending).toBe(0);
      expect(reopened.snapshot().scene).toEqual(authority.scene());
      expect(must(await store().load(scope))).toEqual({ pending: [], drafts: [] });
    } finally {
      await reopened.close();
    }
  },
);

it("R8-J: the first send after an offline reload keeps the description, base and dependencies", async () => {
  const { authority, open, store } = setup();
  const first = await open();
  const parent = must(first.submit([{ op: "node.add", node: card("b") }]));
  await expect.poll(() => authority.sent.length).toBe(1);
  await authority.flush();
  must(await parent.settled);
  authority.disconnect(scope.actorId);
  const ops = [{ op: "node.remove", id: "b" }] as const;
  const options = { txnId: "offline", description: "Remove object", dependsOn: [parent.txnId] };
  must(first.submit(ops, options));
  await first.close();
  expect(authority.sent).toHaveLength(1);
  expect(must(await store().load(scope)).pending).toMatchObject([{ sent: false }]);
  const reopened = await open();
  try {
    await expect.poll(() => authority.sent.length).toBe(2);
    expect(authority.sent[1]?.txn).toStrictEqual({
      boardId: scope.boardId,
      epoch: 1,
      baseSeq: 1,
      id: options.txnId,
      ops,
      dependsOn: options.dependsOn,
      description: options.description,
    });
    await authority.flush();
    await expect.poll(() => reopened.outboxStatus().pending).toBe(0);
    expect(authority.accepted[1]?.description).toBe(options.description);
    expect(must(await store().load(scope)).pending).toEqual([]);
  } finally {
    await reopened.close();
  }
});
