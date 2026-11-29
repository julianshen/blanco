import type { Id, ProblemCode } from "@blanco/model";
import { LOCAL_DB_NAME, LOCAL_DB_VERSION, LOCAL_STORES } from "./store";
import type { IndexedDbBackendOptions } from "./idb-backend";

export function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("IndexedDB request failed"));
    };
  });
}

function openDatabase(
  factory: IDBFactory,
  name: string,
  onInvalidate: () => void,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(name, LOCAL_DB_VERSION);
    } catch (error) {
      reject(error instanceof Error ? error : new Error("IndexedDB open failed"));
      return;
    }
    let abandoned = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const [storeName, def] of Object.entries(LOCAL_STORES)) {
        if (!db.objectStoreNames.contains(storeName)) {
          const store = db.createObjectStore(storeName, { keyPath: [...def.keyPath] });
          for (const [indexName, keyPath] of Object.entries(def.indexes) as [
            string,
            readonly string[],
          ][]) {
            store.createIndex(indexName, [...keyPath]);
          }
        }
      }
    };
    request.onsuccess = () => {
      if (abandoned) {
        request.result.close();
        return;
      }
      request.result.onversionchange = () => {
        onInvalidate();
        request.result.close();
      };
      resolve(request.result);
    };
    request.onerror = () => {
      abandoned = true;
      reject(request.error ?? new Error("IndexedDB open failed"));
    };
    request.onblocked = () => {
      abandoned = true;
      reject(new Error("IndexedDB open blocked"));
    };
  });
}

export function boardPrefixRange(boardId: Id): IDBKeyRange | undefined {
  return typeof IDBKeyRange !== "undefined"
    ? IDBKeyRange.bound([boardId], [boardId, []])
    : undefined;
}

export function mapErrorCode(error: unknown): ProblemCode {
  if (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { readonly name: unknown }).name === "QuotaExceededError"
  ) {
    return "QUOTA";
  }
  return "UNAVAILABLE";
}

export function runTx<T>(
  db: IDBDatabase,
  stores: readonly string[],
  mode: IDBTransactionMode,
  body: (tx: IDBTransaction) => Promise<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([...stores], mode);
    let result!: T;
    let settled = false;
    let bodyError: unknown;
    let requestError: unknown;

    tx.oncomplete = () => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    tx.onerror = (event) => {
      const targetError = (event.target as { readonly error?: unknown } | null)?.error;
      requestError ??= targetError ?? tx.error ?? undefined;
    };
    tx.onabort = () => {
      if (settled) return;
      settled = true;
      const err = bodyError ?? tx.error ?? requestError;
      reject(err instanceof Error ? err : new Error("IndexedDB transaction aborted"));
    };

    body(tx).then(
      (val) => {
        result = val;
      },
      (err: unknown) => {
        bodyError = err;
        try {
          tx.abort();
        } catch {
          // Transaction may already be aborting or finished.
        }
      },
    );
  });
}

export function databaseAccess(options: IndexedDbBackendOptions): () => Promise<IDBDatabase> {
  const dbName = options.name ?? LOCAL_DB_NAME;
  let dbPromise: Promise<IDBDatabase> | undefined;

  return async (): Promise<IDBDatabase> => {
    dbPromise ??= openDatabase(options.factory, dbName, () => {
      dbPromise = undefined;
    }).catch((err: unknown) => {
      dbPromise = undefined;
      throw err;
    });
    return dbPromise;
  };
}
