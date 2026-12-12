import type {
  AssetMediaType,
  Id,
  JsonValue,
  Result,
  Scene,
  SceneAsset,
  SceneEdge,
  SceneNode,
} from "@blanco/model";
import type { LeaseOutcome, LoadedBoard, LocalBackend } from "./backend";
import { problem } from "./json";
import {
  boardPrefixRange,
  createDatabaseHandle,
  idbRequest,
  mapErrorCode,
  openProblem,
  runTx,
} from "./idb";
import {
  LEASE,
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

export interface LocalSettings {
  read(key: string): Promise<Result<JsonValue | undefined>>;
  write(key: string, value: JsonValue): Promise<Result<void>>;
}

// Safari versions predating explicit transaction commit still auto-commit.
function commitQueued(tx: { commit?: () => void }): void {
  tx.commit?.();
}

function stripBoardId<T extends { readonly boardId: Id }>(record: T): Omit<T, "boardId"> {
  return Object.fromEntries(Object.entries(record).filter(([key]) => key !== "boardId")) as Omit<
    T,
    "boardId"
  >;
}

// Transaction drafts are shared-client state and aren't read when reopening a local board.
const reopenStores = REOPEN_ORDER.filter((name) => name !== "txnDrafts");

/**
 * IndexedDB-backed `LocalBackend` using the `store.ts` schema and write groups. [arch p12]
 * [draft] Resolves writes only on `transaction.oncomplete` (hard rule 8).
 */
export function createIndexedDbBackend(
  options: IndexedDbBackendOptions,
): LocalBackend & { readonly settings: LocalSettings } {
  const { getDb, onVersionChange } = createDatabaseHandle(options);

  return {
    onVersionChange,
    settings: {
      async read(key) {
        try {
          const value = await runTx(await getDb(), ["settings"], "readonly", async (tx) => {
            const record = (await idbRequest(tx.objectStore("settings").get([key]))) as
              { readonly value: JsonValue } | undefined;
            return record?.value;
          });
          return { ok: true, value };
        } catch (error) {
          return { ok: false, problem: openProblem(error, key) };
        }
      },
      async write(key, value) {
        try {
          await runTx(await getDb(), ["settings"], "readwrite", async (tx) => {
            const written = idbRequest(tx.objectStore("settings").put({ key, value }));
            // Hand the queued write to IndexedDB before navigation can discard its success event.
            commitQueued(tx);
            await written;
          });
          return { ok: true, value: undefined };
        } catch (error) {
          return { ok: false, problem: openProblem(error, key) };
        }
      },
    },

    async prepare(boardId) {
      try {
        await getDb();
        return { ok: true, value: undefined };
      } catch (error) {
        return { ok: false, problem: openProblem(error, boardId) };
      }
    },

    async load(boardId) {
      let db: IDBDatabase;
      try {
        db = await getDb();
      } catch (error) {
        return { ok: false, problem: openProblem(error, boardId) };
      }

      try {
        const loaded = await runTx<LoadedBoard | null>(db, reopenStores, "readonly", async (tx) => {
          const range = boardPrefixRange(boardId);
          // Read local board state in a single readonly transaction.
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
      } catch (error) {
        return { ok: false, problem: openProblem(error, write.journal.txnId) };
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
          commitQueued(tx);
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
      } catch (error) {
        return { ok: false, problem: openProblem(error, boardId) };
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
            commitQueued(tx);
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
      } catch (error) {
        return { ok: false, problem: openProblem(error, claim.boardId) };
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
            commitQueued(tx);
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
            commitQueued(tx);
          }
          return undefined;
        });
      } catch {
        // Release is best-effort on close.
      }
    },
  };
}
