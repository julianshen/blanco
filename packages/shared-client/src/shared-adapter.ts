import { applyOps, canonicalDigestSync, LIMITS, sha256Utf8, validateScene } from "@blanco/model";
import type {
  AckFrame,
  Capability,
  Checkpoint,
  Cleanup,
  ClientFrame,
  SubmitOp,
  SubmitTxn,
  CommitFrame,
  ExportPolicy,
  Id,
  JsonValue,
  Op,
  Problem,
  ResetFrame,
  Result,
  Role,
  Scene,
  ServerFrame,
  TextAddress,
  Txn,
  WelcomeFrame,
} from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import type {
  Change,
  Draft,
  DraftPort,
  OpenRequest,
  Receipt,
  ResourcePort,
  SessionStatus,
  Settlement,
  Snapshot,
  SubmitOptions,
  TextBinding,
} from "@blanco/session";
import type { Connection, ConnectionClose } from "./contracts";
import { SharedAssets } from "./assets";
import { classifyClose } from "./close-codes";
import type {
  SharedAdapterOptions,
  SharedClientAdapter,
  SharedClientSession,
  SharedHistoryPort,
  SharedOutboxStatus,
} from "./phase2-contracts";
import type { PendingRecord, PendingScope, PendingSnapshot, PendingStore } from "./pending-store";
import { SharedPresence } from "./presence";
import { isHistoryOp, ordinaryOps, restoreSubmitOps, SharedHistory } from "./history";
import { MAX_PENDING_TRANSACTIONS } from "./outbox-limit";
import { bindText, journalTexts, readText, writtenTexts } from "./text";
import { TextFields } from "./text-engine";
import { copy, err, failure, fingerprint, Listeners, ok, validHistoryDescription } from "./values";

const handshakeMs = 15_000;
const bufferLimit = 1024;
const implementedCapabilities: readonly Capability[] = [
  "offlineQueue",
  "presence",
  "richTextMerge",
];

interface KnownReceipt {
  readonly payload: string;
  readonly receipt: Receipt;
  rejected?: Problem;
}

interface Pending {
  readonly txn: SubmitTxn;
  readonly receipt: Receipt;
  readonly description?: string;
  readonly settle: (result: Result<Settlement>) => void;
  readonly submittedAt: number;
  texts: Draft["texts"];
  sent?: Link;
  saving?: true;
  marking?: true;
  transmitted?: true;
  ack?: AckFrame;
  committed?: number;
  uncertain?: true;
}

interface Tail {
  readonly commits: Map<number, CommitFrame>;
  ready?: number;
  checkpointSeq?: number;
}

type Attribution = NonNullable<Change["attribution"]>;

function attributionOf({ actor, description }: CommitFrame): Attribution {
  return copy({ actor, ...(description === undefined ? {} : { description }) });
}

function transactionPayload({
  ops,
  dependsOn,
  description,
}: Pick<Txn, "ops" | "dependsOn" | "description">): string {
  const intent = ops.map((op) => (isHistoryOp(op) ? { op: op.op, txnId: op.txnId } : op));
  const identity = [intent, dependsOn ?? [], ...(description === undefined ? [] : [description])];
  return sha256Utf8(fingerprint(identity));
}

interface Link {
  readonly connection: Connection;
  readonly url: string;
  readonly stop: Cleanup[];
  tail: Tail;
  readonly early: ServerFrame[];
  welcome?: WelcomeFrame;
  reset?: { readonly frame: ResetFrame; readonly abort: AbortController };
  timer?: Cleanup;
  receiptTimer?: Cleanup;
  historyRead?: AbortController;
  live: boolean;
  announcedReady?: true;
}

function compareDrafts(a: Draft, b: Draft): number {
  return b.isolatedAt - a.isolatedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function editable(role: Role): boolean {
  return role === "editor" || role === "owner";
}

function needsAssetMetadata(ops: readonly Op[], scene: Scene): boolean {
  return ops.some(
    (op) => op.op === "asset.attach" && !scene.assets.some(({ id }) => id === op.assetId),
  );
}

function checkpointUrl(socketUrl: string, path: string): string {
  const base = new URL(socketUrl);
  if (base.protocol !== "ws:" && base.protocol !== "wss:") throw new Error("Invalid socket URL");
  base.protocol = base.protocol === "ws:" ? "http:" : "https:";
  const state = new URL(path, base);
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("\\") ||
    state.origin !== base.origin ||
    state.username ||
    state.password
  )
    throw new Error("Invalid checkpoint URL");
  return state.href;
}

/** [draft] Shared adapter using the host’s transport, clock, HTTP and pending-work ports. */
export function createSharedAdapter(options: SharedAdapterOptions): SharedClientAdapter {
  return {
    kind: "shared",
    async open(request: OpenRequest) {
      const session = new SharedSession(request.boardId, options);
      return session.start(request.signal);
    },
  };
}

class SharedSession implements SharedClientSession {
  private negotiated: readonly Capability[] = Object.freeze([]);
  readonly exportPolicy?: ExportPolicy;
  history?: SharedHistoryPort;
  private readonly personalHistory = new SharedHistory();
  private readonly scope: PendingScope;
  private storage = Promise.resolve();
  private storageFailure?: Problem;
  private reloadFence?: AbortSignal;
  private readonly finalizing = new Set<Pending>();
  private readonly pending = new Map<string, Pending>();
  private readonly pendingTransactionLimit: number;
  private currentOutbox: SharedOutboxStatus = Object.freeze({ pending: 0, full: false });
  private readonly known = new Map<string, KnownReceipt>();
  private readonly sceneChanges = new Listeners<Change>();
  private deliveringChanges: Change[] | undefined;
  private readonly statusChanges = new Listeners<SessionStatus>();
  private readonly resourceChanges = new Listeners<{ kind: string; id: Id }>();
  readonly presence: SharedPresence;
  private readonly draftChanges = new Listeners<readonly Draft[]>();
  private readonly bindings = new Set<Cleanup>();
  private draftList: readonly Draft[] = Object.freeze([]);
  private announcedDrafts = this.draftList;
  private confirmed: Scene;
  private confirmedText = new TextFields();
  private projectedText = new TextFields();
  private view: Snapshot;
  private readonly tombstones = new Set<Id>();
  private readonly projectedTombstones = new Set<Id>();
  private readonly privateProjection = new Map<string, JsonValue>();
  private epoch = 0;
  private seq = 0;
  private observedEpoch = 0;
  private bindingCounter = 0;
  private roomRole: Role = "viewer";
  private announcedRole: Role = "viewer";
  private announcedCapabilities = this.negotiated;
  private currentStatus: SessionStatus = { kind: "opening" };
  private link: Link | undefined;
  private cancelRetry: Cleanup | undefined;
  private retryAttempt = 0;
  private reauthenticated = false;
  private opened = false;
  private hadReady = false;
  private barrier = false;
  private needBaseline = false;
  private closed = false;

