import { canonicalDigestSync, sha256Hex } from "@blanco/model";
import type {
  AckFrame,
  Actor,
  Checkpoint,
  ClientFrame,
  CommitFrame,
  HelloFrame,
  HttpBodies,
  JsonValue,
  Op,
  PresenceValue,
  Result,
  Role,
  Scene,
  SceneAsset,
  ServerFrame,
  Txn,
} from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import type { RuleSet } from "@blanco/rules";
import type { ConnectionClose } from "../contracts";
import type { AssetTransport, SharedAdapterOptions } from "../phase2-contracts";
import { err, failure, fingerprint, Listeners, ok } from "../values";
import { TextFields } from "../text-engine";

interface Peer {
  readonly actor: Actor;
  readonly messages: Listeners<ServerFrame>;
  readonly closes: Listeners<ConnectionClose>;
  open: boolean;
  sessionId?: string;
  presence?: PresenceValue;
}

interface Delivery {
  readonly frame: ServerFrame;
  deliver(): void;
}

export interface Authority {
  options(actorId: string): SharedAdapterOptions;
  readonly hellos: readonly HelloFrame[];
  readonly sent: readonly { actor: string; txn: Txn }[];
  readonly accepted: readonly CommitFrame[];
  readonly scheduled: readonly number[];
  readonly resentDrafts: readonly string[];
  scene(): Scene;
  epoch(): number;
  readonly queued: number;
  flush(deliver?: (frame: ServerFrame) => boolean): Promise<void>;
  advance(ms: number, deliver?: (frame: ServerFrame) => boolean): Promise<void>;
  reconnect(deliver?: (frame: ServerFrame) => boolean): Promise<void>;
  take(predicate: (frame: ServerFrame) => boolean): Delivery;
  deliverAt(index: number, count: number): void;
  deny(id: string): void;
  delayAcceptance(id: string, attempts: number): void;
  disconnect(actor: string, close?: ConnectionClose): void;
  forceReset(): void;
  holdCheckpoints(): void;
  releaseCheckpoint(epoch: number): void;
  restore(next: Scene): void;
  remote(ops: readonly Op[]): void;
  recordDraft(actor: string, id: string): void;
  quiesce(): Promise<void>;
}

interface AssetFixture {
  readonly put?: (file: Blob, signal: AbortSignal) => Promise<Result<void>>;
}

interface AuthorityOptions {
  readonly assets?: AssetFixture;
  readonly roles?: Readonly<Record<string, Role>>;
}

