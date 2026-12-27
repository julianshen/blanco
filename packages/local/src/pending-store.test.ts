import { IDBFactory, IDBObjectStore, IDBTransaction } from "fake-indexeddb";
import { expect, it, vi } from "vitest";
import type { Draft } from "@blanco/session";
import { createIndexedDbPendingStore } from "./index";
import { LOCAL_STORES } from "./store";

const scope = { boardId: "room", actorId: "a" };
const txn = {
  boardId: "room",
  epoch: 1,
  id: "id",
  baseSeq: 41,
  ops: [{ op: "node.remove", id: "card" }],
} as const;
const entry = { txn, normalized: txn.ops, inverse: [], submittedAt: 1, sent: false };
const draft: Draft = {
  id: "id",
  txnId: "id",
  epoch: 1,
  isolatedAt: 8,
  ops: txn.ops,
  affected: ["card"],
  texts: [{ at: { nodeId: "card", field: "title" }, text: "Copy" }],
  problem: { code: "DELETED", requestId: "id", retryable: false, message: "Gone" },
};

it("TASK44-C01: IndexedDB v1 upgrades to v2 without dropping existing rows", async () => {
  const factory = new IDBFactory();
  await new Promise<void>((resolve, reject) => {
    const request = factory.open("test", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const [name, def] of Object.entries(LOCAL_STORES)) {
        if (name !== "txnDrafts") db.createObjectStore(name, { keyPath: [...def.keyPath] });
      }
      request.transaction?.objectStore("settings").put({ key: "probe", value: "keep" });
    };
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
    request.onerror = () => {
      reject(request.error ?? new Error("open"));
    };
  });
  const store = createIndexedDbPendingStore({ factory, name: "test" });
  expect(await store.load(scope)).toMatchObject({ ok: true });
  expect(await inspect(factory, "settings", ["probe"])).toEqual({ key: "probe", value: "keep" });
});

it("TR-46 failure 2: IndexedDB restores original pending state and isolates it atomically by actor", async () => {
  const factory = new IDBFactory();
  const writer = createIndexedDbPendingStore({ factory, name: "test" });
  expect(await writer.queue(scope, entry)).toMatchObject({ ok: true });
  expect(await writer.markSent(scope, txn)).toMatchObject({ ok: true });
  const reopened = createIndexedDbPendingStore({ factory, name: "test" });
  expect(await reopened.load(scope)).toMatchObject({
    ok: true,
    value: { pending: [{ txn, sent: true }], drafts: [] },
  });
  expect(await reopened.load({ ...scope, actorId: "b" })).toMatchObject({
    ok: true,
    value: { pending: [], drafts: [] },
  });
  expect(await reopened.isolate(scope, draft)).toMatchObject({ ok: true });
  expect(await writer.load(scope)).toMatchObject({
    ok: true,
    value: { pending: [], drafts: [draft] },
  });
  expect(await inspect(factory, "txnDrafts", ["room", "a", 1, "id"])).toMatchObject({
    isolatedAt: draft.isolatedAt,
  });
  expect(await inspect(factory, "journal", ["room", 1, "id"])).toBeUndefined();
  expect(await inspect(factory, "outbox", ["room", 1, "id"])).toBeUndefined();
  expect(await inspect(factory, "drafts", ["room", "a", "card", "title"])).toMatchObject({
    text: "Copy",
    updatedAt: draft.isolatedAt,
    reason: "deleted-target",
  });
  expect(await writer.discard(scope, draft)).toMatchObject({ ok: true });
  expect(await reopened.load(scope)).toMatchObject({
    ok: true,
    value: { pending: [], drafts: [] },
  });
  expect(await inspect(factory, "drafts", ["room", "a", "card", "title"])).toBeUndefined();
});

async function inspect(factory: IDBFactory, store: string, key: IDBValidKey): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const open = factory.open("test", 2);
    open.onerror = () => {
      reject(open.error ?? new Error("open"));
    };
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction(store, "readonly");
      const request = transaction.objectStore(store).get(key);
      transaction.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      transaction.onabort = () => {
        db.close();
        reject(transaction.error ?? new Error("read"));
      };
    };
  });
}

it("R8-J: distinguish wire descriptions from display metadata and reject changed retries", async () => {
  const store = createIndexedDbPendingStore({ factory: new IDBFactory() });
  const displayOnly = { ...entry, description: "Local caption" };
  expect(await store.queue(scope, displayOnly)).toEqual({ ok: true, value: undefined });
  expect(await store.load(scope)).toStrictEqual({
    ok: true,
    value: { pending: [displayOnly], drafts: [] },
  });
  for (const description of ["", "Local caption"]) {
    expect(
      await store.queue(scope, { ...displayOnly, txn: { ...txn, description } }),
    ).toMatchObject({
      ok: false,
      problem: { code: "ID_REUSE" },
    });
  }
});

