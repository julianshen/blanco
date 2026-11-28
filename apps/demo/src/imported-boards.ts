import { readNativeFile } from "@blanco/export";
import type { LocalBackend } from "@blanco/local";
import { LIMITS, type Id, type ProblemCode, type Result, type Scene } from "@blanco/model";
import type { Session } from "@blanco/session";

export type ImportedArchive = Extract<
  ReturnType<typeof readNativeFile>,
  { readonly ok: true }
>["value"];

export function fileProblem(code: ProblemCode, message: string): Result<never> {
  return { ok: false, problem: { code, message, requestId: "demo-files", retryable: false } };
}

/** [draft] Also bound on-disk size before reading the entire archive into memory. */
export async function decodeArchive(file: Blob): Promise<Result<ImportedArchive>> {
  const max = LIMITS.archiveBytes + LIMITS.archiveEntries * 256;
  if (file.size > max)
    return fileProblem(
      "TOO_LARGE",
      `Cannot import ${String(file.size)} bytes. The file limit is ${String(max)} bytes.`,
    );
  try {
    return readNativeFile(new Uint8Array(await file.arrayBuffer()));
  } catch {
    return fileProblem("UNAVAILABLE", "The browser could not read this editable file");
  }
}

async function openArchiveDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("blanco-demo-imports", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("archives");
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(new Error("Could not open import storage", { cause: request.error }));
    };
  });
}

async function archiveTransaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openArchiveDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("archives", mode);
      tx.onabort = () => {
        reject(new Error("Import storage transaction aborted", { cause: tx.error }));
      };
      const request = operation(tx.objectStore("archives"));
      tx.oncomplete = () => {
        resolve(request.result);
      };
    });
  } finally {
    db.close();
  }
}

/** Read TASK-24 archive records for migration into the board catalog. */
export async function legacyArchives(): Promise<readonly { id: Id; file: Blob }[]> {
  const db = await openArchiveDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("archives", "readonly");
      const entries: { id: Id; file: Blob }[] = [];
      tx.onabort = () => {
        reject(new Error("Could not read old boards", { cause: tx.error }));
      };
      tx.oncomplete = () => {
        resolve(entries);
      };
      const request = tx.objectStore("archives").openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const value: unknown = cursor.value;
        if (typeof cursor.key === "string" && value instanceof Blob)
          entries.push({ id: cursor.key, file: value });
        cursor.continue();
      };
    });
  } finally {
    db.close();
  }
}

export async function removeLegacyArchive(id: Id): Promise<void> {
  await archiveTransaction("readwrite", (store) => store.delete(id));
}

/** [draft] The archive keeps portable metadata, assets, and the pre-edit snapshot for this board. */
export function importedBackend(
  base: LocalBackend,
  id: Id,
  archive: ImportedArchive,
): LocalBackend {
  const seed: Scene = { ...archive.scene, id };
  const restoreExtras = <T extends { readonly id: Id }>(
    initial: readonly T[],
    current: readonly T[],
  ): readonly T[] => {
    // LocalBackend uses boardId as an IndexedDB row key, even if a portable object has that field.
    const extras = new Map(
      initial
        .filter((object) => Object.hasOwn(object, "boardId"))
        .map((object) => [object.id, (object as T & { readonly boardId: unknown }).boardId]),
    );
    return current.map((object) =>
      extras.has(object.id) ? { ...object, boardId: extras.get(object.id) } : object,
    );
  };
  return {
    ...base,
    async load(boardId) {
      const stored = await base.load(boardId);
      if (boardId !== id || !stored.ok) return stored;
      if (stored.value) {
        const { scene } = stored.value;
        return {
          ok: true,
          value: {
            ...stored.value,
            scene: {
              ...seed,
              title: scene.title,
              nodes:
                stored.value.board.head === 0 ? seed.nodes : restoreExtras(seed.nodes, scene.nodes),
              edges:
                stored.value.board.head === 0 ? seed.edges : restoreExtras(seed.edges, scene.edges),
            },
          },
        };
      }
      return {
        ok: true,
        value: {
          board: {
            boardId: id,
            title: seed.title,
            origin: "local",
            epoch: 0,
            head: 0,
            localSeq: 0,
            formatVersion: 1,
            pluginVersions: Object.fromEntries(
              (seed.plugins ?? []).map(({ id, version }) => [id, version]),
            ),
            openedAt: Date.now(),
          },
          scene: seed,
          journal: [],
          privateState: [],
        },
      };
    },
    applyTransaction(write, lease) {
      // The first real edit materializes the complete remaining baseline and the edit together.
      return base.applyTransaction(
        write.board.boardId === id && write.board.localSeq === 1
          ? {
              ...write,
              affected: [...write.scene.nodes, ...write.scene.edges].map((object) => object.id),
            }
          : write,
        lease,
      );
    },
  };
}

export function importedAssets(session: Session, archive: ImportedArchive): Session {
  const assets = new Map(archive.scene.assets.map((asset) => [asset.id, asset]));
  return {
    ...session,
    assets: {
      ...session.assets,
      status(id) {
        return assets.has(id) ? "ready" : session.assets.status(id);
      },
      read(id, variant) {
        const asset = assets.get(id);
        const bytes = asset && archive.assets.get(asset.sha256);
        return asset && bytes
          ? Promise.resolve({
              ok: true,
              value: new Blob([new Uint8Array(bytes)], { type: asset.mediaType }),
            })
          : session.assets.read(id, variant);
      },
    },
  };
}
