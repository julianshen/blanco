import { applyOps, LIMITS, sha256Utf8 } from "@blanco/model";
import type { Cleanup, Id, JsonValue, Op, Problem, Result, Scene, SceneAsset } from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import type { RuleSet } from "@blanco/rules";
import type {
  Adapter,
  Change,
  HistoryPort,
  Receipt,
  Session,
  SessionStatus,
  Settlement,
  Snapshot,
  SubmitOptions,
} from "@blanco/session";
import type {
  LeaseClaim,
  LoadedBoard,
  LocalBackend,
  LocalClock,
  TransactionWrite,
} from "./backend";
import { isVersionOpenFailure, VERSION_CHANGED_MESSAGE } from "./idb";
import { createMemoryBackend } from "./memory-backend";
import { LEASE, type JournalRecord } from "./store";
import { canonicalOps, copy, problem } from "./json";
import { createTextBindings } from "./text";
import type { TextRange } from "./text";
import type { TabOwnership } from "./ownership";
import { createLocalAssets } from "./assets";
import {
  findRedoTarget,
  findUndoTarget,
  planHistoryOp,
  skipAllOps,
  type HistoryPlan,
} from "./undo";

export interface LocalAdapterOptions {
  readonly backend: LocalBackend;
  readonly rules: RuleSet;
  readonly clock: LocalClock;
  readonly actorId: Id;
  readonly actorName?: string;
  readonly tabId: string;
  readonly ownership?: TabOwnership;
}
interface Pending {
  readonly receipt: Receipt;
  readonly write: TransactionWrite;
  readonly outcome: Settlement["outcome"];
  readonly skipped: Settlement["skipped"];
  readonly previousPrivate: Readonly<Record<string, JsonValue>>;
  readonly previousRemoved: ReadonlySet<Id>;
  readonly previousAssets: readonly SceneAsset[];
  readonly settle: (result: Result<Settlement>) => void;
}

/** Local, single-writer session with ordered durable writes. [arch p8, p12]
 * [draft] Generated IDs use tab/token/session counters. Returned callback failures preserve codes;
 * backend promise rejections become UNAVAILABLE. Renewal failure fences the session conservatively.
 * Only committed IDs survive reopening; private writes commit in the declared privateState store.
 */
export function createLocalAdapter(options: LocalAdapterOptions): Adapter {
  const { backend, clock } = options;
  const openTabOnly = async (boardId: Id): Promise<Result<Session>> => {
    const memory = createMemoryBackend();
    const memLease = await memory.takeLease(boardId, options.tabId, clock.now());
    const memClaim =
      memLease.ok && memLease.value.kind === "acquired" ? memLease.value.claim : undefined;
    return {
      ok: true,
      value: makeSession({ ...options, backend: memory }, boardId, null, memClaim, true),
    };
  };

  return {
    kind: "local",
    open: async (request) => {
      if (request.signal?.aborted) return problem("UNAVAILABLE", request.boardId, "Open aborted");
      let claim: LeaseClaim | undefined;
      let lockHandle: { release(): void } | undefined;
      const releaseAll = async (): Promise<void> => {
        try {
          if (claim) await backend.releaseLease(claim);
        } finally {
          lockHandle?.release();
          lockHandle = undefined;
        }
      };
      const canFallBack = (failure: Problem): boolean =>
        failure.code === "UNAVAILABLE" &&
        !isVersionOpenFailure(failure) &&
        !request.signal?.aborted;
      try {
        const ready = await backend.prepare?.(request.boardId);
        if (request.signal?.aborted) return problem("UNAVAILABLE", request.boardId, "Open aborted");
        if (ready && !ready.ok) {
          return canFallBack(ready.problem) ? await openTabOnly(request.boardId) : ready;
        }
        if (options.ownership) {
          lockHandle =
            (await options.ownership.claim(request.boardId, { wait: false })) ?? undefined;
          if (!lockHandle && !request.signal?.aborted) {
            lockHandle =
              (await options.ownership.claim(request.boardId, { wait: true })) ?? undefined;
          }
          if (request.signal?.aborted) {
            await releaseAll();
            return problem("UNAVAILABLE", request.boardId, "Open aborted");
          }
        }
        if (lockHandle || !options.ownership) {
          const lease = await backend.takeLease(
            request.boardId,
            options.tabId,
            clock.now(),
            lockHandle !== undefined,
          );
          if (!lease.ok) {
            await releaseAll();
            return canFallBack(lease.problem) ? await openTabOnly(request.boardId) : lease;
          }
          if (lease.value.kind === "acquired") claim = lease.value.claim;
        }
        if (request.signal?.aborted) {
          await releaseAll();
          return problem("UNAVAILABLE", request.boardId, "Open aborted");
        }
        const loaded = await backend.load(request.boardId);
        if (!loaded.ok) {
          await releaseAll();
          return canFallBack(loaded.problem) ? await openTabOnly(request.boardId) : loaded;
        }
        if (request.signal?.aborted) {
          await releaseAll();
          return problem("UNAVAILABLE", request.boardId, "Open aborted");
        }
        return {
          ok: true,
          value: makeSession(options, request.boardId, loaded.value, claim, false, lockHandle),
        };
      } catch {
        await releaseAll();
        return problem("UNAVAILABLE", request.boardId, "Local backend could not open");
      }
    },
  };
}