  readonly drafts: DraftPort = {
    list: () => this.draftList,
    subscribe: (listener) => this.draftChanges.add(listener),
    discard: (id) => {
      const draft = this.draftList.find((draft) => draft.id === id);
      if (!draft || this.closed) return;
      this.persist(
        (store) => store.discard(this.scope, draft),
        () => {
          if (this.closed) return;
          this.draftList = Object.freeze(this.draftList.filter((item) => item !== draft));
          this.announceDrafts();
        },
      );
    },
  };

  readonly resources: ResourcePort = {
    call: (operationId, input) => {
      const http = this.options.http;
      if (!http || this.closed)
        return Promise.resolve(
          err(this.problem("UNAVAILABLE", "Shared resources are unavailable")),
        );
      return http(operationId, input);
    },
    subscribe: (listener) =>
      this.resourceChanges.add(({ kind, id }) => {
        listener(kind, id);
      }),
  };

  readonly assets: SharedAssets;
  readonly creatorName = (id: Id): string | undefined =>
    id === this.options.actor.id ? this.options.actor.name : this.options.memberName?.(id);

  constructor(
    readonly boardId: Id,
    private readonly options: SharedAdapterOptions,
  ) {
    this.scope = { boardId, actorId: options.actor.id };
    const limit = options.pendingTransactionLimit;
    this.pendingTransactionLimit =
      limit !== undefined && Number.isSafeInteger(limit) && limit > 0
        ? Math.min(limit, MAX_PENDING_TRANSACTIONS)
        : MAX_PENDING_TRANSACTIONS;
    if (options.exportPolicy) this.exportPolicy = options.exportPolicy;
    this.presence = new SharedPresence(options.clock, options.actor.id);
    this.assets = new SharedAssets(
      boardId,
      options.assetTransport,
      options.makePreview,
      () => this.capabilities.includes("assets"),
      () => editable(this.role) && !this.barrier,
      (id) => this.confirmed.assets.some((asset) => asset.id === id),
      (id) =>
        [...this.pending.values(), ...this.finalizing].some(({ txn }) =>
          txn.ops.some(
            (op) =>
              (op.op === "asset.attach" && op.assetId === id) ||
              (op.op === "node.assets" && op.assetIds.includes(id)) ||
              (op.op === "node.add" && op.node.assetIds.includes(id)),
          ),
        ),
      (id) => {
        if (id !== undefined) this.resourceChanges.emit({ kind: "asset", id });
        this.refreshStatus();
      },
    );
    this.confirmed = copy({
      format: "blanco",
      version: 1,
      id: boardId,
      title: "",
      nodes: [],
      edges: [],
      assets: [],
    });
    this.view = Object.freeze({
      scene: this.confirmed,
      epoch: 0,
      seq: 0,
      pendingIds: Object.freeze([]),
    });
  }

  get capabilities(): readonly Capability[] {
    return this.negotiated;
  }

  get role(): Role {
    return this.roomRole;
  }

  snapshot(): Snapshot {
    return this.view;
  }

  status(): SessionStatus {
    return this.currentStatus;
  }

  outboxStatus(): SharedOutboxStatus {
    return this.currentOutbox;
  }

  private pendingTransactions(): number {
    return this.pending.size + this.finalizing.size;
  }

  subscribe(listener: (change: Change) => void): Cleanup {
    return this.sceneChanges.add(listener);
  }

  subscribeStatus(listener: (status: SessionStatus) => void): Cleanup {
    return this.statusChanges.add(listener);
  }

  text(at: TextAddress): TextBinding {
    const id = String(++this.bindingCounter);
    const merge = this.capabilities.includes("richTextMerge")
      ? {
          anchorAt: (index: number): string => {
            const anchor = this.projectedText.anchorAt(at, index, this.fieldText(at));
            return anchor ?? "invalid";
          },
          indexOf: (anchor: string): number | null =>
            this.projectedText.indexOf(at, anchor, this.fieldText(at)),
          replace: (from: number, to: number, text: string) => this.replaceText(at, from, to, text),
        }
      : undefined;
    return bindText(
      this,
      at,
      id,
      () => this.observedEpoch,
      (release) => {
        this.bindings.add(release);
        return () => {
          this.bindings.delete(release);
        };
      },
      this.closed,
      merge,
    );
  }

  private fieldText(at: TextAddress): string {
    return readText(this.view.scene, at) ?? "";
  }

  private replaceText(at: TextAddress, from: number, to: number, text: string): Result<Receipt> {
    const engine = this.projectedText.clone();
    const current = this.fieldText(at);
    if (readText(this.view.scene, at) === undefined)
      return err(this.problem("DELETED", "The text object is gone"));
    const edit = engine.edit(at, from, to, text, current);
    if (!edit.ok) return edit;
    const receipt = this.submit([
      {
        op: "text.edit",
        at,
        engine: "yjs-v1",
        base: edit.value.base,
        data: edit.value.data,
      },
    ]);
    if (receipt.ok) this.projectedText = engine;
    return receipt;
  }

  async start(signal?: AbortSignal): Promise<Result<SharedClientSession>> {
    if (signal?.aborted) {
      this.finish();
      return err(this.problem("UNAVAILABLE", "Opening the board was cancelled"));
    }
    const initial = this.recoverAndConnect();
    if (!signal) return this.openResult(await initial);
    return new Promise((resolve) => {
      const abort = (): void => {
        this.finish();
        resolve(err(this.problem("UNAVAILABLE", "Opening the board was cancelled")));
      };
      signal.addEventListener("abort", abort, { once: true });
      void initial.then((problem) => {
        signal.removeEventListener("abort", abort);
        resolve(this.openResult(problem));
      });
    });
  }

  private async recoverAndConnect(): Promise<Problem | undefined> {
    const store = this.options.pendingStore;
    if (store) {
      let result: Result<PendingSnapshot>;
      try {
        result = await store.load(this.scope);
      } catch {
        result = err(this.problem("UNAVAILABLE", "Could not read pending work"));
      }
      if (this.closed) return this.problem("UNAVAILABLE", "The session is closed");
      if (!result.ok) {
        this.finish(result.problem);
        return result.problem;
      }
      this.restorePending(result.value);
      this.refreshStatus();
    }
    return this.connect();
  }

