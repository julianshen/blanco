import type {
  AssetMediaType,
  Id,
  ProblemCode,
  Result,
  Scene,
  SceneAsset,
  SceneEdge,
  SceneNode,
} from "@blanco/model";
import type { LeaseOutcome, LoadedBoard, LocalBackend } from "./backend";
import { problem } from "./json";
import {
  LEASE,
  LOCAL_DB_NAME,
  LOCAL_DB_VERSION,
  LOCAL_STORES,
  REOPEN_ORDER,
  WRITE_GROUPS,
  type AssetRecord,
  type BoardRecord,
  type EdgeRecord,
  type JournalRecord,
  type LeaseRecord,
  type NodeRecord,
  type PrivateStateRecord,
} from "./store";

export interface IndexedDbBackendOptions {
  readonly factory: IDBFactory;
  readonly name?: string;
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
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

function boardPrefixRange(boardId: Id): IDBKeyRange | undefined {
  return typeof IDBKeyRange !== "undefined"
    ? IDBKeyRange.bound([boardId], [boardId, []])
    : undefined;
}

function mapErrorCode(error: unknown): ProblemCode {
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

function runTx<T>(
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

function stripBoardId<T extends { readonly boardId: Id }>(record: T): Omit<T, "boardId"> {
  return Object.fromEntries(Object.entries(record).filter(([key]) => key !== "boardId")) as Omit<
    T,
    "boardId"
  >;
}

/**
 * IndexedDB-backed `LocalBackend` using the `store.ts` schema and write groups. [arch p12]
 * [draft] Resolves writes only on `transaction.oncomplete` (hard rule 8).
 */
export function createIndexedDbBackend(options: IndexedDbBackendOptions): LocalBackend {
  const dbName = options.name ?? LOCAL_DB_NAME;
  let dbPromise: Promise<IDBDatabase> | undefined;

  const getDb = async (): Promise<IDBDatabase> => {
    dbPromise ??= openDatabase(options.factory, dbName, () => {
      dbPromise = undefined;
    }).catch((err: unknown) => {
      dbPromise = undefined;
      throw err;
    });
    return dbPromise;
  };

  return {
    async load(boardId) {
      let db: IDBDatabase;
      try {
        db = await getDb();
      } catch {
        return problem("UNAVAILABLE", boardId, "IndexedDB unavailable");
      }

      try {
        const loaded = await runTx<LoadedBoard | null>(db, REOPEN_ORDER, "readonly", async (tx) => {
          const range = boardPrefixRange(boardId);
          // Read in REOPEN_ORDER within one readonly transaction.
          const leaseReq = tx.objectStore("leases").get([boardId]);
          const boardReq = tx.objectStore("boards").get([boardId]);
          const nodesReq = tx.objectStore("nodes").getAll(range);
          const edgesReq = tx.objectStore("edges").getAll(range);
          const privateReq = tx.objectStore("privateState").getAll(range);
          const journalReq = tx.objectStore("journal").getAll(range);
          const outboxReq = tx.objectStore("outbox").getAll(range);
          const assetsReq = tx.objectStore("assets").getAll(range);
          const draftsReq = tx.objectStore("drafts").getAll(range);

          await idbRequest(leaseReq);
          const board = (await idbRequest(boardReq)) as BoardRecord | undefined;
          const nodeRecords = (await idbRequest(nodesReq)) as NodeRecord[];
          const edgeRecords = (await idbRequest(edgesReq)) as EdgeRecord[];
          const privateState = (await idbRequest(privateReq)) as PrivateStateRecord[];
          const journal = (await idbRequest(journalReq)) as JournalRecord[];
          await idbRequest(outboxReq);
          const rawAssets = (await idbRequest(assetsReq)) as (AssetRecord & {
            readonly meta?: SceneAsset;
          })[];
          await idbRequest(draftsReq);

          if (!board) return null;

          const nodes = nodeRecords
            .filter((r) => r.boardId === boardId)
            .map((r) => stripBoardId(r) as SceneNode);
          const edges = edgeRecords
            .filter((r) => r.boardId === boardId)
            .map((r) => stripBoardId(r) as SceneEdge);
          const filteredPrivate = privateState.filter((r) => r.boardId === boardId);
          const filteredJournal = journal
            .filter((r) => r.boardId === boardId)
            .sort((a, b) => a.localSeq - b.localSeq);
          const filteredAssets = rawAssets.filter((r) => r.boardId === boardId);
          const assets: AssetRecord[] = filteredAssets.map(({ meta: _meta, ...record }) => record);
          const sceneAssets: SceneAsset[] = filteredAssets.map(
            (r) =>
              r.meta ?? {
                id: r.assetId,
                sha256: r.sha256,
                name: r.assetId,
                mediaType: r.blob.type.length > 0 ? (r.blob.type as AssetMediaType) : "image/png",
                size: r.blob.size,
                width: 1,
                height: 1,
              },
          );

          const pluginEntries = Object.entries(board.pluginVersions);
          const scene: Scene = {
            format: "blanco",
            version: 1,
            id: board.boardId,
            title: board.title,
            ...(pluginEntries.length > 0
              ? { plugins: pluginEntries.map(([id, version]) => ({ id, version })) }
              : {}),
            nodes,
            edges,
            assets: sceneAssets,
          };
          return {
            board,
            scene,
            journal: filteredJournal,
            privateState: filteredPrivate,
            assets,
          };
        });
        return { ok: true, value: loaded };
      } catch {
        return problem("UNAVAILABLE", boardId, "Failed to load local board");
      }
    },

    async applyTransaction(write, claim) {
      let db: IDBDatabase;
      try {
        db = await getDb();
      } catch {
        return problem("UNAVAILABLE", write.journal.txnId, "IndexedDB unavailable");
      }

      const stores = write.assets?.length
        ? ([
            ...new Set([...WRITE_GROUPS.applyTransaction, ...WRITE_GROUPS.attachAsset, "leases"]),
          ] as const)
        : ([...WRITE_GROUPS.applyTransaction, "leases"] as const);
      let explicitFailure: Result<void> | undefined;

      try {
        await runTx<undefined>(db, stores, "readwrite", async (tx) => {
          const leaseStore = tx.objectStore("leases");
          const storedLease = (await idbRequest(leaseStore.get([claim.boardId]))) as
            LeaseRecord | undefined;
          if (
            storedLease?.token !== claim.token ||
            storedLease.tabId !== claim.tabId ||
            write.board.boardId !== claim.boardId ||
            write.journal.boardId !== claim.boardId ||
            write.scene.id !== claim.boardId
          ) {
            explicitFailure = problem("UNAVAILABLE", write.journal.txnId, "Lease fenced");
            tx.abort();
            return undefined;
          }

          const journalStore = tx.objectStore("journal");
          const existingJournal = (await idbRequest(
            journalStore.get([claim.boardId, write.journal.epoch, write.journal.txnId]),
          )) as JournalRecord | undefined;
          if (existingJournal) {
            if (existingJournal.digest === write.journal.digest) {
              return undefined;
            }
            explicitFailure = problem("ID_REUSE", write.journal.txnId, "Transaction id reused");
            tx.abort();
            return undefined;
          }

          const boardStore = tx.objectStore("boards");
          const existingBoard = (await idbRequest(boardStore.get([claim.boardId]))) as
            BoardRecord | undefined;
          const next = (existingBoard?.localSeq ?? 0) + 1;
          if (
            write.board.localSeq !== next ||
            write.board.head !== next ||
            write.journal.localSeq !== next
          ) {
            explicitFailure = problem(
              "UNAVAILABLE",
              write.journal.txnId,
              "Noncontiguous local write",
            );
            tx.abort();
            return undefined;
          }

          const nodesStore = tx.objectStore("nodes");
          const edgesStore = tx.objectStore("edges");
          const privateStore = tx.objectStore("privateState");

          boardStore.put(write.board);
          if (write.markUndone) {
            for (const targetTxnId of write.markUndone.txnIds) {
              const targetRec = (await idbRequest(
                journalStore.get([claim.boardId, write.journal.epoch, targetTxnId]),
              )) as JournalRecord | undefined;
              if (targetRec) {
                journalStore.put({ ...targetRec, undoneBy: write.markUndone.undoneBy });
              }
            }
          }
          if (write.clearUndone) {
            for (const targetTxnId of write.clearUndone) {
              const targetRec = (await idbRequest(
                journalStore.get([claim.boardId, write.journal.epoch, targetTxnId]),
              )) as JournalRecord | undefined;
              if (targetRec) {
                const rest = Object.fromEntries(
                  Object.entries(targetRec).filter(([key]) => key !== "undoneBy"),
                ) as unknown as JournalRecord;
                journalStore.put(rest);
              }
            }
          }
          journalStore.put(write.journal);

          for (const update of write.privateWrites) {
            if (update.value === null) {
              privateStore.delete([claim.boardId, update.key]);
            } else {
              const record: PrivateStateRecord = {
                boardId: claim.boardId,
                key: update.key,
                value: update.value,
              };
              privateStore.put(record);
            }
          }

          const removedSet = new Set(write.removed);
          const nodesById = new Map(write.scene.nodes.map((n) => [n.id, n]));
          const edgesById = new Map(write.scene.edges.map((e) => [e.id, e]));

          for (const id of new Set(write.affected)) {
            if (removedSet.has(id)) continue;
            const node = nodesById.get(id);
            if (node) {
              const record: NodeRecord = { ...node, boardId: claim.boardId };
              nodesStore.put(record);
            }
            const edge = edgesById.get(id);
            if (edge) {
              const record: EdgeRecord = { ...edge, boardId: claim.boardId };
              edgesStore.put(record);
            }
          }

          for (const id of removedSet) {
            nodesStore.delete([claim.boardId, id]);
            edgesStore.delete([claim.boardId, id]);
          }
          if (write.assets?.length) {
            const assetsStore = tx.objectStore("assets");
            const sceneAssetById = new Map(write.scene.assets.map((a) => [a.id, a]));
            for (const asset of write.assets) {
              const meta = sceneAssetById.get(asset.assetId);
              assetsStore.put(meta ? { ...asset, meta } : asset);
            }
          }
          return undefined;
        });
        return { ok: true, value: undefined };
      } catch (err) {
        if (explicitFailure) return explicitFailure;
        return problem(mapErrorCode(err), write.journal.txnId, "Atomic write failed");
      }
    },

    async takeLease(boardId, tabId, now, force = false) {
      let db: IDBDatabase;
      try {
        db = await getDb();
      } catch {
        return problem("UNAVAILABLE", boardId, "IndexedDB unavailable");
      }

      try {
        const outcome = await runTx<LeaseOutcome>(
          db,
          WRITE_GROUPS.takeLease,
          "readwrite",
          async (tx) => {
            const store = tx.objectStore("leases");
            const previous = (await idbRequest(store.get([boardId]))) as LeaseRecord | undefined;
            if (
              !force &&
              previous &&
              previous.tabId !== "" &&
              now - previous.renewedAt < LEASE.expiresAfter
            ) {
              return { kind: "held", lease: previous };
            }
            const next: LeaseRecord = {
              boardId,
              tabId,
              token: (previous?.token ?? 0) + 1,
              renewedAt: now,
            };
            store.put(next);
            return {
              kind: "acquired",
              claim: { boardId, tabId, token: next.token },
            };
          },
        );
        return { ok: true, value: outcome };
      } catch (error) {
        return problem(mapErrorCode(error), boardId, "Lease unavailable");
      }
    },

    async renewLease(claim, now) {
      let db: IDBDatabase;
      try {
        db = await getDb();
      } catch {
        return problem("UNAVAILABLE", claim.boardId, "IndexedDB unavailable");
      }

      try {
        const outcome = await runTx<LeaseOutcome>(
          db,
          WRITE_GROUPS.takeLease,
          "readwrite",
          async (tx) => {
            const store = tx.objectStore("leases");
            const existing = (await idbRequest(store.get([claim.boardId]))) as
              LeaseRecord | undefined;
            if (existing?.tabId !== claim.tabId || existing.token !== claim.token) {
              return { kind: "held", lease: existing ?? { ...claim, renewedAt: now } };
            }
            store.put({ ...existing, renewedAt: now });
            return { kind: "acquired", claim };
          },
        );
        return { ok: true, value: outcome };
      } catch (error) {
        return problem(mapErrorCode(error), claim.boardId, "Lease renewal unavailable");
      }
    },

    async releaseLease(claim) {
      let db: IDBDatabase;
      try {
        db = await getDb();
      } catch {
        return;
      }

      try {
        await runTx<undefined>(db, WRITE_GROUPS.takeLease, "readwrite", async (tx) => {
          const store = tx.objectStore("leases");
          const existing = (await idbRequest(store.get([claim.boardId]))) as
            LeaseRecord | undefined;
          if (existing?.tabId === claim.tabId && existing.token === claim.token) {
            store.put({ ...existing, tabId: "" });
          }
          return undefined;
        });
      } catch {
        // Release is best-effort on close.
      }
    },
  };
}
