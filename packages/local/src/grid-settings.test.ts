import { IDBFactory } from "fake-indexeddb";
import { expect, it } from "vitest";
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
