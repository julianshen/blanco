import { applyOps, sha256Utf8 } from "@blanco/model";
import type { Cleanup, Id, JsonValue, Op, Result, Scene } from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import type { RuleSet } from "@blanco/rules";
import type {
  Adapter,
  Change,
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
import { createMemoryBackend } from "./memory-backend";
import { LEASE } from "./store";
import { canonicalOps, copy, problem } from "./json";
import { createTextBindings } from "./text";
import type { TextRange } from "./text";

export interface LocalAdapterOptions {
  readonly backend: LocalBackend;
  readonly rules: RuleSet;
  readonly clock: LocalClock;
  readonly actorId: Id;
  readonly tabId: string;
}
interface Pending {
  readonly receipt: Receipt;
  readonly write: TransactionWrite;
  readonly previousPrivate: Readonly<Record<string, JsonValue>>;
  readonly previousRemoved: ReadonlySet<Id>;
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
      try {
        const lease = await backend.takeLease(request.boardId, options.tabId, clock.now());
        if (!lease.ok) {
          if (lease.problem.code === "UNAVAILABLE" && !request.signal?.aborted) {
            return await openTabOnly(request.boardId);
          }
          return lease;
        }
        if (lease.value.kind === "acquired") claim = lease.value.claim;
        if (request.signal?.aborted) {
          if (claim) await backend.releaseLease(claim);
          return problem("UNAVAILABLE", request.boardId, "Open aborted");
        }
        const loaded = await backend.load(request.boardId);
        if (!loaded.ok) {
          if (claim) await backend.releaseLease(claim);
          if (loaded.problem.code === "UNAVAILABLE" && !request.signal?.aborted) {
            return await openTabOnly(request.boardId);
          }
          return loaded;
        }
        if (request.signal?.aborted) {
          if (claim) await backend.releaseLease(claim);
          return problem("UNAVAILABLE", request.boardId, "Open aborted");
        }
        return {
          ok: true,
          value: makeSession(options, request.boardId, loaded.value, claim, false),
        };
      } catch {
        if (claim) await backend.releaseLease(claim);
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
  const seen = new Map<string, { digest: string; result: Result<Receipt> }>();
  const listeners = new Set<(change: Change) => void>(),
    statuses = new Set<(status: SessionStatus) => void>();
  let readonly = claim === undefined,
    closing = false,
    closed = false;
  let worker: Promise<void> | undefined, closePromise: Promise<void> | undefined;
  let stopRenewal: Cleanup = () => undefined;
  const status = (): SessionStatus =>
    closed
      ? { kind: "closed" }
      : readonly
        ? { kind: "read-only", reason: "lease" }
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
    (ops, range) => submit(ops, undefined, range),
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
            value: { seq: record.localSeq, epoch: 0, outcome: "applied", skipped: [] },
          }),
        },
      },
    });
  }
  const checkLease = async (): Promise<void> => {
    if (!claim || closed || readonly) return;
    try {
      const renewed = await backend.renewLease(claim, clock.now());
      if (!renewed.ok || renewed.value.kind === "held") {
        readonly = true;
        stopRenewal();
        notifyStatus();
      }
    } catch {
      readonly = true;
      stopRenewal();
      notifyStatus();
    }
  };
  const rollback = (failure: Result<never>): void => {
    const before = scene,
      affected = new Set<Id>();
    const abandoned = pending.splice(0);
    for (const item of [...abandoned].reverse()) {
      const inverse = applyOps(scene, item.write.journal.undo, {
        requestId: item.receipt.txnId,
        maxOps: Math.max(1, item.write.journal.undo.length),
      });
      if (!inverse.ok) throw new Error(`Local rollback failed: ${inverse.problem.message}`);
      scene = inverse.value.scene;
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
  };
  const drain = async (): Promise<void> => {
    while (pending.length) {
      const item = pending[0];
      if (!item) break;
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
        rollback({
          ok: false,
          problem: { ...result.problem, ...(closing ? { code: "UNAVAILABLE" as const } : {}) },
        });
        return;
      }
      pending.shift();
      seq = item.write.board.localSeq;
      item.settle({ ok: true, value: { seq, epoch: 0, outcome: "applied", skipped: [] } });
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
    if (closing || closed)
      return problem("UNAVAILABLE", settings.txnId ?? boardId, "Session is closed");
    if (readonly)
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
    if (submitted.some((op) => op.op === "asset.attach")) {
      const result = problem("UNAVAILABLE", txnId, "Assets are not available in this core");
      seen.set(txnId, { digest, result });
      return result;
    }
    const applied = runTransaction(rules, {
      context: {
        scene,
        actorId,
        role: "owner",
        now: clock.now(),
        readPrivate: (key) => (Object.hasOwn(privateState, key) ? privateState[key] : undefined),
      },
      ops: submitted,
      env: { requestId: txnId, isTombstoned: (id) => removed.has(id) },
    });
    if (!applied.ok) {
      seen.set(txnId, { digest, result: applied });
      return applied;
    }
    const previousPrivate = privateState,
      previousRemoved = removed,
      before = scene;
    const output = applied.value;
    scene = output.applied.scene;
    for (const write of output.privateWrites)
      privateState =
        write.value === null
          ? Object.fromEntries(Object.entries(privateState).filter(([key]) => key !== write.key))
          : { ...privateState, [write.key]: write.value };
    removed = new Set([...removed, ...output.applied.removed]);
    const localSeq = seq + pending.length + 1;
    let settle!: (result: Result<Settlement>) => void;
    const settled = new Promise<Result<Settlement>>((resolve) => {
      settle = resolve;
    });
    const receipt: Receipt = {
      txnId,
      affected: output.applied.affected,
      local: "volatile",
      settled,
    };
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
      affected: output.applied.affected,
      removed: output.applied.removed,
      privateWrites: output.privateWrites,
      journal: {
        boardId,
        epoch: 0,
        txnId,
        localSeq,
        actorId,
        ops: output.normalized,
        submitted,
        digest,
        dependsOn: [...(settings.dependsOn ?? [])],
        undo: output.applied.inverse,
        description: settings.description ?? "",
        at: clock.now(),
      },
    };
    pending.push({ receipt, write, previousPrivate, previousRemoved, settle });
    const result: Result<Receipt> = { ok: true, value: receipt };
    seen.set(txnId, { digest, result });
    start();
    notify(before, "local", receipt.affected, range);
    notifyStatus();
    return result;
  }
  if (claim)
    stopRenewal = clock.every(LEASE.renewEvery, () => {
      void checkLease();
    });
  return {
    boardId,
    role: "owner",
    capabilities: ["export"],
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
    assets: {
      stage: () => Promise.resolve(problem("UNAVAILABLE", boardId, "Assets are unavailable")),
      status: () => "unavailable",
      retry: () => Promise.resolve(problem("UNAVAILABLE", boardId, "Assets are unavailable")),
      read: () => Promise.resolve(problem("UNAVAILABLE", boardId, "Assets are unavailable")),
    },
    close: () => {
      if (closePromise) return closePromise;
      closing = true;
      closePromise = (async () => {
        try {
          while (worker) await worker;
        } finally {
          stopRenewal();
          try {
            if (claim) await backend.releaseLease(claim);
          } finally {
            closed = true;
            notifyStatus();
            listeners.clear();
            statuses.clear();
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
