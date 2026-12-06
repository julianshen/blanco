import {
  LOCAL_DB_NAME,
  LOCAL_DB_VERSION,
  LOCAL_STORES,
  webLocksOwnership,
  type BoardRecord,
  type LeaseClaim,
  type LeaseRecord,
  type LocalBackend,
  type LocalStoreName,
} from "@blanco/local";
import type { Id, ProblemCode, Result, Scene } from "@blanco/model";
import { decodeArchive, fileProblem, legacyArchives, removeLegacyArchive } from "./imported-boards";

const seedKey = (id: Id): [string] => [`demo-archive:${id}`];
const clearStores = [
  "nodes",
  "edges",
  "journal",
  "outbox",
  "assets",
  "drafts",
  "privateState",
] as const;

class CatalogError extends Error {
  constructor(
    readonly code: ProblemCode,
    message: string,
  ) {
    super(message);
  }
}
function read<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(new Error("Board storage request failed", { cause: request.error }));
    };
  });
}
function openDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(LOCAL_DB_NAME, LOCAL_DB_VERSION);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Local board storage is busy"));
    };
    request.onerror = () => {
      reject(new Error("Could not open board storage", { cause: request.error }));
    };
    request.onupgradeneeded = () => {
      for (const [name, def] of Object.entries(LOCAL_STORES)) {
        if (request.result.objectStoreNames.contains(name)) continue;
        const store = request.result.createObjectStore(name, { keyPath: [...def.keyPath] });
        const indexes = Object.entries(def.indexes) as [string, readonly string[]][];
        for (const [index, path] of indexes) store.createIndex(index, [...path]);
      }
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}
async function transaction<T>(
  factory: IDBFactory,
  names: readonly LocalStoreName[],
  mode: IDBTransactionMode,
  task: (tx: IDBTransaction) => Promise<T>,
): Promise<Result<T>> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDb(factory);
    const tx = db.transaction([...names], mode);
    let failure: unknown;
    const complete = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => {
        resolve();
      };
      tx.onabort = () => {
        reject(
          failure instanceof Error
            ? failure
            : new Error("Board storage transaction aborted", { cause: tx.error }),
        );
      };
    });
    const work = task(tx).catch((error: unknown) => {
      failure = error;
      try {
        tx.abort();
      } catch {
        /* Already aborted. */
      }
      throw error;
    });
    const [value] = await Promise.all([work, complete]);
    return { ok: true, value };
  } catch (error) {
    if (error instanceof CatalogError) return fileProblem(error.code, error.message);
    const reason: unknown = error instanceof Error ? error.cause : error;
    if (reason instanceof DOMException && reason.name === "QuotaExceededError")
      return fileProblem("QUOTA", "Local storage full");
    return fileProblem("UNAVAILABLE", "This browser could not access local boards");
  } finally {
    db?.close();
  }
}

export function newBoardRecord(id: Id, scene: Pick<Scene, "title" | "plugins">): BoardRecord {
  return {
    boardId: id,
    title: scene.title,
    origin: "local",
    epoch: 0,
    head: 0,
    localSeq: 0,
    formatVersion: 1,
    pluginVersions: Object.fromEntries(
      (scene.plugins ?? []).map(({ id, version }) => [id, version]),
    ),
    openedAt: Date.now(),
  };
}

export function importedTitle(source: string, existing: readonly string[]): string {
  const title = source.trim() || "Untitled board";
  const used = new Set(existing);
  if (!used.has(title)) return title;
  let copy = title + " (copy)";
  for (let n = 2; used.has(copy); n++) copy = title + " (copy " + String(n) + ")";
  return copy;
}

export interface BoardEntry {
  readonly record: BoardRecord;
  readonly archive?: Blob;
}

export interface BoardCatalog {
  list(): Promise<Result<BoardRecord[]>>;
  entry(id: Id): Promise<Result<BoardEntry | null>>;
  create(entry: BoardEntry, imported?: readonly string[]): Promise<Result<void>>;
  rename(id: Id, title: string, claim?: LeaseClaim): Promise<Result<void>>;
  clear(id: Id): Promise<Result<void>>;
  migrate(): Promise<void>;
}

