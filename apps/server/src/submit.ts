import { createHash, randomUUID } from "node:crypto";
import { applyOps, canonicalDigestSync, canonicalJson, LIMITS } from "@blanco/model";
import type {
  AckFrame,
  Actor,
  CommitFrame,
  Id,
  JsonValue,
  Op,
  Problem,
  RejectFrame,
  Result,
  Scene,
  SceneAsset,
  SubmitTxn,
} from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import type { PipelineOutput, RuleSet } from "@blanco/rules";
import { deferDomainValidation } from "./authority-rules.ts";
import { normalizeOrderKeys } from "./order-key.ts";
import type { Clock } from "./http.ts";
import { problem } from "./problems.ts";
import type {
  BoardRecord,
  CheckpointRecord,
  CommitRecord,
  HistoryLink,
  ReceiptRecord,
  StoragePort,
} from "./storage.ts";
import {
  buildCheckpoint,
  commitNeedsCheckpoint,
  opsBytes,
  shouldCheckpoint,
  statePath,
  type CheckpointLimits,
} from "./recovery.ts";
import { projectThreadPositions } from "./thread-anchors.ts";
import { planInverse } from "./undo.ts";
import { emptyHistory, recordHistoryAction, recordHistoryEdit } from "./history-heads.ts";
import type { ResetBus, ResourceBus } from "./events.ts";
import { DEMO_IDENTITIES } from "./auth.ts";
import { engineStateFromCheckpoint, RoomTextEngine, type EngineState } from "./text-engine.ts";
import {
  closesWorkshopRound,
  matchesWorkshopCompensation,
  observeWorkshopVotes,
  planWorkshopHistory,
  retireWorkshopIntents,
  workshopHistoryWrites,
  workshopIntent,
  workshopRulesVersion,
  workshopSkip,
} from "./workshop-history.ts";
import { workshopVoteCommand, type WorkshopVoteEffect } from "@blanco/plugin-workshop/rules";

async function readyAttachments(
  storage: StoragePort,
  boardId: string,
  ops: readonly Op[],
): Promise<Map<Id, SceneAsset>> {
  const attachments = new Map<Id, SceneAsset>();
  for (const op of ops) {
    if (op.op !== "asset.attach" || attachments.has(op.assetId)) continue;
    const asset = await storage.getAsset(boardId, op.assetId);
    if (asset?.state === "ready")
      attachments.set(asset.id, {
        id: asset.id,
        sha256: asset.sha256,
        name: asset.name,
        mediaType: asset.mediaType,
        size: asset.size,
        width: asset.width,
        height: asset.height,
      });
  }
  return attachments;
}

async function commitAssets(
  storage: StoragePort,
  commit: CommitRecord,
): Promise<readonly SceneAsset[]> {
  // Older demo rows can still be replayed from their reservations.
  return (
    commit.assets ?? [...(await readyAttachments(storage, commit.boardId, commit.ops)).values()]
  );
}

function replayCommitFrame(commit: CommitRecord, assets: readonly SceneAsset[]): CommitFrame {
  const actor = DEMO_IDENTITIES.find(({ id }) => id === commit.actorId);
  return {
    t: "commit",
    epoch: commit.epoch,
    seq: commit.seq,
    txnId: commit.txnId,
    actor: { id: commit.actorId, name: actor?.name ?? commit.actorId },
    at: commit.at,
    ops: commit.ops,
    ...(assets.length === 0 ? {} : { assets }),
    ...(commit.description === undefined ? {} : { description: commit.description }),
  };
}

export interface SubmitInput {
  readonly boardId: string;
  readonly actor: Actor;
  readonly txn: SubmitTxn;
  readonly requestId: string;
}

export type SubmitOutcome = { readonly ack: AckFrame } | { readonly reject: RejectFrame };