  private restorePending(snapshot: PendingSnapshot): void {
    this.draftList = Object.freeze(copy(snapshot.drafts).toSorted(compareDrafts));
    this.announcedDrafts = this.draftList;
    for (const draft of this.draftList) {
      this.known.set(draft.txnId, {
        payload: transactionPayload(draft),
        rejected: draft.problem,
        receipt: Object.freeze({
          txnId: draft.txnId,
          affected: draft.affected,
          local: "volatile" as const,
          settled: Promise.resolve(err(draft.problem)),
        }),
      });
    }
    for (const record of snapshot.pending) {
      if (record.txn.boardId !== this.boardId) continue;
      const ops = restoreSubmitOps(record.txn.ops);
      if (!ops) {
        // A protocol 1 history entry has no authoritative revision to resend.
        this.persist(
          (store) => store.complete(this.scope, record.txn),
          () => undefined,
        );
        continue;
      }
      const displayDescription = record.txn.description ?? record.description;
      // The IndexedDB store retains the wire description on the record for protocol 2 history.
      const description = ops.some(isHistoryOp) ? displayDescription : record.txn.description;
      const txn: SubmitTxn = copy({
        ...record.txn,
        ops,
        ...(description === undefined ? {} : { description }),
      });
      const affected = new Set<Id>();
      for (const op of record.normalized) {
        if (op.op === "node.add") affected.add(op.node.id);
        else if ("id" in op) affected.add(op.id);
        else if ("at" in op) affected.add("nodeId" in op.at ? op.at.nodeId : op.at.edgeId);
      }
      const entry = this.makePending(
        txn,
        [...affected],
        record.submittedAt,
        displayDescription,
        journalTexts(record.normalized, record.inverse),
      );
      if (record.sent) {
        entry.transmitted = true;
        entry.uncertain = true;
      }
      this.pending.set(txn.id, entry);
      this.known.set(txn.id, {
        payload: transactionPayload(txn),
        receipt: entry.receipt,
      });
    }
  }

  private openResult(problem: Problem | undefined): Result<SharedClientSession> {
    return problem && (this.closed || !problem.retryable) ? err(problem) : ok(this);
  }

  async prepareReload(signal: AbortSignal): Promise<Result<void>> {
    this.reloadFence = signal;
    if (this.assets.pending) {
      const uploads = await this.assets.waitForUploads(signal);
      if (!uploads.ok) return uploads;
    }
    await this.storage;
    if (this.storageFailure) return err(this.storageFailure);
    if (!this.options.pendingStore && this.pending.size)
      return err(this.problem("UNAVAILABLE", "Pending work has no durable store"));
    return ok(undefined);
  }

  close(): Promise<void> {
    this.finish();
    return this.storage;
  }

  private finish(problem = this.problem("UNAVAILABLE", "The session is closed")): void {
    if (this.closed) return;
    this.closed = true;
    this.assets.close();
    this.cancelRetry?.();
    this.detach();
    for (const entry of this.pending.values()) entry.settle(err(problem));
    this.pending.clear();
    for (const entry of this.finalizing) entry.settle(err(problem));
    this.finalizing.clear();
    this.known.clear();
    this.replay("correction");
    for (const release of this.bindings) release();
    this.sceneChanges.clear();
    this.statusChanges.clear();
    this.draftChanges.clear();
    this.presence.close();
    this.personalHistory.close();
    this.resourceChanges.clear();
  }

  private problem(code: Problem["code"], message: string, requestId = this.boardId): Problem {
    return failure(code, requestId, message);
  }

  submit(ops: readonly Op[], options: SubmitOptions = {}): Result<Receipt> {
    const id = options.txnId ?? this.options.newId();
    const reject = (code: Problem["code"], message: string): Result<never> =>
      err(this.problem(code, message, id));
    if (this.reloadFence && !this.reloadFence.aborted)
      return reject("UNAVAILABLE", "Saving before reload");
    if (this.closed) return reject("UNAVAILABLE", "The session is closed");
    if (ops.length > LIMITS.opsPerTransaction) return reject("TOO_LARGE", "Too many operations");
    const dependsOn = options.dependsOn?.length ? options.dependsOn : undefined;
    const description = options.description;
    if (description !== undefined && !validHistoryDescription(description))
      return reject("VALIDATION", "History description must be plain text up to 200 characters");
    const submitted: Txn = {
      boardId: this.boardId,
      id,
      epoch: this.epoch,
      baseSeq: this.seq,
      ops,
      ...(dependsOn === undefined ? {} : { dependsOn }),
      ...(description === undefined ? {} : { description }),
    };
    let payload: string;
    try {
      const bytes = new TextEncoder().encode(
        JSON.stringify({ t: "submit", txn: submitted }),
      ).byteLength;
      if (bytes > LIMITS.frameBytes)
        return reject("TOO_LARGE", "Transaction frame exceeds 512 KiB");
      payload = transactionPayload(submitted);
    } catch {
      return reject("VALIDATION", "Transaction is not JSON serializable");
    }
    const previous = this.known.get(id);
    if (previous)
      return previous.payload === payload
        ? ok(previous.receipt)
        : reject("ID_REUSE", "The transaction id has a different payload");
    if (this.barrier) return reject("STALE_EPOCH", "The board is being restored");
    if (!this.opened) return reject("UNAVAILABLE", "The board is still opening");
    if (!editable(this.role)) return reject("PERMISSION_DENIED", "Role cannot change the document");
    if (!this.link?.live && !this.capabilities.includes("offlineQueue"))
      return reject("UNAVAILABLE", "This board cannot queue offline changes");
    if (this.pendingTransactions() >= this.pendingTransactionLimit)
      return reject("QUOTA", "This edit was not queued.");
    if (!id || dependsOn?.includes(id))
      return reject("VALIDATION", "Invalid transaction id or dependency");
    const failedParent = dependsOn
      ?.map((key) => this.known.get(key)?.rejected)
      .find((item) => item !== undefined);
    if (failedParent) return err(failedParent);
    for (const op of ops) {
      if (op.op !== "asset.attach") continue;
      if (!this.capabilities.includes("assets"))
        return reject("UNAVAILABLE", "Shared assets are unavailable");
      if (this.view.scene.assets.some(({ id }) => id === op.assetId)) continue;
      if (this.assets.status(op.assetId) !== "ready")
        return reject("UNAVAILABLE", "The image upload is not ready");
    }
    const historyOp = ops.find(isHistoryOp);
    let wireOps: readonly SubmitOp[];
    if (historyOp) {
      if (ops.length !== 1) return reject("VALIDATION", "A history operation must be alone");
      if (!this.history || !this.link?.live)
        return reject("UNAVAILABLE", "Shared history is unavailable");
      const revision = this.personalHistory.revisionFor(historyOp);
      if (revision === undefined)
        return reject("RULE_VIOLATION", "This transaction is not the current history target");
      wireOps = [{ ...historyOp, expectedRevision: revision }];
    } else wireOps = ordinaryOps(ops);
    const txn: SubmitTxn = copy({ ...submitted, ops: wireOps });
    if (historyOp) {
      const bytes = new TextEncoder().encode(JSON.stringify({ t: "submit", txn })).byteLength;
      if (bytes > LIMITS.frameBytes)
        return reject("TOO_LARGE", "Transaction frame exceeds 512 KiB");
    }
    const now = this.options.clock.now();
    const before = this.view.scene;
    const waitForAssetMetadata = needsAssetMetadata(txn.ops, before);
    const text = this.projectedText.clone();
    const result =
      historyOp || waitForAssetMetadata
        ? undefined
        : this.project(txn, before, now, this.projectedTombstones, this.privateProjection, text);
    if (result && !result.ok) return result;
    const journalOps = this.options.pendingStore
      ? text.journalOps(result?.value.normalized ?? (waitForAssetMetadata ? txn.ops : []))
      : [];
    if (result) text.reconcile(result.value.normalized, result.value.applied.scene);
    const projected = result?.value;
    const entry = this.makePending(
      txn,
      projected?.applied.affected ?? [],
      now,
      description,
      projected
        ? writtenTexts(projected.normalized, before, projected.applied.scene)
        : waitForAssetMetadata
          ? journalTexts(txn.ops, [])
          : [],
    );
    const { receipt } = entry;
    this.pending.set(id, entry);
    this.known.set(id, { payload, receipt });
    if (this.options.pendingStore) {
      entry.saving = true;
      const record: PendingRecord = {
        txn,
        normalized: journalOps,
        inverse: projected?.applied.inverse ?? [],
        submittedAt: now,
        sent: false,
        ...(entry.description === undefined ? {} : { description: entry.description }),
      };
      this.persist(
        (store) => store.queue(this.scope, record),
        () => {
          delete entry.saving;
          this.sendPending();
        },
      );
    }
    if (projected) {
      this.projectedText = text;
      this.updateOverlays(projected);
      this.publish(
        projected.applied.scene,
        [...this.view.pendingIds, id],
        "local",
        receipt.affected,
      );
    } else this.refreshStatus();
    this.sendPending();
    return ok(receipt);
  }

