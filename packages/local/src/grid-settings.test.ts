import { IDBFactory, IDBObjectStore, IDBTransaction } from "fake-indexeddb";
import { expect, it, vi } from "vitest";
import { createIndexedDbBackend } from "./idb-backend";

it("R-28 G-06 hard rule 3: preferences persist per key without opening or writing a board", async () => {
  const factory = new IDBFactory();
  const client = createIndexedDbBackend({ factory });
  await expect(client.settings.write("grid:one", { mode: "lines", snap: true })).resolves.toEqual({
    ok: true,
    value: undefined,
  });
  await expect(client.settings.write("grid:two", { mode: "none", snap: false })).resolves.toEqual({
    ok: true,
    value: undefined,
  });
  const reopened = createIndexedDbBackend({ factory });
  await expect(reopened.settings.read("grid:one")).resolves.toEqual({
    ok: true,
    value: { mode: "lines", snap: true },
  });
  await expect(reopened.settings.read("grid:two")).resolves.toEqual({
    ok: true,
    value: { mode: "none", snap: false },
  });
  await expect(reopened.load("one")).resolves.toEqual({ ok: true, value: null });
});

it("X-03: a queued preference enters commit before navigation can abort the active transaction", async () => {
  const factory = new IDBFactory();
  const backend = createIndexedDbBackend({ factory });
  let queued!: (tx: IDBTransaction) => void;
  const transaction = new Promise<IDBTransaction>((resolve) => {
    queued = resolve;
  });
  const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(function (
    this: IDBObjectStore,
    value: unknown,
  ) {
    spy.mockRestore();
    const request = this.put(value);
    queued(this.transaction);
    return request;
  });
  try {
    const writing = backend.settings.write("grid:board", { minimap: true });
    const tx = await transaction;
    expect(() => {
      tx.abort();
    }).toThrow(expect.objectContaining({ name: "InvalidStateError" }));
    await expect(writing).resolves.toMatchObject({ ok: true });
    await expect(createIndexedDbBackend({ factory }).settings.read("grid:board")).resolves.toEqual({
      ok: true,
      value: { minimap: true },
    });
  } finally {
    spy.mockRestore();
  }
});

it("X-03: preferences persist through auto-commit when explicit commit is unavailable", async () => {
  const factory = new IDBFactory();
  const prototype = IDBTransaction.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "commit")!;
  Reflect.deleteProperty(prototype, "commit");
  try {
    const backend = createIndexedDbBackend({ factory });
    await expect(backend.settings.write("grid:board", true)).resolves.toMatchObject({ ok: true });
    await expect(createIndexedDbBackend({ factory }).settings.read("grid:board")).resolves.toEqual({
      ok: true,
      value: true,
    });
  } finally {
    Object.defineProperty(prototype, "commit", descriptor);
  }
});