export interface SubmitService {
  withRoomLock<T>(boardId: string, body: () => Promise<T>): Promise<T>;
  /** Caller holds the room lock. An undefined watermark requires a baseline. */
  catchUp(
    board: BoardRecord,
    since: number | undefined,
  ): Promise<{
    readonly checkpoint: CheckpointRecord | undefined;
    readonly tail: readonly CommitFrame[];
  }>;
  /** Caller holds the room lock. Returns a checkpoint at the current head. */
  ensureCheckpoint(boardId: string): Promise<CheckpointRecord>;
  /** Caller holds the room lock. */
  currentScene(boardId: string): Promise<Scene>;
  submit(input: SubmitInput, publish: (commit: CommitFrame) => void): Promise<SubmitOutcome>;
}

export interface SubmitDeps {
  readonly storage: StoragePort;
  readonly rules: RuleSet;
  readonly clock: Clock;
  readonly checkpointLimits: CheckpointLimits;
  readonly resetBus: ResetBus;
  readonly resourceBus: ResourceBus;
}

interface RoomProjection {
  epoch: number;
  head: number;
  scene: Scene;
  tombstones: Set<Id>;
  readonly privateState: Map<string, JsonValue>;
  engineState: EngineState;
  commitsSince: number;
  bytesSince: number;
  needsReset: boolean;
}

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown): unknown => {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      return Object.fromEntries(
        Object.entries(item).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
      );
    }
    return item;
  });
}