  private makePending(
    txn: SubmitTxn,
    affected: readonly Id[],
    submittedAt: number,
    description: string | undefined,
    texts: Draft["texts"],
  ): Pending {
    let settle!: Pending["settle"];
    const settled = new Promise<Result<Settlement>>((resolve) => {
      settle = resolve;
    });
    const receipt = Object.freeze({
      txnId: txn.id,
      affected: copy(affected),
      local: "volatile" as const,
      settled,
    });
    return {
      txn,
      receipt,
      settle,
      submittedAt,
      texts,
      ...(description === undefined ? {} : { description }),
    };
  }

  private persist(
    write: (store: PendingStore) => Promise<Result<void>>,
    completed: () => void,
  ): void {
    const store = this.options.pendingStore;
    if (!store) {
      completed();
      return;
    }
    this.storage = this.storage.then(async () => {
      if (this.storageFailure) return;
      let result: Result<void>;
      try {
        result = await write(store);
      } catch {
        result = err(this.problem("UNAVAILABLE", "Could not write pending work"));
      }
      if (!result.ok) {
        this.storageFailure = result.problem;
        this.finish(result.problem);
        return;
      }
      completed();
    });
  }

  private project(
    txn: Txn,
    scene: Scene,
    now: number,
    tombstones: Set<Id>,
    privateValues: Map<string, JsonValue>,
    text: TextFields,
  ): ReturnType<typeof runTransaction> {
    return runTransaction(this.options.rules, {
      context: {
        actorId: this.options.actor.id,
        role: this.role,
        scene,
        now,
        readPrivate: (key) => privateValues.get(key),
      },
      ops: txn.ops,
      attributeCreations: true,
      env: {
        requestId: txn.id,
        isTombstoned: (id) => tombstones.has(id),
        textEngine: (current, op) => text.apply(current, op),
      },
    });
  }

  private updateOverlays(
    result: Extract<ReturnType<typeof runTransaction>, { ok: true }>["value"],
  ): void {
    for (const id of result.applied.removed) this.projectedTombstones.add(id);
    for (const { key, value } of result.privateWrites) {
      if (value === null) this.privateProjection.delete(key);
      else this.privateProjection.set(key, value);
    }
  }

  private isolate(entry: Pending, problem: Problem): void {
    this.pending.delete(entry.txn.id);
    const rejected = copy(problem);
    const known = this.known.get(entry.txn.id);
    if (known) known.rejected = rejected;
    const draft: Draft = copy({
      id: entry.txn.id,
      txnId: entry.txn.id,
      epoch: entry.txn.epoch,
      isolatedAt: this.options.clock.now(),
      problem: rejected,
      ops: entry.txn.ops,
      affected: entry.receipt.affected,
      texts: entry.texts,
      ...(entry.description === undefined ? {} : { description: entry.description }),
    });
    this.finalize(
      entry,
      (store) => store.isolate(this.scope, draft),
      () => {
        entry.settle(err(rejected));
        this.draftList = Object.freeze([...this.draftList, draft].sort(compareDrafts));
      },
    );
  }

  private finalize(
    entry: Pending,
    write: (store: PendingStore) => Promise<Result<void>>,
    completed: () => void,
  ): void {
    this.finalizing.add(entry);
    this.persist(write, () => {
      this.finalizing.delete(entry);
      if (this.closed) return;
      completed();
      if (this.options.pendingStore) {
        this.refreshStatus();
        this.announceDrafts();
        if (this.link) this.watchReceipts(this.link);
      }
    });
  }

  private announceDrafts(): void {
    if (this.draftList === this.announcedDrafts) return;
    this.announcedDrafts = this.draftList;
    this.draftChanges.emit(this.draftList);
  }

