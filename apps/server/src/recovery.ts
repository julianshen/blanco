import { canonicalDigestSync, LIMITS } from "@blanco/model";
import type { Checkpoint, CommitFrame, Id, Op, Scene } from "@blanco/model";
import type { BoardRecord } from "./storage.ts";
import { engineStateToCheckpoint, type EngineState } from "./text-engine.ts";

export interface CheckpointLimits {
  readonly commits: number;
  readonly bytes: number;
}

/** [arch p19] Snapshot every 500 commits or 5 MiB of submitted operations. */
export const DEFAULT_CHECKPOINT_LIMITS: CheckpointLimits = Object.freeze({
  commits: 500,
  bytes: 5 * 1024 * 1024,
});

export function shouldCheckpoint(
  commitsSince: number,
  bytesSince: number,
  limits: CheckpointLimits = DEFAULT_CHECKPOINT_LIMITS,
): boolean {
  return commitsSince >= limits.commits || bytesSince >= limits.bytes;
}

export function opsBytes(ops: readonly Op[]): number {
  return Buffer.byteLength(JSON.stringify(ops), "utf8");
}

/** The committed client also caps the number of operations it can replay from one frame. */
export function commitNeedsCheckpoint(commit: CommitFrame): boolean {
  return commit.ops.length > LIMITS.opsPerTransaction || commitExceedsFrameLimit(commit);
}

export function commitExceedsFrameLimit(commit: CommitFrame): boolean {
  return Buffer.byteLength(JSON.stringify(commit), "utf8") > LIMITS.frameBytes;
}

export function buildCheckpoint(
  board: BoardRecord,
  scene: Scene,
  tombstones: ReadonlySet<Id>,
  engine: EngineState = new Map(),
): Checkpoint {
  return {
    format: "blanco-checkpoint",
    version: 1,
    boardId: board.id,
    epoch: board.epoch,
    seq: board.head,
    engine: board.engine,
    rulesVersion: board.rulesVersion,
    digest: canonicalDigestSync(scene),
    scene,
    tombstones: [...tombstones].sort(),
    engineState: engineStateToCheckpoint(engine),
  };
}

/** [draft] Origin-relative state URL. The OpenAPI route has no declared query parameters. */
export function statePath(boardId: string, epoch: number, seq: number): string {
  return `/api/v1/boards/${encodeURIComponent(boardId)}/state?epoch=${String(epoch)}&seq=${String(seq)}`;
}