export function createAuthority(
  initial: Scene,
  rules: RuleSet,
  options: AuthorityOptions = {},
): Authority {
  let scene = initial,
    epoch = 1,
    seq = 0,
    now = 0,
    nextId = 0,
    ticketId = 0,
    resetId = 0;
  let hold = false,
    requireReset = false;
  const peers = new Set<Peer>();
  const queue: Delivery[] = [];
  const hellos: HelloFrame[] = [];
  const sent: { actor: string; txn: Txn }[] = [];
  const accepted: CommitFrame[] = [];
  let history: CommitFrame[] = [];
  const receipts = new Map<string, { actor: string; digest: string; frame: AckFrame }>();
  const tombstones = new Set<string>();
  const privateValues = new Map<string, JsonValue>();
  const denied = new Set<string>();
  const delayed = new Map<string, number>();
  const scheduled: number[] = [];
  const recordedDrafts = new Map<string, Set<string>>();
  const resentDrafts: string[] = [];
  const checkpoints = new Map<string, Checkpoint>();
  let text = new TextFields();
  text.seedScene(initial);
  const waiters: { epoch: number; release: () => void }[] = [];
  const tickets = new Map<string, string>();
  const timers = new Map<number, { at: number; task: () => void }>();
  const assets = new Map<
    string,
    { input: HttpBodies["reserveAssetRequest"]; file?: Blob; preview?: Blob }
  >();
  const reservations = new Map<
    string,
    { input: string; response: HttpBodies["assetReservation"] }
  >();
  let timerId = 0;

  const roleFor = (id: string): Role => options.roles?.[id] ?? "editor";

  function assetTransport(actor: Actor): AssetTransport {
    function writeProblem(boardId: string) {
      if (boardId !== initial.id) return failure("NOT_FOUND", boardId, "Unknown board");
      const role = roleFor(actor.id);
      if (role !== "owner" && role !== "editor")
        return failure("PERMISSION_DENIED", boardId, "Role cannot upload assets");
      return undefined;
    }

    return {
      reserve(boardId, input, key) {
        const problem = writeProblem(boardId);
        if (problem) return Promise.resolve(err(problem));
        const scope = JSON.stringify([actor.id, key]);
        const previous = reservations.get(scope);
        const digest = fingerprint(input);
        if (previous)
          return Promise.resolve(
            previous.input === digest
              ? ok(previous.response)
              : err(failure("ID_REUSE", key, "Reservation key was reused")),
          );
        const existing = assets.get(input.assetId);
        if (existing && fingerprint(existing.input) !== digest)
          return Promise.resolve(err(failure("CONFLICT", input.assetId, "Asset already exists")));
        if (!existing) assets.set(input.assetId, { input });
        const preview = input.preview;
        const response = {
          assetId: input.assetId,
          status:
            existing?.file && (!preview || existing.preview)
              ? ("ready" as const)
              : ("pending" as const),
          contentPath: `/api/v1/boards/${encodeURIComponent(boardId)}/assets/${encodeURIComponent(input.assetId)}/content`,
          ...(preview && !existing?.preview
            ? {
                previewContentPath: `/api/v1/boards/${encodeURIComponent(boardId)}/assets/${encodeURIComponent(input.assetId)}/content?variant=preview`,
              }
            : {}),
        };
        reservations.set(scope, { input: digest, response });
        return Promise.resolve(ok(response));
      },
      async put(boardId, assetId, file, signal, variant = "original") {
        const problem = writeProblem(boardId);
        if (problem) return err(problem);
        const asset = assets.get(assetId);
        if (!asset) return err(failure("NOT_FOUND", assetId, "No asset reservation"));
        const expected = variant === "preview" ? asset.input.preview : asset.input;
        if (!expected) return err(failure("NOT_FOUND", assetId, "No preview reservation"));
        const digest = sha256Hex(new Uint8Array(await file.arrayBuffer()));
        if (file.size !== expected.bytes || digest !== expected.sha256)
          return err(failure("VALIDATION", assetId, "The bytes do not match the reservation"));
        if (variant === "preview" ? asset.preview : asset.file) return ok(undefined);
        const result = await options.assets?.put?.(file, signal);
        if (result && !result.ok) return result;
        if (variant === "preview") asset.preview = new Blob([file], { type: expected.mediaType });
        else asset.file = new Blob([file], { type: expected.mediaType });
        return ok(undefined);
      },
      read(boardId, assetId, variant) {
        const asset = boardId === initial.id ? assets.get(assetId) : undefined;
        const file = variant === "preview" ? (asset?.preview ?? asset?.file) : asset?.file;
        return Promise.resolve(
          file
            ? ok(file)
            : err(failure(asset ? "CONFLICT" : "NOT_FOUND", assetId, "The asset is not ready")),
        );
      },
    };
  }

  function emit(peer: Peer, frame: ServerFrame): void {
    queue.push({
      frame,
      deliver: () => {
        if (peer.open) peer.messages.emit(frame);
      },
    });
  }

  function reset(peer: Peer): void {
    const path = `/frozen/${String(++resetId)}`;
    checkpoints.set(path, {
      format: "blanco-checkpoint",
      version: 1,
      boardId: initial.id,
      epoch,
      seq,
      engine: "yjs-v1",
      rulesVersion: "test-1",
      scene,
      digest: canonicalDigestSync(scene),
      tombstones: [...tombstones],
      engineState: text.exportState(),
    });
    emit(peer, { t: "reset", epoch, seq, stateUrl: path });
  }

  function commit(actor: Actor, txn: Txn): ReturnType<typeof runTransaction> {
    function assetInfo(id: string): SceneAsset | undefined {
      const asset = assets.get(id);
      const type = asset?.input.mediaType;
      if (!asset?.file || (type !== "image/png" && type !== "image/jpeg" && type !== "image/webp"))
        return undefined;
      return {
        id,
        sha256: asset.input.sha256,
        name: asset.input.name ?? id,
        mediaType: type,
        size: asset.file.size,
        width: 1,
        height: 1,
      };
    }
    const result = runTransaction(rules, {
      context: {
        scene,
        actorId: actor.id,
        role: roleFor(actor.id),
        now,
        readPrivate: (key) => privateValues.get(key),
      },
      ops: txn.ops,
      env: {
        requestId: txn.id,
        isTombstoned: (id) => tombstones.has(id),
        textEngine: (current, op) => text.apply(current, op),
        assetInfo,
      },
    });
    if (!result.ok) return result;
    text.reconcile(result.value.normalized, result.value.applied.scene);
    const normalized = text.normalize(result.value.normalized);
    const previousAssetIds = new Set(scene.assets.map(({ id }) => id));
    scene = result.value.applied.scene;
    const addedAssets = scene.assets.filter(({ id }) => !previousAssetIds.has(id));
    for (const id of result.value.applied.removed) tombstones.add(id);
    for (const { key, value } of result.value.privateWrites) {
      if (value === null) privateValues.delete(key);
      else privateValues.set(key, value);
    }
    const frame: CommitFrame = {
      t: "commit",
      epoch,
      seq: ++seq,
      txnId: txn.id,
      actor,
      at: now,
      ops: normalized,
      ...(addedAssets.length === 0 ? {} : { assets: addedAssets }),
      ...(txn.description === undefined ? {} : { description: txn.description }),
    };
    history.push(frame);
    accepted.push(frame);
    for (const peer of peers) if (peer.sessionId) emit(peer, frame);
    return result;
  }

  function reject(
    peer: Peer,
    txn: Txn,
    code: Parameters<typeof failure>[0],
    message: string,
  ): void {
    emit(peer, { t: "reject", txnId: txn.id, problem: failure(code, txn.id, message) });
  }

  function receive(peer: Peer, frame: ClientFrame): void {
    if (!peer.open) throw new Error("Send on closed connection");
    if (frame.t === "hello") {
      if (peer.sessionId || tickets.get(frame.ticket) !== peer.actor.id) {
        emit(peer, { t: "error", problem: failure("UNAUTHENTICATED", "hello", "Invalid ticket") });
        return;
      }
      tickets.delete(frame.ticket);
      peer.sessionId = frame.ticket;
      hellos.push(frame);
      emit(peer, {
        t: "welcome",
        epoch,
        head: seq,
        actor: peer.actor,
        role: roleFor(peer.actor.id),
        engine: "yjs-v1",
        rulesVersion: "test-1",
        capabilities: [
          "offlineQueue",
          "presence",
          "richTextMerge",
          ...(options.assets ? (["assets"] as const) : []),
        ],
        sessionId: frame.ticket,
      });
      if (requireReset || frame.epoch !== epoch || frame.since > seq) reset(peer);
      else for (const item of history) if (item.seq > frame.since) emit(peer, item);
      emit(peer, { t: "ready", epoch, seq });
      for (const other of peers) {
        if (other !== peer && other.sessionId && other.presence)
          emit(peer, {
            t: "presence.set",
            actor: other.actor,
            sessionId: other.sessionId,
            value: other.presence,
          });
      }
      return;
    }
    if (!peer.sessionId) throw new Error("Expected hello as the first frame");
    if (frame.t === "ping") emit(peer, { t: "pong", nonce: frame.nonce });
    if (frame.t === "presence.set") {
      if (frame.value === null) delete peer.presence;
      else peer.presence = frame.value;
      publishPresence(peer, frame.value);
    }
    if (frame.t !== "submit") return;
    const { txn } = frame;
    sent.push({ actor: peer.actor.id, txn });
    if (recordedDrafts.get(peer.actor.id)?.has(txn.id)) resentDrafts.push(txn.id);
    if (txn.boardId !== initial.id) {
      reject(peer, txn, "NOT_FOUND", "Wrong board");
      return;
    }
    const digest = fingerprint(txn);
    const previous = receipts.get(txn.id);
    if (previous) {
      if (previous.actor !== peer.actor.id || previous.digest !== digest)
        reject(peer, txn, "ID_REUSE", "Id already used");
      else emit(peer, previous.frame);
      return;
    }
    if (txn.epoch !== epoch) {
      reject(peer, txn, "STALE_EPOCH", "Board was restored");
      return;
    }
    const delay = delayed.get(txn.id) ?? 0;
    if (delay > 0) {
      delayed.set(txn.id, delay - 1);
      reject(peer, txn, "RATE_LIMITED", "Try again later");
      return;
    }
    if (
      denied.has(txn.id) ||
      txn.dependsOn?.some((id) => receipts.get(id)?.frame.epoch !== epoch)
    ) {
      reject(peer, txn, "RULE_VIOLATION", "Denied by authority");
      return;
    }
    const result = commit(peer.actor, txn);
    if (!result.ok) {
      emit(peer, { t: "reject", txnId: txn.id, problem: result.problem });
      return;
    }
    const ack: AckFrame = { t: "ack", txnId: txn.id, epoch, seq, outcome: "applied" };
    receipts.set(txn.id, { actor: peer.actor.id, digest, frame: ack });
    emit(peer, ack);
  }

  function publishPresence(peer: Peer, value: PresenceValue | null): void {
    if (!peer.sessionId) return;
    for (const other of peers) {
      if (other !== peer && other.sessionId)
        emit(other, { t: "presence.set", actor: peer.actor, sessionId: peer.sessionId, value });
    }
  }

  function close(peer: Peer, info: ConnectionClose = { code: 1006, reason: "" }): void {
    if (!peer.open) return;
    peer.open = false;
    peers.delete(peer);
    if (peer.presence) publishPresence(peer, null);
    peer.closes.emit(info);
  }

  async function flush(deliver: (frame: ServerFrame) => boolean = () => true): Promise<void> {
    // Let promise-based checkpoints and ticket issuance advance even when the wire is empty.
    let quiet = 0;
    for (let budget = 0; budget < 20_000; budget++) {
      await Promise.resolve();
      const index = queue.findIndex(({ frame }) => deliver(frame));
      const item = index < 0 ? undefined : queue.splice(index, 1)[0];
      if (item) {
        item.deliver();
        quiet = 0;
      } else if (++quiet === 12) return;
    }
    throw new Error("Fake authority failed to drain");
  }

  async function advance(ms: number, deliver?: (frame: ServerFrame) => boolean): Promise<void> {
    now += ms;
    for (const [id, timer] of timers) {
      if (timer.at > now) continue;
      timers.delete(id);
      timer.task();
    }
    await flush(deliver);
  }

  return {
    options(actorId: string): SharedAdapterOptions {
      const actor = { id: actorId, name: actorId };
      return {
        actor,
        rules,
        ...(options.assets ? { assetTransport: assetTransport(actor) } : {}),
        newId: () => `${actorId}-${String(++nextId)}`,
        issueTicket: (boardId) => {
          if (boardId !== initial.id)
            return Promise.resolve(err(failure("NOT_FOUND", boardId, "Unknown board")));
          const ticket = String(++ticketId);
          tickets.set(ticket, actorId);
          return Promise.resolve(ok({ ticket, url: "wss://example.test/sync" }));
        },
        transport: {
          connect() {
            const peer: Peer = {
              actor,
              open: true,
              messages: new Listeners(),
              closes: new Listeners(),
            };
            peers.add(peer);
            return {
              send: (frame) => {
                receive(peer, frame);
              },
              close: () => {
                close(peer);
              },
              onMessage: (listener) => peer.messages.add(listener),
              onClose: (listener) => peer.closes.add(listener),
            };
          },
        },
        fetchState: async (url) => {
          const checkpoint = checkpoints.get(new URL(url).pathname);
          if (!checkpoint) return err(failure("NOT_FOUND", url, "Unknown checkpoint"));
          // Deliberately ignore abort so tests can deliver a stale fetch result.
          if (hold)
            await new Promise<void>((release) => {
              waiters.push({ epoch: checkpoint.epoch, release });
            });
          return ok(checkpoint);
        },
        clock: {
          schedule(delay, task) {
            scheduled.push(delay);
            const id = ++timerId;
            timers.set(id, { at: now + delay, task });
            return () => {
              timers.delete(id);
            };
          },
          now: () => now,
        },
        random: () => 0.5,
      };
    },
    hellos,
    sent,
    accepted,
    resentDrafts,
    scheduled,
    flush,
    advance,
    reconnect: (deliver) => advance(30_000, deliver),
    scene: () => scene,
    epoch: () => epoch,
    get queued(): number {
      return queue.length;
    },
    take(predicate: (frame: ServerFrame) => boolean): Delivery {
      const index = queue.findIndex(({ frame }) => predicate(frame));
      if (index === -1) throw new Error("No such queued frame");
      const [item] = queue.splice(index, 1);
      if (!item) throw new Error("Missing selected frame");
      return item;
    },
    deliverAt(index: number, count: number): void {
      const [item] = queue.splice(index, 1);
      if (item) for (let i = 0; i < count; i++) item.deliver();
    },
    deny(id: string): void {
      denied.add(id);
    },
    delayAcceptance(id: string, attempts: number): void {
      delayed.set(id, attempts);
    },
    disconnect(actor: string, closeInfo?: ConnectionClose): void {
      for (const peer of peers) if (peer.actor.id === actor) close(peer, closeInfo);
    },
    forceReset(): void {
      requireReset = true;
    },
    holdCheckpoints(): void {
      hold = true;
    },
    releaseCheckpoint(target: number): void {
      for (const waiter of waiters) if (waiter.epoch === target) waiter.release();
    },
    restore(next: Scene): void {
      epoch++;
      seq = 0;
      scene = next;
      text = new TextFields();
      text.seedScene(next);
      history = [];
      tombstones.clear();
      privateValues.clear();
      for (const peer of peers)
        if (peer.sessionId) {
          reset(peer);
          emit(peer, { t: "ready", epoch, seq });
        }
    },
    remote(ops: readonly Op[]): void {
      const result = commit(
        { id: "remote", name: "Remote" },
        { id: `remote-${String(++nextId)}`, boardId: initial.id, epoch, baseSeq: seq, ops },
      );
      if (!result.ok) throw new Error(result.problem.message);
    },
    recordDraft(actor: string, id: string): void {
      const set = recordedDrafts.get(actor) ?? new Set();
      set.add(id);
      recordedDrafts.set(actor, set);
    },
    async quiesce(): Promise<void> {
      await flush();
      for (const peer of peers) close(peer);
      for (let i = 0; i < 4; i++) await advance(30_000);
    },
  };
}