  private replay(
    source: Change["source"],
    changed: readonly Id[] = [],
    attributionById?: ReadonlyMap<Id, Attribution>,
  ): void {
    this.projectedTombstones.clear();
    for (const id of this.tombstones) this.projectedTombstones.add(id);
    this.privateProjection.clear();
    const affected = new Set(changed);
    const layers: string[] = [];
    const blocked = new Set<string>();
    let scene = this.confirmed;
    const text = this.confirmedText.clone();
    for (const entry of this.pending.values()) {
      const { txn, ack } = entry;
      if (txn.epoch !== this.epoch || (!this.opened && !this.link?.live)) continue;
      if (ack && ack.seq <= this.seq && ack.epoch === this.epoch) {
        this.pending.delete(txn.id);
        this.retryAttempt = 0;
        this.finalize(
          entry,
          (store) => store.complete(this.scope, txn),
          () => {
            entry.settle(
              ok(
                copy({
                  seq: ack.seq,
                  epoch: ack.epoch,
                  outcome: ack.outcome,
                  skipped: ack.skipped ?? [],
                }),
              ),
            );
          },
        );
        continue;
      }
      if (entry.committed !== undefined) continue;
      const parentProblem = txn.dependsOn
        ?.map((id) => this.known.get(id)?.rejected)
        .find((problem) => problem !== undefined);
      if (parentProblem) {
        this.isolate(
          entry,
          this.problem(parentProblem.code, "A required transaction was rejected", txn.id),
        );
        continue;
      }
      if (
        entry.uncertain ||
        txn.ops.some(isHistoryOp) ||
        needsAssetMetadata(txn.ops, scene) ||
        txn.dependsOn?.some((id) => blocked.has(id))
      ) {
        blocked.add(txn.id);
        continue;
      }
      const result = this.project(
        txn,
        scene,
        entry.submittedAt,
        this.projectedTombstones,
        this.privateProjection,
        text,
      );
      if (!result.ok) {
        // An accepted ACK ahead of the stream is already authoritative.
        if (ack) blocked.add(txn.id);
        else this.isolate(entry, result.problem);
        continue;
      }
      text.reconcile(result.value.normalized, result.value.applied.scene);
      entry.texts = writtenTexts(result.value.normalized, scene, result.value.applied.scene);
      scene = result.value.applied.scene;
      layers.push(txn.id);
      this.updateOverlays(result.value);
      for (const id of result.value.applied.affected) affected.add(id);
    }
    for (const id of this.view.pendingIds) {
      if (!layers.includes(id)) {
        for (const affectedId of this.known.get(id)?.receipt.affected ?? [])
          affected.add(affectedId);
      }
    }
    this.projectedText = text;
    this.publish(scene, layers, source, [...affected], attributionById);
  }

  private publish(
    scene: Scene,
    layers: readonly string[],
    source: Change["source"],
    affected: readonly Id[],
    attributionById?: ReadonlyMap<Id, Attribution>,
  ): void {
    const changed =
      scene !== this.view.scene ||
      this.epoch !== this.view.epoch ||
      this.seq !== this.view.seq ||
      layers.length !== this.view.pendingIds.length ||
      layers.some((id, index) => id !== this.view.pendingIds[index]);
    if (changed) {
      this.view = Object.freeze({
        scene: scene === this.confirmed ? scene : copy(scene),
        epoch: this.epoch,
        seq: this.seq,
        pendingIds: Object.freeze(layers),
      });
    }
    this.refreshStatus();
    if (changed) this.publishChanges(source, affected, attributionById);
    this.announceDrafts();
    if (this.link) this.watchReceipts(this.link);
  }

  private publishChanges(
    source: Change["source"],
    affected: readonly Id[],
    attributionById: ReadonlyMap<Id, Attribution> | undefined,
  ): void {
    const snapshot = this.view;
    if (!attributionById?.size) {
      this.emitChanges([{ source, affected: copy(affected), snapshot }]);
      return;
    }
    // Catch-up publishes the rebased snapshot once. Partition the affected IDs so each
    // notification still identifies the actual author of those objects.
    const groups = new Map<Attribution | undefined, Id[]>();
    for (const id of affected) {
      const attribution = attributionById.get(id);
      const group = groups.get(attribution);
      if (group) group.push(id);
      else groups.set(attribution, [id]);
    }
    this.emitChanges(
      [...groups].map(([attribution, ids]) => ({
        source,
        affected: copy(ids),
        snapshot,
        ...(attribution ? { attribution } : {}),
      })),
    );
  }

  private emitChanges(changes: Change[]): void {
    if (this.deliveringChanges) {
      this.deliveringChanges.push(...changes);
      return;
    }
    // A listener can submit another transaction. Deliver the current batch first.
    this.deliveringChanges = changes;
    try {
      for (const change of changes) this.sceneChanges.emit(change);
    } finally {
      this.deliveringChanges = undefined;
    }
  }

  private refreshStatus(): void {
    const pending = this.pendingTransactions();
    const outboxChanged = pending !== this.currentOutbox.pending;
    if (outboxChanged) {
      this.currentOutbox = Object.freeze({
        pending,
        full: pending >= this.pendingTransactionLimit,
      });
    }
    let status: SessionStatus;
    if (this.closed) status = { kind: "closed" };
    else if (this.barrier) status = { kind: "read-only", reason: "epoch" };
    else if (!this.opened) status = { kind: "opening" };
    else if (!editable(this.role)) status = { kind: "read-only", reason: "role" };
    else
      status = {
        kind: this.link?.live ? "online" : "offline",
        pending: pending + this.assets.pending,
      };
    const prior = this.currentStatus;
    const changed =
      status.kind !== prior.kind ||
      ("pending" in status && (!("pending" in prior) || status.pending !== prior.pending)) ||
      ("reason" in status && (!("reason" in prior) || status.reason !== prior.reason));
    const notify =
      changed ||
      outboxChanged ||
      this.announcedRole !== this.role ||
      this.announcedCapabilities !== this.capabilities;
    if (notify) {
      this.currentStatus = Object.freeze(status);
      this.announcedRole = this.role;
      this.announcedCapabilities = this.capabilities;
    }
    const quiet = pending === 0;
    const historyChanged = this.personalHistory.refresh(
      quiet && status.kind === "online" && this.history !== undefined,
      this.seq,
    );
    // Editors created before room negotiation discover the history capability through status.
    if (historyChanged && !notify) this.currentStatus = Object.freeze(status);
    if (notify || historyChanged) this.statusChanges.emit(this.currentStatus);
  }