function makeSession(
  options: LocalAdapterOptions,
  boardId: Id,
  loaded: LoadedBoard | null,
  claim: LeaseClaim | undefined,
  tabOnly: boolean,
  lockHandle?: { release(): void },
): Session {
  const { backend, clock, rules, actorId } = options;
  let scene: Scene = loaded?.scene ?? {
    format: "blanco",
    version: 1,
    id: boardId,
    title: "",
    nodes: [],
    edges: [],
    assets: [],
  };
  let seq = loaded?.board.head ?? 0,
    serial = 0;
  let privateState: Readonly<Record<string, JsonValue>> = Object.fromEntries(
    (loaded?.privateState ?? []).map((record) => [record.key, record.value]),
  );
  let removed: ReadonlySet<Id> = new Set(
    (loaded?.journal ?? [])
      .flatMap((record) =>
        record.ops.flatMap((op) =>
          op.op === "node.remove" || op.op === "edge.remove" ? [op.id] : [],
        ),
      )
      .filter((id) => ![...scene.nodes, ...scene.edges].some((object) => object.id === id)),
  );
  const pending: Pending[] = [];
  let confirmedJournal: readonly JournalRecord[] = loaded?.journal ?? [];
  const seen = new Map<string, { digest: string; result: Result<Receipt> }>();
  const listeners = new Set<(change: Change) => void>(),
    statuses = new Set<(status: SessionStatus) => void>(),
    historyListeners = new Set<() => void>();
  let readOnlyReason: "lease" | "version" | undefined = claim === undefined ? "lease" : undefined,
    closing = false,
    closed = false;
  let reloadFence: AbortSignal | undefined;
  let writeFailure: Problem | undefined;
  let worker: Promise<void> | undefined, closePromise: Promise<void> | undefined;
  let stopRenewal: Cleanup = () => undefined;
  const status = (): SessionStatus =>
    closed
      ? { kind: "closed" }
      : readOnlyReason
        ? { kind: "read-only", reason: readOnlyReason }
        : tabOnly
          ? { kind: "local", durable: false, tabOnly: true }
          : { kind: "local", durable: pending.length === 0 };
  const snapshot = (): Snapshot => ({
    scene,
    seq,
    epoch: 0,
    pendingIds: pending.map((item) => item.receipt.txnId),
  });
  const notifyStatus = (): void => {
    for (const listener of [...statuses]) listener(status());
  };
  const bindings = createTextBindings(
    () => scene,
    (ops, range, undoGroup) => submit(ops, { undoGroup }, range),
  );
  const notify = (
    before: Scene,
    source: Change["source"],
    affected: readonly Id[],
    range?: TextRange,
  ): void => {
    bindings.update(before, scene, source, range);
    const change = { source, affected, snapshot: snapshot() };
    for (const listener of [...listeners]) listener(change);
  };
  for (const record of loaded?.journal ?? []) {
    seen.set(record.txnId, {
      digest: record.digest,
      result: {
        ok: true,
        value: {
          txnId: record.txnId,
          affected: affectedIds(record.ops),
          local: "persisted",
          settled: Promise.resolve({
            ok: true,
            value: {
              seq: record.localSeq,
              epoch: 0,
              outcome: record.settlement?.outcome ?? "applied",
              skipped: record.settlement?.skipped ?? [],
            },
          }),
        },
      },
    });
  }
  const applyWriteToJournal = (
    base: readonly JournalRecord[],
    write: TransactionWrite,
  ): readonly JournalRecord[] => {
    const markSet = write.markUndone ? new Set(write.markUndone.txnIds) : undefined;
    const clearSet = write.clearUndone ? new Set(write.clearUndone) : undefined;
    const updated =
      markSet || clearSet
        ? base.map((record) => {
            if (markSet?.has(record.txnId) && write.markUndone) {
              return { ...record, undoneBy: write.markUndone.undoneBy };
            }
            if (clearSet?.has(record.txnId)) {
              return Object.fromEntries(
                Object.entries(record).filter(([key]) => key !== "undoneBy"),
              ) as unknown as JournalRecord;
            }
            return record;
          })
        : base;
    return [...updated, write.journal];
  };
  const effectiveJournal = (): readonly JournalRecord[] => {
    let current = confirmedJournal;
    for (const item of pending) current = applyWriteToJournal(current, item.write);
    return current;
  };
  let lastUndoTarget = findUndoTarget(confirmedJournal, actorId);
  let lastRedoTarget = findRedoTarget(confirmedJournal, actorId);
  const notifyHistory = (): void => {
    const current = effectiveJournal();
    const nextUndo = findUndoTarget(current, actorId);
    const nextRedo = findRedoTarget(current, actorId);
    if (nextUndo === lastUndoTarget && nextRedo === lastRedoTarget) return;
    lastUndoTarget = nextUndo;
    lastRedoTarget = nextRedo;
    for (const listener of [...historyListeners]) listener();
  };
  const historyPort: HistoryPort = {
    undoTarget: () => findUndoTarget(effectiveJournal(), actorId),
    redoTarget: () => findRedoTarget(effectiveJournal(), actorId),
    subscribe: (listener) => {
      if (!closed) historyListeners.add(listener);
      return () => {
        historyListeners.delete(listener);
      };
    },
  };
  const localAssets = createLocalAssets({
    boardId,
    isClosed: () => closed,
    getSceneAssets: () => scene.assets,
    initialRecords: loaded?.assets ?? [],
  });
  const loseLease = (): void => {
    if (closed || readOnlyReason !== undefined) return;
    readOnlyReason = "lease";
    stopRenewal();
    notifyStatus();
  };
  const checkLease = async (): Promise<void> => {
    if (!claim || closed || readOnlyReason !== undefined) return;
    try {
      const renewed = await backend.renewLease(claim, clock.now());
      if (!renewed.ok || renewed.value.kind === "held") loseLease();
    } catch {
      loseLease();
    }
  };
  const versionChanged = (): boolean => readOnlyReason === "version";
  const rollback = (failure: Result<never>): void => {
    const before = scene,
      affected = new Set<Id>();
    if (!failure.ok) writeFailure = failure.problem;
    const abandoned = pending.splice(0);
    for (const item of [...abandoned].reverse()) {
      const inverse = applyOps(scene, item.write.journal.undo, {
        requestId: item.receipt.txnId,
        maxOps: Math.max(1, item.write.journal.undo.length),
      });
      if (!inverse.ok) throw new Error(`Local rollback failed: ${inverse.problem.message}`);
      scene = { ...inverse.value.scene, assets: item.previousAssets };
      privateState = item.previousPrivate;
      removed = item.previousRemoved;
    }
    for (const item of abandoned) {
      for (const id of item.receipt.affected) affected.add(id);
      item.settle(
        failure.ok
          ? failure
          : { ok: false, problem: { ...failure.problem, requestId: item.receipt.txnId } },
      );
    }
    notify(before, "correction", [...affected]);
    notifyStatus();
    notifyHistory();
  };
  const drain = async (): Promise<void> => {
    while (pending.length) {
      const item = pending[0];
      if (!item) break;
      if (versionChanged()) {
        rollback(problem("UNAVAILABLE", item.receipt.txnId, VERSION_CHANGED_MESSAGE));
        return;
      }
      let result: Result<void>;
      try {
        result = claim
          ? await backend.applyTransaction(item.write, claim)
          : problem("UNAVAILABLE", item.receipt.txnId, "No lease");
      } catch {
        result = problem("UNAVAILABLE", item.receipt.txnId, "Backend write failed");
      }
      if (!result.ok) {
        if (result.problem.code === "UNAVAILABLE") await checkLease();
        if (versionChanged()) {
          rollback(problem("UNAVAILABLE", item.receipt.txnId, VERSION_CHANGED_MESSAGE));
          return;
        }
        rollback({
          ok: false,
          problem: { ...result.problem, ...(closing ? { code: "UNAVAILABLE" as const } : {}) },
        });
        return;
      }
      pending.shift();
      if (item.write.assets?.length) localAssets.markPersisted(item.write.assets);
      confirmedJournal = applyWriteToJournal(confirmedJournal, item.write);
      seq = item.write.board.localSeq;
      item.settle({
        ok: true,
        value: { seq, epoch: 0, outcome: item.outcome, skipped: item.skipped },
      });
      notifyStatus();
    }
  };
  const start = (): void => {
    if (worker) return;
    worker = Promise.resolve()
      .then(drain)
      .finally(() => {
        worker = undefined;
        if (pending.length) start();
      });
  };
  function submit(
    ops: readonly Op[],
    settings: SubmitOptions = {},
    range?: TextRange,
  ): Result<Receipt> {
    if (reloadFence && !reloadFence.aborted)
      return problem("UNAVAILABLE", boardId, "Saving before reload");
    if (closing || closed)
      return problem("UNAVAILABLE", settings.txnId ?? boardId, "Session is closed");
    if (readOnlyReason === "version")
      return problem("UNAVAILABLE", settings.txnId ?? boardId, VERSION_CHANGED_MESSAGE);
    if (readOnlyReason === "lease")
      return problem("PERMISSION_DENIED", settings.txnId ?? boardId, "Another tab owns the lease");
    let txnId = settings.txnId;
    if (txnId === undefined)
      do {
        txnId = `${options.tabId}:${String(claim?.token ?? 0)}:${String(++serial)}`;
      } while (seen.has(txnId));
    let digest: string, submitted: readonly Op[];
    try {
      digest = sha256Utf8(canonicalOps(ops));
      submitted = copy(ops);
    } catch {
      return problem("VALIDATION", txnId, "Operations must be JSON");
    }
    const previous = seen.get(txnId);
    if (previous)
      return previous.digest === digest
        ? previous.result
        : problem("ID_REUSE", txnId, "Transaction id has a different payload");
    const historyOps = submitted.filter(
      (op) => op.op === "history.undo" || op.op === "history.redo",
    );
    let historyPlan: HistoryPlan | undefined;
    let opsToRun: readonly Op[] = submitted;
    if (historyOps.length > 0) {
      const historyOp = historyOps[0];
      if (submitted.length !== 1 || !historyOp) {
        const result = problem(
          "VALIDATION",
          txnId,
          "History operation cannot be combined with other operations",
        );
        seen.set(txnId, { digest, result });
        return result;
      }
      const planned = planHistoryOp(historyOp, effectiveJournal(), actorId);
      if (!planned) {
        const result = problem("RULE_VIOLATION", txnId, "Transaction is not the current target");
        seen.set(txnId, { digest, result });
        return result;
      }
      historyPlan = planned;
      opsToRun = planned.ops;
    }

    const previousPrivate = privateState,
      previousRemoved = removed,
      before = scene;
    let nextScene = scene;
    let normalizedOps: readonly Op[] = [];
    let inverseOps: readonly Op[] = [];
    let affectedList: readonly Id[] = [];
    let removedList: readonly Id[] = [];
    let privateWrites: TransactionWrite["privateWrites"] = [];
    let outcome: Settlement["outcome"] = "applied";
    let skipped: Settlement["skipped"] = [];

    if (historyPlan && opsToRun.length === 0) {
      outcome = "applied";
      skipped = [];
    } else {
      const applied = runTransaction(rules, {
        context: {
          scene,
          actorId,
          role: "owner",
          now: clock.now(),
          readPrivate: (key) => (Object.hasOwn(privateState, key) ? privateState[key] : undefined),
        },
        ops: opsToRun,
        attributeCreations: !historyPlan,
        ...(historyPlan ? { restoredIds: historyPlan.exemptTombstoneIds } : {}),
        env: {
          requestId: txnId,
          ...(historyPlan
            ? { maxOps: Math.max(LIMITS.opsPerTransaction * 2, opsToRun.length) }
            : {}),
          isTombstoned: (id) =>
            removed.has(id) && !(historyPlan?.exemptTombstoneIds.has(id) ?? false),
          assetInfo: localAssets.assetInfo,
        },
      });
      if (!applied.ok) {
        if (historyPlan) {
          outcome = "noop";
          skipped = skipAllOps(opsToRun, applied.problem.message, boardId);
        } else {
          seen.set(txnId, { digest, result: applied });
          return applied;
        }
      } else {
        const output = applied.value;
        nextScene = output.applied.scene;
        normalizedOps = output.normalized;
        inverseOps = output.applied.inverse;
        affectedList = output.applied.affected;
        removedList = output.applied.removed;
        privateWrites = output.privateWrites;
      }
    }

    scene = nextScene;
    for (const write of privateWrites)
      privateState =
        write.value === null
          ? Object.fromEntries(Object.entries(privateState).filter(([key]) => key !== write.key))
          : { ...privateState, [write.key]: write.value };
    const restoredIds = new Set<Id>(
      normalizedOps.flatMap((op) =>
        op.op === "node.add" ? [op.node.id] : op.op === "edge.put" ? [op.id] : [],
      ),
    );
    removed = new Set([...removed, ...removedList].filter((id) => !restoredIds.has(id)));
    const localSeq = seq + pending.length + 1;
    let settle!: (result: Result<Settlement>) => void;
    const settled = new Promise<Result<Settlement>>((resolve) => {
      settle = resolve;
    });
    const receipt: Receipt = {
      txnId,
      affected: affectedList,
      local: "volatile",
      settled,
    };
    const journalRecord: JournalRecord = {
      boardId,
      epoch: 0,
      txnId,
      localSeq,
      actorId,
      ops: normalizedOps,
      submitted,
      digest,
      dependsOn: [...(settings.dependsOn ?? [])],
      undo: inverseOps,
      ...(settings.undoGroup !== undefined ? { undoGroup: settings.undoGroup } : {}),
      ...(historyPlan ? { reverses: historyPlan.targetTxnId } : {}),
      ...(historyPlan ? { settlement: { outcome, skipped } } : {}),
      description: settings.description ?? "",
      at: clock.now(),
    };
    const attachedAssetIds = normalizedOps.flatMap((op) =>
      op.op === "asset.attach" ? [op.assetId] : [],
    );
    const pendingAssets = localAssets.pendingRecords(attachedAssetIds);
    const write: TransactionWrite = {
      board: {
        boardId,
        title: scene.title,
        origin: "local",
        epoch: 0,
        head: localSeq,
        localSeq,
        formatVersion: 1,
        pluginVersions: scene.plugins
          ? Object.fromEntries(scene.plugins.map((plugin) => [plugin.id, plugin.version]))
          : (loaded?.board.pluginVersions ?? {}),
        openedAt: clock.now(),
      },
      scene,
      affected: affectedList,
      removed: removedList,
      privateWrites,
      journal: journalRecord,
      ...(pendingAssets.length > 0 ? { assets: pendingAssets } : {}),
      ...(historyPlan?.markUndoneTxnIds
        ? { markUndone: { txnIds: historyPlan.markUndoneTxnIds, undoneBy: txnId } }
        : {}),
      ...(historyPlan?.clearUndoneTxnIds ? { clearUndone: historyPlan.clearUndoneTxnIds } : {}),
    };
    pending.push({
      receipt,
      write,
      outcome,
      skipped,
      previousPrivate,
      previousRemoved,
      previousAssets: before.assets,
      settle,
    });

    const result: Result<Receipt> = { ok: true, value: receipt };
    seen.set(txnId, { digest, result });
    start();
    notify(before, "local", receipt.affected, range);
    notifyStatus();
    notifyHistory();
    return result;
  }
  const stopVersionWatch =
    backend.onVersionChange?.(() => {
      if (closed || readOnlyReason === "version") return;
      readOnlyReason = "version";
      stopRenewal();
      lockHandle?.release();
      lockHandle = undefined;
      notifyStatus();
    }) ?? (() => undefined);
  if (claim && readOnlyReason === undefined)
    stopRenewal = clock.every(LEASE.renewEvery, () => {
      void checkLease();
    });
  return {
    boardId,
    role: "owner",
    creatorName: (id) => (id === actorId ? options.actorName : undefined),
    capabilities: ["history", "export", "assets"],
    snapshot,
    status,
    submit,
    subscribe: (listener) => {
      if (!closed) listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    subscribeStatus: (listener) => {
      if (!closed) statuses.add(listener);
      return () => {
        statuses.delete(listener);
      };
    },
    text: (at) => bindings.bind(at),
    history: historyPort,
    assets: localAssets.port,
    async prepareReload(signal) {
      reloadFence = signal;
      if (tabOnly) return problem("UNAVAILABLE", boardId, "This board is only stored in this tab");
      while (worker) await worker;
      if (localAssets.pending() && !writeFailure)
        return problem(
          "UNAVAILABLE",
          boardId,
          "Image insertion is incomplete. Keep this tab open and finish inserting the image.",
        );
      return writeFailure ? { ok: false, problem: writeFailure } : { ok: true, value: undefined };
    },
    close: () => {
      if (closePromise) return closePromise;
      closing = true;
      closePromise = (async () => {
        try {
          while (worker) await worker;
        } finally {
          stopVersionWatch();
          stopRenewal();
          try {
            if (claim && !versionChanged()) await backend.releaseLease(claim);
          } finally {
            lockHandle?.release();
            lockHandle = undefined;
            closed = true;
            notifyStatus();
            listeners.clear();
            statuses.clear();
            historyListeners.clear();
            bindings.close();
          }
        }
      })();
      return closePromise;
    },
  };
}

function affectedIds(ops: readonly Op[]): readonly Id[] {
  return [
    ...new Set(
      ops.flatMap((op) => {
        if (op.op === "node.add") return [op.node.id];
        if ("id" in op) return [op.id];
        if ("at" in op) return ["nodeId" in op.at ? op.at.nodeId : op.at.edgeId];
        if (op.op === "asset.attach") return [op.assetId];
        return [];
      }),
    ),
  ];
}