/** [draft] Direct gallery access to the local adapter's public IndexedDB schema. */
export function createBoardCatalog(factory: IDBFactory, backend: LocalBackend): BoardCatalog {
  function fencedWrite(
    claim: LeaseClaim,
    task: (tx: IDBTransaction, board: BoardRecord) => void,
    stores: readonly LocalStoreName[],
  ): Promise<Result<void>> {
    const id = claim.boardId;
    return transaction(factory, ["boards", "leases", ...stores], "readwrite", async (tx) => {
      const fence = (await read<unknown>(tx.objectStore("leases").get([id]))) as
        LeaseRecord | undefined;
      if (fence?.tabId !== claim.tabId || fence.token !== claim.token)
        throw new CatalogError("CONFLICT", "This board is open in another tab");
      const board = (await read<unknown>(tx.objectStore("boards").get([id]))) as
        BoardRecord | undefined;
      if (!board) throw new CatalogError("NOT_FOUND", "This board is not in this browser");
      task(tx, board);
    });
  }

  async function mutate(
    id: Id,
    task: (tx: IDBTransaction, board: BoardRecord) => void,
    stores: readonly LocalStoreName[],
  ): Promise<Result<void>> {
    const ownership = "locks" in navigator ? webLocksOwnership(navigator.locks) : undefined;
    const browserLock = ownership ? await ownership.claim(id, { wait: false }) : undefined;
    if (browserLock === null) return fileProblem("CONFLICT", "This board is open in another tab");
    let lease: LeaseClaim | undefined;
    try {
      const result = await backend.takeLease(
        id,
        crypto.randomUUID(),
        Date.now(),
        browserLock !== undefined,
      );
      if (!result.ok) return result;
      if (result.value.kind !== "acquired")
        return fileProblem("CONFLICT", "This board is open in another tab");
      lease = result.value.claim;
      const claim = lease;
      return await fencedWrite(claim, task, stores);
    } finally {
      try {
        if (lease) await backend.releaseLease(lease);
      } finally {
        browserLock?.release();
      }
    }
  }

  return {
    list: () =>
      transaction(factory, ["boards"], "readonly", async (tx) => {
        const values = (await read<unknown[]>(tx.objectStore("boards").getAll())) as BoardRecord[];
        return values
          .filter((item) => item.origin === "local")
          .sort((a, b) => b.openedAt - a.openedAt);
      }),
    entry: (id: Id) =>
      transaction<BoardEntry | null>(factory, ["boards", "settings"], "readonly", async (tx) => {
        const board = read<unknown>(tx.objectStore("boards").get([id]));
        const source = read<unknown>(tx.objectStore("settings").get(seedKey(id)));
        const [record, seed] = (await Promise.all([board, source])) as [
          BoardRecord | undefined,
          { file?: Blob } | undefined,
        ];
        return record ? { record, ...(seed?.file ? { archive: seed.file } : {}) } : null;
      }),
    create: (entry: BoardEntry, imported?: readonly string[]) =>
      transaction(factory, ["boards", "settings"], "readwrite", async (tx) => {
        const boards = tx.objectStore("boards");
        let record = entry.record;
        if (imported) {
          const all = (await read<unknown[]>(boards.getAll())) as BoardRecord[];
          const used = all.filter((board) => board.origin === "local").map((board) => board.title);
          record = { ...record, title: importedTitle(record.title, [...used, ...imported]) };
        }
        const saved = read(boards.add(record));
        if (entry.archive)
          tx.objectStore("settings").add({
            key: seedKey(entry.record.boardId)[0],
            file: entry.archive,
          });
        await saved;
      }),
    rename: (id, title, claim) => {
      const update = (tx: IDBTransaction, board: BoardRecord): void => {
        tx.objectStore("boards").put({ ...board, title });
      };
      return claim?.boardId === id ? fencedWrite(claim, update, []) : mutate(id, update, []);
    },
    clear: (id: Id) =>
      mutate(
        id,
        (tx) => {
          const prefix = IDBKeyRange.bound([id], [id, []]);
          for (const store of clearStores) tx.objectStore(store).delete(prefix);
          tx.objectStore("settings").delete(seedKey(id));
          tx.objectStore("boards").delete([id]);
          tx.objectStore("leases").delete([id]);
        },
        [...clearStores, "settings"],
      ),
    /** Move old files only after the board record and seed have committed together. */
    async migrate(): Promise<void> {
      for (const { id, file } of await legacyArchives()) {
        const archive = await decodeArchive(file);
        if (!archive.ok) continue;
        const moved = await transaction(
          factory,
          ["boards", "settings"],
          "readwrite",
          async (tx) => {
            const boards = tx.objectStore("boards");
            const settings = tx.objectStore("settings");
            const current = await read<unknown>(boards.get([id]));
            if (!current) boards.add(newBoardRecord(id, archive.value.scene));
            settings.put({ key: seedKey(id)[0], file });
          },
        );
        if (moved.ok) await removeLegacyArchive(id);
      }
    },
  };
}