  private negotiate(offered: readonly Capability[]): void {
    const accepted = [
      ...new Set(
        offered.filter((item) =>
          item === "assets"
            ? this.options.assetTransport !== undefined
            : item === "comments"
              ? this.options.http !== undefined
              : item === "history"
                ? this.options.getMyHistory !== undefined
                : item === "export"
                  ? this.options.exportPolicy !== undefined
                  : implementedCapabilities.includes(item),
        ),
      ),
    ];
    if (
      accepted.length === this.negotiated.length &&
      accepted.every((item, i) => item === this.negotiated[i])
    )
      return;
    this.negotiated = Object.freeze(accepted);
    if (accepted.includes("history")) this.history = this.personalHistory.port;
    else delete this.history;
    if (!accepted.includes("presence")) this.presence.disable();
  }

  private async connect(): Promise<Problem | undefined> {
    let ticket: Awaited<ReturnType<SharedAdapterOptions["issueTicket"]>>;
    try {
      ticket = await this.options.issueTicket(this.boardId);
    } catch {
      ticket = err(this.problem("UNAVAILABLE", "Could not request a room ticket"));
    }
    if (this.closed) return this.problem("UNAVAILABLE", "The session is closed");
    if (!ticket.ok) {
      if (ticket.problem.retryable) this.retry();
      else this.finish(ticket.problem);
      return ticket.problem;
    }
    const { url, ticket: token } = ticket.value;
    let connection: Connection;
    try {
      connection = this.options.transport.connect(url);
    } catch {
      const problem = this.problem("UNAVAILABLE", "Could not open the room connection");
      this.connectionProblem(problem);
      return problem;
    }
    const helloEpoch = this.needBaseline ? 0 : this.epoch;
    const link: Link = {
      connection,
      url,
      stop: [],
      tail: { commits: new Map() },
      early: [],
      live: false,
    };
    this.link = link;
    link.stop.push(
      connection.onMessage((frame) => {
        if (this.link === link) this.receive(link, frame);
      }),
    );
    link.stop.push(
      connection.onClose((close) => {
        if (this.link === link) this.socketClosed(close);
      }),
    );
    this.watch(link);
    this.send(link, {
      t: "hello",
      ticket: token,
      protocol: 2,
      epoch: helloEpoch,
      since: helloEpoch ? this.seq : 0,
    });
    return undefined;
  }

  private detach(): void {
    const link = this.link;
    this.link = undefined;
    this.personalHistory.invalidate(this.seq);
    this.presence.pause();
    if (!link) return;
    link.timer?.();
    link.receiptTimer?.();
    link.reset?.abort.abort();
    link.historyRead?.abort();
    for (const stop of link.stop) stop();
    link.connection.close();
    for (const entry of this.pending.values()) {
      if (entry.sent === link) {
        delete entry.sent;
      }
    }
  }

  private connectionProblem(problem: Problem): void {
    if (problem.code === "UNAUTHENTICATED") this.reauthenticate(problem);
    else if (problem.retryable) this.retry();
    else this.finish(problem);
  }

  private socketClosed(close: ConnectionClose): void {
    const action = classifyClose(close);
    if (action.kind === "stop") this.finish(this.problem(action.code, action.message));
    else if (action.kind === "reauthenticate")
      this.reauthenticate(this.problem("UNAUTHENTICATED", "The ticket was rejected"));
    else this.retry();
  }

  private reauthenticate(problem: Problem): void {
    if (this.reauthenticated) {
      this.finish(problem);
      return;
    }
    this.reauthenticated = true;
    this.retry();
  }

  private retryFromCheckpoint(): void {
    this.needBaseline = true;
    this.retry();
  }

  private retry(): void {
    if (this.closed) return;
    this.detach();
    if (!this.cancelRetry) {
      const ceiling = Math.min(30_000, 500 * 2 ** Math.min(this.retryAttempt++, 6));
      const delay = Math.floor(Math.min(1, Math.max(0, this.options.random())) * ceiling);
      this.cancelRetry = this.options.clock.schedule(delay, () => {
        this.cancelRetry = undefined;
        void this.connect();
      });
    }
    this.refreshStatus();
  }

  private watch(link: Link): void {
    link.timer?.();
    link.timer = this.options.clock.schedule(handshakeMs, () => {
      if (this.link === link) this.retry();
    });
  }

  private send(link: Link, frame: ClientFrame): void {
    try {
      link.connection.send(frame);
    } catch {
      if (this.link === link) this.retry();
    }
  }

  private isLive(link: Link): boolean {
    return this.link === link && link.live;
  }

  private sendPending(): void {
    const link = this.link;
    if (!link?.live || !editable(this.role)) return;
    for (const entry of this.pending.values()) {
      if (!this.isLive(link)) return;
      if (
        entry.sent === link ||
        entry.saving ||
        entry.marking ||
        entry.ack ||
        entry.txn.epoch !== this.epoch
      )
        continue;
      if (
        entry.txn.dependsOn?.some((id) => {
          const parent = this.pending.get(id);
          return (
            parent !== undefined &&
            parent.committed === undefined &&
            (parent.uncertain === true || parent.sent !== link)
          );
        })
      )
        continue;
      this.transmit(link, entry);
    }
    if (this.link === link) this.watchReceipts(link);
  }

  private transmit(link: Link, entry: Pending): void {
    entry.marking = true;
    this.persist(
      (store) => store.markSent(this.scope, entry.txn),
      () => {
        delete entry.marking;
        if (this.pending.get(entry.txn.id) !== entry) return;
        entry.transmitted = true;
        if (
          this.isLive(link) &&
          editable(this.role) &&
          entry.txn.epoch === this.epoch &&
          !entry.ack
        ) {
          entry.sent = link;
          this.send(link, { t: "submit", txn: entry.txn });
        }
        if (this.options.pendingStore) this.sendPending();
      },
    );
  }

  private watchReceipts(link: Link): void {
    if (!link.live || !editable(this.role) || this.pending.size === 0) {
      link.receiptTimer?.();
      delete link.receiptTimer;
    } else {
      link.receiptTimer ??= this.options.clock.schedule(handshakeMs, () => {
        if (this.link === link) this.retry();
      });
    }
  }

  private observe(link: Link, epoch: number): void {
    if (epoch <= this.observedEpoch) return;
    const previous = this.observedEpoch;
    this.observedEpoch = epoch;
    this.personalHistory.reset();
    link.historyRead?.abort();
    link.tail = { commits: new Map() };
    link.reset?.abort.abort();
    delete link.reset;
    link.live = false;
    this.presence.pause();
    this.watch(link);
    this.barrier = previous !== 0;
    for (const entry of this.pending.values()) {
      if (entry.txn.epoch < epoch)
        this.isolate(entry, this.problem("STALE_EPOCH", "The board was restored", entry.txn.id));
    }
    if (this.barrier) this.replay("correction");
  }

