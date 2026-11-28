import type { Id, ProblemCode } from "@blanco/model";
import type { AssetRecord, JournalRecord, LeaseRecord } from "./store";
import { LEASE } from "./store";
import type { LoadedBoard, LocalBackend } from "./backend";
import { copy, problem } from "./json";

/** In-memory atomic storage with retained fencing counters. [arch p12, hard rule 9]
 * [draft] fail receives load/applyTransaction/attachAsset/takeLease/renewLease group names.
 * A released lease retains its token; even same-tab opens require an unheld lease.
 */
export function createMemoryBackend(
  options: { fail?: (group: string) => ProblemCode | null } = {},
): LocalBackend {
  const boards = new Map<Id, LoadedBoard>();
  const leases = new Map<Id, { record: LeaseRecord; active: boolean }>();
  const boardAssets = new Map<Id, Map<Id, AssetRecord>>();
  return {
    load: (boardId) => {
      const failure = options.fail?.("load");
      if (failure) return Promise.resolve(problem(failure, boardId, "Load failed"));
      const stored = boards.get(boardId) ?? null;
      if (!stored) return Promise.resolve({ ok: true, value: null });
      const assets = [...(boardAssets.get(boardId)?.values() ?? [])];
      return Promise.resolve({
        ok: true,
        value: { ...copy(stored), assets },
      });
    },
    applyTransaction: (write, claim) => {
      const lease = leases.get(claim.boardId);
      if (
        !lease?.active ||
        lease.record.token !== claim.token ||
        lease.record.tabId !== claim.tabId ||
        write.board.boardId !== claim.boardId
      )
        return Promise.resolve(problem("UNAVAILABLE", write.journal.txnId, "Lease fenced"));
      const old = boards.get(claim.boardId);
      const existing = old?.journal.find((record) => record.txnId === write.journal.txnId);
      if (existing)
        return Promise.resolve(
          existing.digest === write.journal.digest
            ? { ok: true, value: undefined }
            : problem("ID_REUSE", write.journal.txnId, "Transaction id reused"),
        );
      const failure =
        (write.assets?.length ? options.fail?.("attachAsset") : null) ??
        options.fail?.("applyTransaction");
      if (failure)
        return Promise.resolve(problem(failure, write.journal.txnId, "Atomic write failed"));
      const next = (old?.board.localSeq ?? 0) + 1;
      if (
        write.board.localSeq !== next ||
        write.board.head !== next ||
        write.journal.localSeq !== next ||
        write.journal.boardId !== claim.boardId ||
        write.scene.id !== claim.boardId
      )
        return Promise.resolve(
          problem("UNAVAILABLE", write.journal.txnId, "Noncontiguous local write"),
        );
      const privateState = new Map((old?.privateState ?? []).map((record) => [record.key, record]));
      for (const update of write.privateWrites) {
        if (update.value === null) privateState.delete(update.key);
        else
          privateState.set(update.key, {
            boardId: claim.boardId,
            key: update.key,
            value: update.value,
          });
      }
      const markSet = write.markUndone ? new Set(write.markUndone.txnIds) : undefined;
      const clearSet = write.clearUndone ? new Set(write.clearUndone) : undefined;
      const nextJournal = (old?.journal ?? []).map((record) => {
        if (markSet?.has(record.txnId) && write.markUndone) {
          return { ...record, undoneBy: write.markUndone.undoneBy };
        }
        if (clearSet?.has(record.txnId)) {
          return Object.fromEntries(
            Object.entries(record).filter(([key]) => key !== "undoneBy"),
          ) as unknown as JournalRecord;
        }
        return record;
      });
      boards.set(
        claim.boardId,
        copy({
          board: write.board,
          scene: write.scene,
          journal: [...nextJournal, write.journal],
          privateState: [...privateState.values()],
        }),
      );
      if (write.assets?.length) {
        const map = boardAssets.get(claim.boardId) ?? new Map<Id, AssetRecord>();
        for (const asset of write.assets) map.set(asset.assetId, asset);
        boardAssets.set(claim.boardId, map);
      }
      return Promise.resolve({ ok: true, value: undefined });
    },
    takeLease: (boardId, tabId, now, force = false) => {
      const failure = options.fail?.("takeLease");
      if (failure) return Promise.resolve(problem(failure, boardId, "Lease unavailable"));
      const previous = leases.get(boardId);
      if (!force && previous?.active && now - previous.record.renewedAt < LEASE.expiresAfter)
        return Promise.resolve({ ok: true, value: { kind: "held", lease: copy(previous.record) } });
      const record = { boardId, tabId, token: (previous?.record.token ?? 0) + 1, renewedAt: now };
      leases.set(boardId, { record, active: true });
      return Promise.resolve({
        ok: true,
        value: { kind: "acquired", claim: { boardId, tabId, token: record.token } },
      });
    },
    renewLease: (claim, now) => {
      const failure = options.fail?.("renewLease");
      if (failure)
        return Promise.resolve(problem(failure, claim.boardId, "Lease renewal unavailable"));
      const old = leases.get(claim.boardId);
      if (!old?.active || old.record.token !== claim.token || old.record.tabId !== claim.tabId)
        return Promise.resolve({
          ok: true,
          value: { kind: "held", lease: copy(old?.record ?? { ...claim, renewedAt: now }) },
        });
      leases.set(claim.boardId, { record: { ...old.record, renewedAt: now }, active: true });
      return Promise.resolve({ ok: true, value: { kind: "acquired", claim: copy(claim) } });
    },
    releaseLease: (claim) => {
      const old = leases.get(claim.boardId);
      if (old?.record.token === claim.token && old.record.tabId === claim.tabId)
        leases.set(claim.boardId, { ...old, active: false });
      return Promise.resolve();
    },
  };
}
