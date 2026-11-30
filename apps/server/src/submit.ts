import { createHash } from "node:crypto";
import { applyOps } from "@blanco/model";
import type {
  AckFrame,
  Actor,
  CommitFrame,
  Id,
  JsonValue,
  Op,
  Problem,
  RejectFrame,
  Scene,
  Txn,
} from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import type { RuleSet } from "@blanco/rules";
import type { Clock } from "./http.ts";
import { problem } from "./problems.ts";
import type { CommitRecord, ReceiptRecord, StoragePort } from "./storage.ts";

export interface SubmitInput {
  readonly boardId: string;
  readonly actor: Actor;
  readonly txn: Txn;
  readonly requestId: string;
}

export type SubmitOutcome = { readonly ack: AckFrame } | { readonly reject: RejectFrame };

export interface SubmitService {
  withRoomLock<T>(boardId: string, body: () => Promise<T>): Promise<T>;
  submit(input: SubmitInput, publish: (commit: CommitFrame) => void): Promise<SubmitOutcome>;
}

export interface SubmitDeps {
  readonly storage: StoragePort;
  readonly rules: RuleSet;
  readonly clock: Clock;
}

interface RoomProjection {
  epoch: number;
  head: number;
  scene: Scene;
  readonly tombstones: Set<Id>;
  readonly privateState: Map<string, JsonValue>;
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

function digestTxn(txn: Txn): Uint8Array {
  return createHash("sha256").update(stableJson(txn)).digest();
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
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

  const ensureRoom = async (boardId: string): Promise<RoomProjection> => {
    const board = await deps.storage.getBoard(boardId);
    if (!board) throw new Error(`Unknown board ${boardId}`);
    const cached = rooms.get(boardId);
    if (cached?.epoch === board.epoch && cached.head === board.head) return cached;
    const commits = await deps.storage.loadCommits(boardId, board.epoch);
    let scene = emptyScene(board.id, board.title);
    const tombstones = new Set<Id>();
    for (const commit of commits) {
      const applied = applyOps(scene, commit.ops, {
        requestId: commit.txnId,
        isTombstoned: (id) => tombstones.has(id),
      });
      if (!applied.ok)
        throw new Error(`Could not replay ${commit.txnId}: ${applied.problem.message}`);
      scene = applied.value.scene;
      for (const id of applied.value.removed) tombstones.add(id);
    }
    const privateState = new Map(await deps.storage.loadPrivateState(boardId, board.epoch));
    const room: RoomProjection = {
      epoch: board.epoch,
      head: board.head,
      scene,
      tombstones,
      privateState,
    };
    rooms.set(boardId, room);
    return room;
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
    async submit(input, publish) {
      const member = await deps.storage.getMember(input.boardId, input.actor.id);
      if (!member) {
        return rejection(
          input.txn.id,
          problem("PERMISSION_DENIED", "The actor is not a member", input.requestId),
        );
      }
      if (member.role !== "owner" && member.role !== "editor") {
        return rejection(
          input.txn.id,
          problem("PERMISSION_DENIED", "Role cannot change the document", input.requestId),
        );
      }
      return await withLock(input.boardId, async () => {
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
        if (live.role !== "owner" && live.role !== "editor") {
          return rejection(
            input.txn.id,
            problem("PERMISSION_DENIED", "Role cannot change the document", input.requestId),
          );
        }
        const digest = digestTxn(input.txn);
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
        const result = runTransaction(deps.rules, {
          context: {
            scene: room.scene,
            actorId: input.actor.id,
            role: live.role,
            now: deps.clock.now(),
            readPrivate: (key) => room.privateState.get(key),
          },
          ops: input.txn.ops,
          env: {
            requestId: input.requestId,
            isTombstoned: (id) => room.tombstones.has(id),
          },
        });
        if (!result.ok) return await reject(input, board.epoch, result.problem);
        const seq = board.head + 1;
        const commit: CommitFrame = {
          t: "commit",
          epoch: board.epoch,
          seq,
          txnId: input.txn.id,
          actor: input.actor,
          at: deps.clock.now(),
          ops: result.value.normalized,
        };
        const ack: AckFrame = {
          t: "ack",
          txnId: input.txn.id,
          epoch: board.epoch,
          seq,
          outcome: "applied",
        };
        try {
          const committed = await deps.storage.commit({
            boardId: input.boardId,
            epoch: board.epoch,
            seq,
            txnId: input.txn.id,
            actorId: input.actor.id,
            ops: result.value.normalized,
            undo: result.value.applied.inverse,
            removed: result.value.applied.removed,
            privateWrites: result.value.privateWrites,
            expectedHead: board.head,
            receipt: {
              actorId: input.actor.id,
              payloadDigest: digest,
              epoch: board.epoch,
              seq,
              result: ack,
            },
            outbox: { kind: "commit", payload: commit },
            audit: {
              kind: "commit",
              affected: result.value.applied.affected,
              outcome: "applied",
              requestId: input.requestId,
            },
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
        for (const id of result.value.applied.removed) room.tombstones.add(id);
        for (const write of result.value.privateWrites) {
          if (write.value === null) room.privateState.delete(write.key);
          else room.privateState.set(write.key, write.value);
        }
        publish(commit);
        return { ack };
      });
    },
  };
}

export type { CommitRecord, Op };
