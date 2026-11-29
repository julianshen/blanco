import type { Cleanup, Id, Result, Scene } from "@blanco/model";
import type { RulePlan } from "@blanco/rules";
import type {
  BoardRecord,
  JournalRecord,
  LeaseRecord,
  PrivateStateRecord,
  AssetRecord,
} from "./store";

/** [draft] Confirmed local snapshot plus journal and room-private state, loaded atomically. */
export interface LoadedBoard {
  readonly board: BoardRecord;
  readonly scene: Scene;
  readonly journal: readonly JournalRecord[];
  readonly privateState: readonly PrivateStateRecord[];
  readonly assets?: readonly AssetRecord[];
}
/** [draft] One atomic WRITE_GROUPS.applyTransaction, including staged private state. */
export interface TransactionWrite {
  readonly board: BoardRecord;
  readonly scene: Scene;
  readonly affected: readonly Id[];
  readonly removed: readonly Id[];
  readonly journal: JournalRecord;
  readonly privateWrites: RulePlan["privateWrites"];
  readonly assets?: readonly AssetRecord[];
  readonly markUndone?: { readonly txnIds: readonly string[]; readonly undoneBy: string };
  readonly clearUndone?: readonly string[];
}
/** [draft] Writer identity checked inside the backend's atomic write. */
export type LeaseClaim = Pick<LeaseRecord, "boardId" | "tabId" | "token">;
/** [draft] An unexpired competing claim opens read-only; renew never takes over. */
export type LeaseOutcome =
  | { readonly kind: "acquired"; readonly claim: LeaseClaim }
  | { readonly kind: "held"; readonly lease: LeaseRecord };

export interface LocalBackend {
  /** Open the layout before acquiring tab ownership, which an old connection may still hold. */
  prepare?(boardId: Id): Promise<Result<void>>;
  load(boardId: Id): Promise<Result<LoadedBoard | null>>;
  applyTransaction(write: TransactionWrite, lease: LeaseClaim): Promise<Result<void>>;
  takeLease(
    boardId: Id,
    tabId: string,
    now: number,
    force?: boolean,
  ): Promise<Result<LeaseOutcome>>;
  renewLease(claim: LeaseClaim, now: number): Promise<Result<LeaseOutcome>>;
  releaseLease(claim: LeaseClaim): Promise<void>;
  onVersionChange?(listener: () => void): Cleanup;
}
export interface LocalClock {
  now(): number;
  every(ms: number, run: () => void): Cleanup;
}