it("arch p22: another actor cannot overwrite or mutate a colliding outbox row", async () => {
  const factory = new IDBFactory();
  const store = createIndexedDbPendingStore({ factory, name: "test" });
  const other = { ...scope, actorId: "b" };
  expect(await store.queue(scope, entry)).toMatchObject({ ok: true });
  for (const result of [
    await store.queue(other, entry),
    await store.markSent(other, txn),
    await store.complete(other, txn),
    await store.isolate(other, draft),
  ])
    expect(result).toMatchObject({ ok: false, problem: { code: "ID_REUSE" } });
  expect(await store.load(scope)).toMatchObject({
    ok: true,
    value: { pending: [entry], drafts: [] },
  });
  expect(await store.load(other)).toMatchObject({ ok: true, value: { pending: [], drafts: [] } });
});

it("TASK44-C01: discarding one of two drafts for the same field preserves the survivor", async () => {
  const factory = new IDBFactory();
  const store = createIndexedDbPendingStore({ factory, name: "test" });
  expect(await store.queue(scope, entry)).toMatchObject({ ok: true });
  expect(await store.isolate(scope, draft)).toMatchObject({ ok: true });
  const secondTxn = { ...txn, id: "new", epoch: 2 };
  const second: Draft = {
    ...draft,
    id: "new",
    txnId: "new",
    epoch: 2,
    isolatedAt: 9,
    problem: { ...draft.problem, code: "STALE_EPOCH" },
    texts: [{ at: { nodeId: "card", field: "title" }, text: "Newer" }],
  };
  expect(await store.queue(scope, { ...entry, txn: secondTxn })).toMatchObject({ ok: true });
  expect(await store.isolate(scope, second)).toMatchObject({ ok: true });
  expect(await inspect(factory, "drafts", ["room", "a", "card", "title"])).toMatchObject({
    text: "Newer",
    reason: "old-epoch",
  });
  expect(await store.discard(scope, second)).toMatchObject({ ok: true });
  expect(await inspect(factory, "drafts", ["room", "a", "card", "title"])).toMatchObject({
    text: "Copy",
    reason: "deleted-target",
  });
  expect(await store.load(scope)).toMatchObject({
    ok: true,
    value: { pending: [], drafts: [draft] },
  });
});

it("TASK44-C01: an aborted field write leaves the outbox and journal intact", async () => {
  const factory = new IDBFactory();
  const store = createIndexedDbPendingStore({ factory, name: "test" });
  expect(await store.queue(scope, entry)).toMatchObject({ ok: true });
  const basePut = Reflect.get(IDBObjectStore.prototype, "put");
  const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    value: unknown,
    key?: IDBValidKey,
  ) {
    if (this.name === "drafts") throw new DOMException("full", "QuotaExceededError");
    return Reflect.apply(basePut, this, [value, key]);
  });
  try {
    expect(await store.isolate(scope, draft)).toMatchObject({
      ok: false,
      problem: { code: "QUOTA" },
    });
  } finally {
    spy.mockRestore();
  }
  expect(await store.load(scope)).toMatchObject({
    ok: true,
    value: { pending: [entry], drafts: [] },
  });
  expect(await inspect(factory, "drafts", ["room", "a", "card", "title"])).toBeUndefined();
});

it.each([
  ["queue", "add", "outbox"],
  ["markSent", "put", "outbox"],
  ["complete", "delete", "outbox"],
  ["isolate", "delete", "outbox"],
  ["discard", "delete", "txnDrafts"],
] as const)(
  "hard rule 8: %s commits with its final request pending and settles on complete",
  async (path, method, finalStore) => {
    const store = createIndexedDbPendingStore({ factory: new IDBFactory() });
    if (path !== "queue") expect(await store.queue(scope, entry)).toMatchObject({ ok: true });
    if (path === "discard") expect(await store.isolate(scope, draft)).toMatchObject({ ok: true });
    const requests = vi.spyOn(IDBObjectStore.prototype, method);
    let completed = false;
    let last: { store: string; state: IDBRequestReadyState } | undefined;
    const commit = vi.spyOn(IDBTransaction.prototype, "commit").mockImplementationOnce(function (
      this: IDBTransaction,
    ) {
      const result = requests.mock.results.at(-1);
      const objectStore = requests.mock.contexts.at(-1);
      if (result?.type === "return" && objectStore instanceof IDBObjectStore)
        last = { store: objectStore.name, state: result.value.readyState };
      this.addEventListener("complete", () => {
        completed = true;
      });
      commit.mockRestore();
      this.commit();
    });
    try {
      const result =
        path === "queue"
          ? await store.queue(scope, entry)
          : path === "markSent" || path === "complete"
            ? await store[path](scope, txn)
            : await store[path](scope, draft);
      expect(result).toMatchObject({ ok: true });
      expect(last).toEqual({ store: finalStore, state: "pending" });
      expect(completed).toBe(true);
    } finally {
      requests.mockRestore();
      commit.mockRestore();
    }
  },
);