function digestTxn(txn: SubmitTxn): Uint8Array {
  return createHash("sha256").update(stableJson(txn)).digest();
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function sceneChanged(before: Scene, after: Scene, affected: readonly Id[]): boolean {
  // Asset metadata is immutable once registered. Compare only the affected canvas objects.
  if (before.assets.length !== after.assets.length) return true;
  if (affected.length === 0) return false;
  const ids = new Set(affected);
  const subset = (scene: Scene): Scene => ({
    ...scene,
    nodes: scene.nodes.filter(({ id }) => ids.has(id)),
    edges: scene.edges.filter(({ id }) => ids.has(id)),
    assets: [],
  });
  return canonicalJson(subset(before)) !== canonicalJson(subset(after));
}

function emptyScene(boardId: string, title: string): Scene {
  return { format: "blanco", version: 1, id: boardId, title, nodes: [], edges: [], assets: [] };
}

function isFrame(value: unknown): value is AckFrame | RejectFrame {
  return (
    value !== null &&
    typeof value === "object" &&
    (("t" in value && value.t === "ack") || ("t" in value && value.t === "reject"))
  );
}

function replay(receipt: ReceiptRecord): SubmitOutcome {
  if (isFrame(receipt.result)) {
    return receipt.result.t === "ack" ? { ack: receipt.result } : { reject: receipt.result };
  }
  if (receipt.accepted && receipt.epoch !== null && receipt.seq !== null) {
    return {
      ack: {
        t: "ack",
        txnId: receipt.txnId,
        epoch: receipt.epoch,
        seq: receipt.seq,
        outcome: "applied",
      },
    };
  }
  return {
    reject: {
      t: "reject",
      txnId: receipt.txnId,
      problem: problem("ID_REUSE", "The previous result could not be replayed", receipt.txnId),
    },
  };
}

function rejection(txnId: string, body: Problem): SubmitOutcome {
  return { reject: { t: "reject", txnId, problem: body } };
}

function retryable(input: SubmitInput): SubmitOutcome {
  return rejection(
    input.txn.id,
    problem(
      "UNAVAILABLE",
      "The transaction could not be committed",
      input.requestId,
      undefined,
      true,
    ),
  );
}

export function createSubmitService(deps: SubmitDeps): SubmitService {
  const locks = new Map<string, Promise<void>>();
  const rooms = new Map<string, RoomProjection>();

  const withLock = async <T>(boardId: string, body: () => Promise<T>): Promise<T> => {
    const prior = locks.get(boardId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const queued = prior.then(() => gate);
    locks.set(boardId, queued);
    await prior;
    try {
      return await body();
    } finally {
      release();
      if (locks.get(boardId) === queued) locks.delete(boardId);
    }
  };

  const validCheckpoint = (record: CheckpointRecord, board: BoardRecord): boolean => {
    const { document } = record;
    return (
      record.boardId === board.id &&
      document.boardId === board.id &&
      document.scene.id === board.id &&
      record.epoch === board.epoch &&
      document.epoch === board.epoch &&
      document.seq === record.seq &&
      record.seq >= 0 &&
      record.seq <= board.head &&
      document.engine === board.engine &&
      document.rulesVersion === board.rulesVersion &&
      record.digest === document.digest &&
      document.digest === canonicalDigestSync(document.scene)
    );
  };

  const sameIds = (left: ReadonlySet<Id>, right: ReadonlySet<Id>): boolean =>
    left.size === right.size && [...left].every((id) => right.has(id));

  /** Verify the complete durable prefix before making a checkpoint addressable. */
  const replayDurable = async (
    board: BoardRecord,
    room: RoomProjection,
  ): Promise<
    | { readonly scene: Scene; readonly tombstones: Set<Id>; readonly engine: EngineState }
    | undefined
  > => {
    const previous = await deps.storage.getLatestCheckpoint(board.id, board.epoch);
    if (previous && !validCheckpoint(previous, board)) return undefined;
    let durable = previous?.document.scene ?? emptyScene(board.id, board.title);
    const tombstones = new Set(previous?.document.tombstones);
    const engine = new RoomTextEngine(
      engineStateFromCheckpoint(previous?.document.engineState ?? []),
      board.engine,
    );
    const since = previous?.seq ?? 0;
    let seq = since;
    for (const commit of await deps.storage.loadCommits(board.id, board.epoch)) {
      if (commit.seq <= since) continue;
      if (commit.boardId !== board.id || commit.epoch !== board.epoch || commit.seq !== seq + 1)
        return undefined;
      for (const id of commit.restored) tombstones.delete(id);
      const attachments = new Map(
        (await commitAssets(deps.storage, commit)).map((asset) => [asset.id, asset]),
      );
      const applied = applyOps(durable, commit.ops, {
        requestId: commit.txnId,
        maxOps: commit.ops.length,
        isTombstoned: (id) => tombstones.has(id),
        textEngine: (current, op) => engine.apply(current, op),
        assetInfo: (assetId) => attachments.get(assetId),
      });
      if (!applied.ok) return undefined;
      engine.reconcile(commit.ops, applied.value.scene);
      seq = commit.seq;
      durable = applied.value.scene;
      for (const id of applied.value.removed) tombstones.add(id);
    }
    if (
      seq !== board.head ||
      canonicalDigestSync(durable) !== canonicalDigestSync(room.scene) ||
      !sameIds(tombstones, room.tombstones)
    )
      return undefined;
    return { scene: durable, tombstones, engine: engine.state };
  };

  const writeCheckpoint = async (
    board: BoardRecord,
    room: RoomProjection,
  ): Promise<CheckpointRecord | undefined> => {
    const head = { ...board, head: room.head };
    const replay = await replayDurable(head, room);
    if (!replay) {
      process.stderr.write("Checkpoint verification failed\n");
      return undefined;
    }
    room.engineState = replay.engine;
    const document = buildCheckpoint(head, replay.scene, replay.tombstones, replay.engine);
    const stateUrl = statePath(board.id, board.epoch, room.head);
    const notify = room.needsReset;
    const stored = await deps.storage.putCheckpoint({
      id: randomUUID(),
      boardId: board.id,
      epoch: board.epoch,
      seq: room.head,
      digest: document.digest,
      document,
      ...(notify ? { resetStateUrl: stateUrl } : {}),
    });
    room.commitsSince = 0;
    room.bytesSince = 0;
    room.needsReset = false;
    if (notify)
      deps.resetBus.publish({ boardId: board.id, epoch: board.epoch, seq: stored.seq, stateUrl });
    return stored;
  };

  const maybeCheckpoint = async (board: BoardRecord, room: RoomProjection): Promise<void> => {
    if (
      !room.needsReset &&
      !shouldCheckpoint(room.commitsSince, room.bytesSince, deps.checkpointLimits)
    )
      return;
    try {
      await writeCheckpoint(board, room);
    } catch {
      // The commit is already durable. Future checkpoint requests retry.
      process.stderr.write("Checkpoint write failed\n");
    }
  };

  const ensureRoom = async (boardId: string): Promise<RoomProjection> => {
    const board = await deps.storage.getBoard(boardId);
    if (!board) throw new Error(`Unknown board ${boardId}`);
    const cached = rooms.get(boardId);
    if (cached?.epoch === board.epoch && cached.head === board.head) return cached;
    const checkpoint = await deps.storage.getLatestCheckpoint(boardId, board.epoch);
    const useCheckpoint = checkpoint && validCheckpoint(checkpoint, board) ? checkpoint : undefined;
    const commits = await deps.storage.loadCommits(boardId, board.epoch);
    let scene = emptyScene(board.id, board.title);
    const tombstones = new Set<Id>();
    const checkpointSeq = useCheckpoint?.seq ?? 0;
    let commitsSince = 0;
    let bytesSince = 0;
    let needsReset = false;
    const engine = new RoomTextEngine(
      engineStateFromCheckpoint(useCheckpoint?.document.engineState ?? []),
      board.engine,
    );
    if (useCheckpoint) {
      scene = useCheckpoint.document.scene;
      for (const id of useCheckpoint.document.tombstones) tombstones.add(id);
    }
    for (const commit of commits) {
      if (commit.seq <= checkpointSeq) continue;
      for (const id of commit.restored) tombstones.delete(id);
      const assets = await commitAssets(deps.storage, commit);
      needsReset ||=
        commit.restored.length > 0 || commitNeedsCheckpoint(replayCommitFrame(commit, assets));
      const attachments = new Map(assets.map((asset) => [asset.id, asset]));
      const applied = applyOps(scene, commit.ops, {
        requestId: commit.txnId,
        maxOps: commit.ops.length,
        isTombstoned: (id) => tombstones.has(id),
        textEngine: (current, op) => engine.apply(current, op),
        assetInfo: (assetId) => attachments.get(assetId),
      });
      if (!applied.ok)
        throw new Error(`Could not replay ${commit.txnId}: ${applied.problem.message}`);
      engine.reconcile(commit.ops, applied.value.scene);
      scene = applied.value.scene;
      for (const id of applied.value.removed) tombstones.add(id);
      commitsSince += 1;
      bytesSince += opsBytes(commit.ops);
    }
    const privateState = new Map(await deps.storage.loadPrivateState(boardId, board.epoch));
    const room: RoomProjection = {
      epoch: board.epoch,
      head: board.head,
      scene,
      tombstones,
      engineState: engine.state,
      privateState,
      commitsSince,
      bytesSince,
      needsReset,
    };
    rooms.set(boardId, room);
    return room;
  };

  const ensureCheckpoint = async (boardId: string): Promise<CheckpointRecord> => {
    const board = await deps.storage.getBoard(boardId);
    if (!board) throw new Error(`Unknown board ${boardId}`);
    const room = await ensureRoom(boardId);
    const existing = await deps.storage.getLatestCheckpoint(boardId, board.epoch);
    if (existing?.seq === board.head && validCheckpoint(existing, board)) return existing;
    const stored = await writeCheckpoint(board, room);
    if (!stored) throw new Error("The checkpoint could not be verified against the durable tail");
    return stored;
  };

  const checkpointForReset = async (boardId: string, minimumSeq = 0): Promise<CheckpointRecord> => {
    const board = await deps.storage.getBoard(boardId);
    if (!board) throw new Error(`Unknown board ${boardId}`);
    const existing = await deps.storage.getLatestCheckpoint(boardId, board.epoch);
    if (existing && existing.seq >= minimumSeq && validCheckpoint(existing, board)) return existing;
    const room = await ensureRoom(boardId);
    const stored = await writeCheckpoint(board, room);
    if (!stored) throw new Error("The checkpoint could not be verified against the durable tail");
    return stored;
  };

  const catchUp: SubmitService["catchUp"] = async (board, since) => {
    let checkpoint = since === undefined ? await checkpointForReset(board.id) : undefined;
    const cursor = checkpoint?.seq ?? since ?? 0;
    const tail: CommitFrame[] = [];
    let resetSeq: number | undefined;
    for (const commit of await deps.storage.loadCommits(board.id, board.epoch)) {
      if (commit.seq <= cursor) continue;
      const frame = replayCommitFrame(commit, await commitAssets(deps.storage, commit));
      // Both restored IDs and commits outside the replay budget need the full scene.
      if (commit.restored.length > 0 || commitNeedsCheckpoint(frame)) {
        resetSeq = commit.seq;
        tail.length = 0;
      } else tail.push(frame);
    }
    if (resetSeq !== undefined) checkpoint = await checkpointForReset(board.id, resetSeq);
    const checkpointSeq = checkpoint?.seq ?? cursor;
    return { checkpoint, tail: tail.filter(({ seq }) => seq > checkpointSeq) };
  };

  const matches = (input: SubmitInput, receipt: ReceiptRecord, digest: Uint8Array): boolean =>
    receipt.actorId === input.actor.id && sameBytes(receipt.payloadDigest, digest);

  const rejectedDuplicate = (input: SubmitInput): SubmitOutcome =>
    rejection(
      input.txn.id,
      problem("ID_REUSE", "The transaction id was used with another payload", input.requestId),
    );

  const reject = async (
    input: SubmitInput,
    liveEpoch: number,
    body: Problem,
  ): Promise<SubmitOutcome> => {
    if (body.retryable) return rejection(input.txn.id, body);
    try {
      const stored = await deps.storage.storeRejectedReceipt({
        boardId: input.boardId,
        txnId: input.txn.id,
        actorId: input.actor.id,
        payloadDigest: digestTxn(input.txn),
        epoch: liveEpoch,
        result: { t: "reject", txnId: input.txn.id, problem: body },
      });
      if (stored.kind === "replayed" && stored.receipt) {
        return matches(input, stored.receipt, digestTxn(input.txn))
          ? replay(stored.receipt)
          : rejectedDuplicate(input);
      }
      if (stored.kind === "conflict") {
        const prior = await deps.storage.getReceipt(input.boardId, input.txn.id);
        if (!prior) return rejection(input.txn.id, body);
        return matches(input, prior, digestTxn(input.txn))
          ? replay(prior)
          : rejectedDuplicate(input);
      }
    } catch {
      return retryable(input);
    }
    return rejection(input.txn.id, body);
  };

  return {
    withRoomLock: withLock,
    catchUp,
    ensureCheckpoint,
    async currentScene(boardId) {
      return (await ensureRoom(boardId)).scene;
    },
    async submit(input, publish) {
      const member = await deps.storage.getMember(input.boardId, input.actor.id);
      if (!member) {
        return rejection(
          input.txn.id,
          problem("PERMISSION_DENIED", "The actor is not a member", input.requestId),
        );
      }
      return await withLock(input.boardId, async () => {
        const digest = digestTxn(input.txn);
        const board = await deps.storage.getBoard(input.boardId);
        if (!board)
          return rejection(input.txn.id, problem("NOT_FOUND", "Board not found", input.requestId));
        const live = await deps.storage.getMember(input.boardId, input.actor.id);
        if (!live) {
          return rejection(
            input.txn.id,
            problem("PERMISSION_DENIED", "The actor is not a member", input.requestId),
          );
        }
        const prior = await deps.storage.getReceipt(input.boardId, input.txn.id);
        if (prior) {
          if (prior.actorId !== input.actor.id || !sameBytes(prior.payloadDigest, digest)) {
            return rejection(
              input.txn.id,
              problem(
                "ID_REUSE",
                "The transaction id was used with another payload",
                input.requestId,
              ),
            );
          }
          return replay(prior);
        }
        if (live.role !== "owner" && live.role !== "editor") {
          return rejection(
            input.txn.id,
            problem("PERMISSION_DENIED", "Role cannot change the document", input.requestId),
          );
        }
        if (input.txn.boardId !== input.boardId) {
          return rejection(input.txn.id, problem("NOT_FOUND", "Wrong board", input.requestId));
        }
        if (input.txn.epoch !== board.epoch) {
          return await reject(
            input,
            board.epoch,
            problem("STALE_EPOCH", "The board was restored", input.requestId),
          );
        }
        if (input.txn.baseSeq > board.head) {
          return await reject(
            input,
            board.epoch,
            problem("CONFLICT", "baseSeq is ahead of the board head", input.requestId),
          );
        }
        for (const dependency of input.txn.dependsOn ?? []) {
          const receipt = await deps.storage.getReceipt(input.boardId, dependency);
          if (!receipt?.accepted || receipt.epoch !== board.epoch) {
            return await reject(
              input,
              board.epoch,
              problem("RULE_VIOLATION", "A required transaction was rejected", input.requestId),
            );
          }
        }
        const room = await ensureRoom(input.boardId);
        const historyOp = input.txn.ops.find(
          (op) => op.op === "history.undo" || op.op === "history.redo",
        );
        if (historyOp && input.txn.ops.length !== 1)
          return await reject(
            input,
            board.epoch,
            problem("VALIDATION", "A history operation must be alone", input.requestId),
          );
        let ops: readonly Op[] = input.txn.ops;
        const loadHistory = async () =>
          (await deps.storage.loadActorHistory(input.boardId, board.epoch, input.actor.id)) ??
          emptyHistory();
        const currentHistory = historyOp ? await loadHistory() : undefined;
        const rulesVersion = workshopRulesVersion(deps.rules);
        let voteIntent: ReturnType<typeof workshopIntent>;
        let history:
          | {
              readonly outcome: "applied" | "partial" | "noop";
              readonly skipped: readonly {
                readonly id: Id;
                readonly field: string;
                readonly reason: string;
              }[];
              readonly restored: readonly Id[];
              readonly targetTxnId: Id;
              readonly kind: "undo" | "redo";
            }
          | undefined;
        if (historyOp && currentHistory) {
          const target = await deps.storage.findCommit(input.boardId, historyOp.txnId);
          const kind = historyOp.op === "history.undo" ? "undo" : "redo";
          if (target && target.epoch !== board.epoch)
            return await reject(
              input,
              board.epoch,
              problem("STALE_EPOCH", "The transaction belongs to another epoch", input.requestId),
            );
          if (target && target.actorId !== input.actor.id)
            return await reject(
              input,
              board.epoch,
              problem(
                "PERMISSION_DENIED",
                "Only the author can undo this transaction",
                input.requestId,
              ),
            );
          if (
            !target ||
            historyOp.expectedRevision !== currentHistory.revision ||
            currentHistory[kind].entries.at(-1) !== target.txnId
          ) {
            return await reject(
              input,
              board.epoch,
              problem("CONFLICT", "History changed. Refresh and try again.", input.requestId),
            );
          }
          voteIntent = workshopIntent(room.privateState, target.txnId);
          if (voteIntent) {
            const plan = planWorkshopHistory(
              voteIntent,
              target.txnId,
              room.privateState,
              room.scene,
              rulesVersion,
              input.actor.id,
            );
            ops = plan.ops;
            history = {
              outcome: plan.skipped.length ? "noop" : "applied",
              skipped: plan.skipped,
              restored: [],
              targetTxnId: target.txnId,
              kind,
            };
          } else {
            const later = (await deps.storage.loadCommits(input.boardId, board.epoch)).filter(
              (commit) => commit.seq > target.seq,
            );
            const plan = planInverse({
              target,
              later,
              scene: room.scene,
              tombstones: room.tombstones,
              rules: deps.rules,
              role: live.role,
              actorId: input.actor.id,
              now: deps.clock.now(),
              requestId: input.requestId,
            });
            if (!plan.ok) return await reject(input, board.epoch, plan.problem);
            ops = plan.value.ops;
            const { outcome, skipped, restored } = plan.value;
            history = { outcome, skipped, restored, targetTxnId: target.txnId, kind };
          }
        }
        const restored = new Set(history?.restored ?? []);
        const attachments = await readyAttachments(deps.storage, input.boardId, ops);
        let engine = new RoomTextEngine(room.engineState, board.engine);
        const voteEffects: WorkshopVoteEffect[] = [];
        const execute = (requested: readonly Op[]): Result<PipelineOutput> => {
          const rules = observeWorkshopVotes(deps.rules, voteEffects);
          const { staged, checks } = deferDomainValidation(rules);
          const env = {
            requestId: input.requestId,
            isTombstoned: (id: Id) => room.tombstones.has(id) && !restored.has(id),
            textEngine: (current: string, op: Extract<Op, { op: "text.edit" }>) =>
              engine.apply(current, op),
            assetInfo: (assetId: Id) => attachments.get(assetId),
            ...(historyOp ? { maxOps: Math.max(requested.length, LIMITS.opsPerTransaction) } : {}),
          };
          const result = runTransaction(historyOp ? rules : staged, {
            context: {
              scene: room.scene,
              actorId: input.actor.id,
              role: live.role,
              now: deps.clock.now(),
              readPrivate: (key) => room.privateState.get(key),
            },
            ops: requested,
            env,
            attributeCreations: !historyOp,
            restoredIds: restored,
          });
          if (!result.ok || historyOp) return result;
          const normalized = normalizeOrderKeys(room.scene, result.value.normalized);
          let { applied } = result.value;
          if (normalized !== result.value.normalized) {
            engine = new RoomTextEngine(room.engineState, board.engine);
            const projected = applyOps(room.scene, normalized, {
              ...env,
              maxOps: normalized.length,
            });
            if (!projected.ok) return projected;
            applied = projected.value;
          }
          const warnings = [...result.value.warnings];
          for (const check of checks) {
            const issues = check(applied.scene, applied.affected);
            const blocking = issues.filter(({ severity }) => severity !== "warning");
            if (blocking.length)
              return {
                ok: false,
                problem: problem(
                  "RULE_VIOLATION",
                  blocking.map(({ message }) => message).join("; "),
                  input.requestId,
                ),
              };
            warnings.push(...issues);
          }
          return { ok: true, value: { ...result.value, applied, normalized, warnings } };
        };
        let result = execute(ops);
        if (
          history &&
          voteIntent &&
          ops.length > 0 &&
          (!result.ok || !matchesWorkshopCompensation(voteIntent, voteEffects))
        ) {
          const message = result.ok ? "" : result.problem.message;
          history = {
            ...history,
            outcome: "noop",
            skipped: [workshopSkip(voteIntent, message, history.targetTxnId)],
          };
          voteEffects.length = 0;
          ops = [];
          engine = new RoomTextEngine(room.engineState, board.engine);
          result = execute(ops);
        }
        if (!result.ok) return await reject(input, board.epoch, result.problem);
        engine.reconcile(result.value.normalized, result.value.applied.scene);
        const normalized = engine.normalize(result.value.normalized);
        const seq = board.head + 1;
        const { description } = input.txn;
        const priorAssetIds = new Set(room.scene.assets.map(({ id }) => id));
        const assets = result.value.applied.scene.assets.filter(({ id }) => !priorAssetIds.has(id));
        const commit: CommitFrame = {
          t: "commit",
          epoch: board.epoch,
          seq,
          txnId: input.txn.id,
          actor: input.actor,
          at: deps.clock.now(),
          ops: normalized,
          ...(assets.length === 0 ? {} : { assets }),
          ...(description === undefined ? {} : { description }),
        };
        const ack: AckFrame = {
          t: "ack",
          txnId: input.txn.id,
          epoch: board.epoch,
          seq,
          outcome: history?.outcome ?? "applied",
          ...(history && history.skipped.length > 0 ? { skipped: history.skipped } : {}),
        };
        const postTombstones = new Set(room.tombstones);
        for (const id of result.value.applied.removed) postTombstones.add(id);
        for (const id of history?.restored ?? []) postTombstones.delete(id);
        const needsReset = room.needsReset || restored.size > 0 || commitNeedsCheckpoint(commit);
        const historyLink: HistoryLink | undefined = history
          ? {
              boardId: input.boardId,
              txnId: input.txn.id,
              targetTxnId: history.targetTxnId,
              kind: history.kind,
            }
          : undefined;
        const { privateWrites, applied } = result.value;
        const closesRound = closesWorkshopRound(room.scene, normalized);
        const containsVote = ops.some(
          (op) => op.op === "domain.run" && op.command === workshopVoteCommand,
        );
        const workshop = workshopHistoryWrites({
          before: room.scene,
          after: applied.scene,
          affected: applied.affected,
          state: room.privateState,
          effects: voteEffects,
          rulesVersion,
          txnId: input.txn.id,
          ops,
        });
        const changed =
          closesRound ||
          voteEffects.length > 0 ||
          privateWrites.length > 0 ||
          sceneChanged(room.scene, applied.scene, applied.affected);
        const priorHistory = currentHistory ?? (changed ? await loadHistory() : undefined);
        const historyUpdate =
          priorHistory &&
          (history
            ? recordHistoryAction(
                priorHistory,
                history.kind,
                input.txn.id,
                history.outcome !== "noop",
              )
            : recordHistoryEdit(
                priorHistory,
                input.txn.id,
                !closesRound &&
                  (workshop.undoable ||
                    (!containsVote &&
                      privateWrites.length === 0 &&
                      applied.inverse.length > 0 &&
                      !applied.inverse.some(
                        (op) => op.op === "text.edit" || op.op === "text.replaceIf",
                      ))),
              ));
        const restrictedWrites = [
          ...privateWrites,
          ...workshop.writes,
          ...(priorHistory && historyUpdate
            ? retireWorkshopIntents(room.privateState, priorHistory, historyUpdate)
            : []),
        ];
        const outbox = needsReset
          ? {
              kind: "checkpointRequired",
              payload: { boardId: input.boardId, epoch: board.epoch, seq },
            }
          : { kind: "commit", payload: commit };
        const threadPositions = projectThreadPositions(
          await deps.storage.listThreadPositions(input.boardId),
          result.value.applied.scene,
          deps.rules,
        );
        try {
          const committed = await deps.storage.commit({
            boardId: input.boardId,
            epoch: board.epoch,
            seq,
            txnId: input.txn.id,
            actorId: input.actor.id,
            ops: normalized,
            assets,
            ...(description === undefined ? {} : { description }),
            undo: closesRound || containsVote ? [] : applied.inverse,
            removed: result.value.applied.removed,
            restored: history?.restored ?? [],
            privateWrites: restrictedWrites,
            expectedHead: board.head,
            threadPositions,
            receipt: {
              actorId: input.actor.id,
              payloadDigest: digest,
              epoch: board.epoch,
              seq,
              result: ack,
            },
            outbox,
            audit: {
              kind: "commit",
              affected: result.value.applied.affected,
              outcome: ack.outcome,
              requestId: input.requestId,
              actorName: input.actor.name,
              at: commit.at,
            },
            ...(historyLink ? { historyLink } : {}),
            ...(historyUpdate ? { history: historyUpdate } : {}),
          });
          if (committed.kind === "conflict") return retryable(input);
          if (committed.kind === "replayed") {
            return matches(input, committed.receipt, digest)
              ? replay(committed.receipt)
              : rejectedDuplicate(input);
          }
        } catch {
          return retryable(input);
        }
        room.head = seq;
        room.scene = result.value.applied.scene;
        room.tombstones = postTombstones;
        room.engineState = engine.state;
        for (const write of restrictedWrites) {
          if (write.value === null) room.privateState.delete(write.key);
          else room.privateState.set(write.key, write.value);
        }
        room.commitsSince += 1;
        room.bytesSince += opsBytes(normalized);
        room.needsReset = needsReset;
        // A verified reset covers the withheld commit and any later commits made while
        // it was unavailable. A socket must never see a commit past a missing sequence.
        await maybeCheckpoint(board, room);
        if (!needsReset) publish(commit);
        deps.resourceBus.publish({ boardId: input.boardId, kind: "activity", id: input.requestId });
        for (const { id } of threadPositions)
          deps.resourceBus.publish({ boardId: input.boardId, kind: "thread", id });
        return { ack };
      });
    },
  };
}

export type { CommitRecord, Op };