  private receive(link: Link, frame: ServerFrame): void {
    if (frame.t === "error") {
      this.connectionProblem(frame.problem);
      return;
    }
    if (frame.t === "role.changed" && frame.role === null) {
      this.finish(this.problem("PERMISSION_DENIED", "Board access was revoked"));
      return;
    }
    if (frame.t === "welcome") {
      if (link.welcome) return;
      if (frame.actor.id !== this.options.actor.id) {
        this.finish(this.problem("UNAUTHENTICATED", "The ticket belongs to another actor"));
        return;
      }
      if (frame.epoch < this.observedEpoch) {
        this.retry();
        return;
      }
      link.welcome = frame;
      this.roomRole = frame.role;
      this.negotiate(frame.capabilities);
      this.observe(link, frame.epoch);
      this.refreshStatus();
      for (const item of link.early.splice(0)) {
        if (this.link !== link) return;
        this.receive(link, item);
      }
      return;
    }
    if (!link.welcome) {
      link.early.push(frame);
      if (link.early.length > bufferLimit) this.retryFromCheckpoint();
      return;
    }
    switch (frame.t) {
      case "reset":
        if (frame.epoch >= this.observedEpoch) this.reset(link, frame);
        break;
      case "ready":
      case "commit": {
        if (frame.epoch < this.observedEpoch) return;
        if (frame.t === "ready") this.reauthenticated = false;
        if (frame.t === "commit" && frame.epoch === this.epoch && frame.seq <= this.seq) return;
        if (frame.t === "ready" && frame.epoch === this.epoch && link.live) return;
        this.observe(link, frame.epoch);
        const tail = link.tail;
        if (frame.t === "ready") tail.ready = Math.max(tail.ready ?? 0, frame.seq);
        else if (!tail.commits.has(frame.seq)) tail.commits.set(frame.seq, frame);
        if (tail.commits.size > bufferLimit) this.retryFromCheckpoint();
        else this.drain(link);
        break;
      }
      case "ack": {
        const entry = this.pending.get(frame.txnId);
        if (entry?.txn.epoch !== frame.epoch || this.observedEpoch !== frame.epoch) return;
        if (!entry.ack && entry.txn.ops.some(isHistoryOp)) this.refreshHistory(link, frame.seq);
        entry.ack = copy(frame);
        if (link.live && this.epoch === frame.epoch && this.seq >= frame.seq) {
          this.replay("correction");
          this.sendPending();
        }
        break;
      }
      case "reject": {
        const entry = this.pending.get(frame.txnId);
        if (!entry || entry.ack || entry.committed !== undefined) return;
        const history = entry.txn.ops.some(isHistoryOp);
        if (history) this.refreshHistory(link, this.seq);
        if (frame.problem.retryable && !(history && frame.problem.code === "CONFLICT"))
          this.retry();
        else {
          if (history) {
            this.pending.delete(entry.txn.id);
            const known = this.known.get(entry.txn.id);
            if (known) known.rejected = frame.problem;
            this.finalize(
              entry,
              (store) => store.complete(this.scope, entry.txn),
              () => {
                entry.settle(err(frame.problem));
              },
            );
          } else this.isolate(entry, frame.problem);
          this.replay("correction", entry.receipt.affected);
        }
        break;
      }
      case "role.changed":
        if (frame.role !== null) {
          const wasEditable = editable(this.role);
          this.roomRole = frame.role;
          if (!editable(this.role)) {
            link.historyRead?.abort();
            this.personalHistory.invalidate(this.seq);
            // Confirmed/acknowledged entries still wait for their other signal.
            for (const entry of this.pending.values()) {
              if (!entry.ack && entry.committed === undefined)
                this.isolate(
                  entry,
                  this.problem(
                    "PERMISSION_DENIED",
                    "Role cannot change the document",
                    entry.txn.id,
                  ),
                );
            }
          } else if (!wasEditable) this.refreshHistory(link, this.seq);
          this.replay("correction");
          this.sendPending();
        }
        break;
      case "presence.set":
        if (this.capabilities.includes("presence")) this.presence.receive(frame);
        break;
      case "resource.changed":
        this.resourceChanges.emit({ kind: frame.kind, id: frame.id });
        break;
      case "pong":
        break;
    }
  }

  private reset(link: Link, frame: ResetFrame): void {
    if (frame.epoch === this.epoch && frame.seq < this.seq) return;
    const last = link.reset;
    if (last?.frame.epoch === frame.epoch && last.frame.seq >= frame.seq) return;
    if (link.live && frame.epoch === this.epoch && frame.seq === this.seq) return;
    this.observe(link, frame.epoch);
    if (this.link !== link) return;
    let url: string;
    try {
      url = checkpointUrl(link.url, frame.stateUrl);
    } catch {
      this.connectionProblem(this.problem("VALIDATION", "Invalid checkpoint URL"));
      return;
    }
    link.live = false;
    link.historyRead?.abort();
    this.personalHistory.invalidate(frame.seq);
    this.presence.pause();
    const tail = link.tail;
    tail.checkpointSeq = frame.seq;
    link.reset?.abort.abort();
    const reset = { frame, abort: new AbortController() };
    link.reset = reset;
    this.watch(link);
    this.refreshStatus();
    this.watchReceipts(link);
    void this.installCheckpoint(link, reset, url);
  }

