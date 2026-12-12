import type { Cleanup, Id, Problem, ProblemCode } from "@blanco/model";
import { LOCAL_DB_NAME, LOCAL_DB_VERSION, LOCAL_STORES } from "./store";
import type { IndexedDbBackendOptions } from "./idb-backend";

const BLOCKED_OPEN_TIMEOUT_MS = 5_000;
const BLOCKED_OPEN_MESSAGE = "Another Blanco tab is still open on an older version";

export const VERSION_CHANGED_MESSAGE = "Database version changed; reload to continue";

const versionOpenFailure = Symbol("version open failure");

export function isVersionOpenFailure(problem: Problem): boolean {
  return versionOpenFailure in problem;
}

class VersionChangedError extends Error {
  constructor() {
    super(VERSION_CHANGED_MESSAGE);
    this.name = "VersionChangedError";
  }
}

class BlockedOpenError extends Error {
  constructor() {
    super(BLOCKED_OPEN_MESSAGE);
    this.name = "BlockedOpenError";
  }
}

// Safari versions predating explicit transaction commit still auto-commit.
export function commitQueued(tx: { commit?: () => void }): void {
  tx.commit?.();
}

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
  onAbandonedOpenFinished: () => void,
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
    let blockedTimer: ReturnType<typeof setTimeout> | undefined;
    const clearBlockedTimer = (): void => {
      if (blockedTimer !== undefined) {
        clearTimeout(blockedTimer);
        blockedTimer = undefined;
      }
    };
    request.onupgradeneeded = () => {
      if (abandoned) {
        request.transaction?.abort();
        return;
      }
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
      clearBlockedTimer();
      if (abandoned) {
        request.result.close();
        onAbandonedOpenFinished();
        return;
      }
      request.result.onversionchange = () => {
        request.result.close();
        onInvalidate();
      };
      resolve(request.result);
    };
    request.onerror = () => {
      clearBlockedTimer();
      if (abandoned) onAbandonedOpenFinished();
      reject(request.error ?? new Error("IndexedDB open failed"));
    };
    request.onblocked = () => {
      if (abandoned || blockedTimer !== undefined) return;
      blockedTimer = setTimeout(() => {
        blockedTimer = undefined;
        abandoned = true;
        reject(new BlockedOpenError());
      }, BLOCKED_OPEN_TIMEOUT_MS);
    };
  });
}

export function boardPrefixRange(boardId: Id): IDBKeyRange | undefined {
  return typeof IDBKeyRange !== "undefined"
    ? IDBKeyRange.bound([boardId], [boardId, []])
    : undefined;
}

export function mapErrorCode(error: unknown): ProblemCode {
  if (typeof error === "object" && error !== null && "name" in error) {
    const name = (error as { readonly name: unknown }).name;
    if (name === "QuotaExceededError") return "QUOTA";
    if (name === "VersionError") return "INCOMPATIBLE_VERSION";
  }
  return "UNAVAILABLE";
}

export function openProblem(error: unknown, requestId: string): Problem {
  if (error instanceof BlockedOpenError || error instanceof VersionChangedError) {
    const failure = {
      code: "UNAVAILABLE" as const,
      requestId,
      message: error.message,
      retryable: true,
      [versionOpenFailure]: true,
    };
    return failure;
  }
  const code = mapErrorCode(error);
  if (code === "INCOMPATIBLE_VERSION") {
    return {
      code,
      requestId,
      message: "Database version is newer than this version of Blanco",
      retryable: false,
    };
  }
  return {
    code,
    requestId,
    message: "IndexedDB unavailable",
    retryable: code === "QUOTA" || code === "UNAVAILABLE",
  };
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

export interface DatabaseHandle {
  readonly getDb: () => Promise<IDBDatabase>;
  readonly onVersionChange: (listener: () => void) => Cleanup;
}

export function createDatabaseHandle(options: IndexedDbBackendOptions): DatabaseHandle {
  const dbName = options.name ?? LOCAL_DB_NAME;
  let dbPromise: Promise<IDBDatabase> | undefined;
  let invalidated = false;
  const versionListeners = new Set<() => void>();

  const clearOpen = (): void => {
    dbPromise = undefined;
  };
  const invalidate = (): void => {
    invalidated = true;
    clearOpen();
    const listeners = [...versionListeners];
    versionListeners.clear();
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // A failing subscriber must not prevent other sessions from being fenced.
      }
    }
  };

  return {
    getDb: async (): Promise<IDBDatabase> => {
      if (invalidated) throw new VersionChangedError();
      dbPromise ??= openDatabase(options.factory, dbName, invalidate, clearOpen).catch(
        (err: unknown) => {
          // Keep returning the timeout until IndexedDB releases its queued open request.
          if (!(err instanceof BlockedOpenError)) clearOpen();
          throw err;
        },
      );
      return dbPromise;
    },
    onVersionChange: (listener) => {
      if (invalidated) {
        listener();
        return () => undefined;
      }
      versionListeners.add(listener);
      return () => {
        versionListeners.delete(listener);
      };
    },
  };
}

export function databaseAccess(options: IndexedDbBackendOptions): () => Promise<IDBDatabase> {
  return createDatabaseHandle(options).getDb;
}