  private async installCheckpoint(
    link: Link,
    reset: NonNullable<Link["reset"]>,
    url: string,
  ): Promise<void> {
    let result: Result<Checkpoint>;
    try {
      result = await this.options.fetchState(url, reset.abort.signal);
    } catch {
      result = err(this.problem("UNAVAILABLE", "Could not fetch the room checkpoint"));
    }
    if (this.link !== link || link.reset !== reset) return;
    if (!result.ok) {
      this.connectionProblem(result.problem);
      return;
    }
    const checkpoint = result.value;
    const { frame } = reset;
    let valid: boolean;
    try {
      const header: { format: string; version: number } = checkpoint;
      valid =
        header.format === "blanco-checkpoint" &&
        header.version === 1 &&
        checkpoint.boardId === this.boardId &&
        checkpoint.scene.id === this.boardId &&
        checkpoint.epoch === frame.epoch &&
        checkpoint.seq === frame.seq &&
        Array.isArray(checkpoint.tombstones) &&
        checkpoint.tombstones.every((id) => typeof id === "string") &&
        (link.welcome?.epoch !== checkpoint.epoch ||
          (checkpoint.engine === link.welcome.engine &&
            checkpoint.rulesVersion === link.welcome.rulesVersion)) &&
        validateScene(checkpoint.scene).length === 0 &&
        checkpoint.digest === canonicalDigestSync(checkpoint.scene);
    } catch {
      valid = false;
    }
    if (!valid) {
      this.retry();
      return;
    }
    delete link.reset;
    if (this.epoch === frame.epoch && frame.seq > this.seq) {
      for (const entry of this.pending.values()) {
        if (!entry.ack && entry.committed === undefined && entry.transmitted)
          entry.uncertain = true;
      }
    }
    const oldScene = this.confirmed;
    this.confirmedText = TextFields.fromCheckpoint(checkpoint.engineState);
    this.projectedText = this.confirmedText.clone();
    this.confirmed = copy(checkpoint.scene);
    this.tombstones.clear();
    for (const id of checkpoint.tombstones) this.tombstones.add(id);
    this.epoch = frame.epoch;
    this.seq = frame.seq;
    this.needBaseline = false;
    const tail = link.tail;
    for (const seq of tail.commits.keys()) {
      if (seq <= this.seq) tail.commits.delete(seq);
    }
    const affected = [oldScene, this.confirmed].flatMap((scene) =>
      [...scene.nodes, ...scene.edges].map(({ id }) => id),
    );
    this.drain(link, affected);
  }

  private drain(link: Link, checkpointAffected?: readonly Id[]): void {
    if (this.link !== link || link.reset || this.epoch !== this.observedEpoch || this.needBaseline)
      return;
    const tail = link.tail;
    if (!link.live && !this.prefixReady(link, tail)) {
      if (checkpointAffected) this.replay("correction", checkpointAffected);
      return;
    }
    const affected = new Set(checkpointAffected);
    const attributionById = new Map<Id, Attribution>();
    let source: Change["source"] = checkpointAffected ? "correction" : "remote";
    let ownCommit = false;
    let commit = tail.commits.get(this.seq + 1);
    while (commit) {
      tail.commits.delete(commit.seq);
      const changed = this.installCommit(commit);
      if (!changed) {
        this.retryFromCheckpoint();
        this.replay(source, [...affected], attributionById);
        return;
      }
      const own = commit.actor.id === this.options.actor.id;
      ownCommit ||= own;
      const attribution = own ? undefined : attributionOf(commit);
      for (const id of changed) {
        affected.add(id);
        if (attribution) attributionById.set(id, attribution);
        else attributionById.delete(id);
      }
      if (own && this.known.has(commit.txnId)) source = "correction";
      commit = tail.commits.get(this.seq + 1);
    }
    const becameLive = !link.live;
    if (becameLive) {
      this.barrier = false;
      this.opened = true;
      if (this.pending.size === 0) this.retryAttempt = 0;
      link.live = true;
      link.timer?.();
      delete link.timer;
    }
    if (tail.commits.size) this.retry();
    if (becameLive || ownCommit) this.refreshHistory(link, this.seq);
    this.replay(source, [...affected], attributionById);
    if (becameLive && this.isLive(link)) {
      if (this.capabilities.includes("presence"))
        this.presence.ready((frame) => {
          this.send(link, frame);
        });
      if (!link.announcedReady && this.isLive(link)) {
        link.announcedReady = true;
        if (this.hadReady) this.resourceChanges.emit({ kind: "*", id: "" });
        this.hadReady = true;
      }
    }
    this.sendPending();
  }

  private refreshHistory(link: Link, seq: number): void {
    const fetch = this.options.getMyHistory;
    if (!fetch || !this.history || !this.isLive(link) || !editable(this.role)) return;
    link.historyRead?.abort();
    const request = new AbortController();
    link.historyRead = request;
    this.personalHistory.invalidate(seq);
    this.refreshStatus();
    const epoch = this.epoch;
    void this.readHistory(link, request, fetch, epoch);
  }

  private async readHistory(
    link: Link,
    request: AbortController,
    fetch: NonNullable<SharedAdapterOptions["getMyHistory"]>,
    epoch: number,
  ): Promise<void> {
    try {
      const result = await fetch(this.boardId, request.signal);
      if (
        request.signal.aborted ||
        link.historyRead !== request ||
        !this.isLive(link) ||
        this.epoch !== epoch
      )
        return;
      if (result.ok)
        this.personalHistory.accept(result.value, this.boardId, this.options.actor.id, epoch);
      this.refreshStatus();
    } catch {
      // An unavailable read leaves the controls disabled until the next protocol event.
    } finally {
      if (link.historyRead === request) delete link.historyRead;
    }
  }

  private prefixReady(link: Link, tail: Tail): boolean {
    const welcomeHead = link.welcome?.epoch === this.epoch ? link.welcome.head : 0;
    const ready = tail.ready;
    if (ready === undefined || ready < Math.max(welcomeHead, tail.checkpointSeq ?? 0)) return false;
    if (ready - this.seq > tail.commits.size) return false;
    for (let seq = this.seq + 1; seq <= ready; seq++) {
      if (!tail.commits.has(seq)) return false;
    }
    return true;
  }

  private installCommit(commit: CommitFrame): readonly Id[] | undefined {
    const assets = new Map(commit.assets?.map((asset) => [asset.id, asset]));
    // Check before applying any text update from the commit.
    if (
      commit.ops.some(
        (op) =>
          op.op === "asset.attach" &&
          !assets.has(op.assetId) &&
          !this.confirmed.assets.some(({ id }) => id === op.assetId),
      )
    )
      return undefined;
    const result = applyOps(this.confirmed, commit.ops, {
      requestId: commit.txnId,
      isTombstoned: (id) => this.tombstones.has(id),
      textEngine: (current, op) => this.confirmedText.apply(current, op),
      assetInfo: (id) => assets.get(id),
    });
    if (!result.ok) return undefined;
    this.confirmedText.reconcile(commit.ops, result.value.scene);
    this.confirmed = copy(result.value.scene);
    this.seq = commit.seq;
    for (const id of result.value.removed) this.tombstones.add(id);
    const entry = this.pending.get(commit.txnId);
    if (entry && commit.actor.id === this.options.actor.id) entry.committed = commit.seq;
    return result.value.affected;
  }
}
