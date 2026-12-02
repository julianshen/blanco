import type {
  ExportPolicy,
  HttpBodies,
  HistoryHead,
  Id,
  JsonValue,
  PresenceValue,
  Problem,
  Result,
} from "@blanco/model";
import type {
  Adapter,
  AssetPort,
  HistoryPort,
  OpenRequest,
  PresencePort,
  ResourcePort,
  Session,
} from "@blanco/session";
import type { SharedAdapterOptions as ConnectionOptions } from "./contracts";
import type { PendingStore } from "./pending-store";

/** [draft] Phase 2 extends the existing connection options with host-supplied services. */
export interface SharedAdapterOptions extends ConnectionOptions {
  readonly memberName?: (memberId: Id) => string | undefined;
  readonly http?: (operationId: string, input: JsonValue) => Promise<Result<JsonValue>>;
  readonly getMyHistory?: (
    boardId: Id,
    signal: AbortSignal,
  ) => Promise<Result<HttpBodies["myHistoryResponse"]>>;
  readonly assetTransport?: AssetTransport;
  /** [draft] Host-side preview maker. Shared-client stays DOM-free. */
  readonly makePreview?: (file: Blob) => Promise<Blob>;
  readonly pendingStore?: PendingStore;
  /** Hosts may choose a lower cap for their transaction outbox. */
  readonly pendingTransactionLimit?: number;
  readonly exportPolicy?: ExportPolicy;
}

/** Authenticated board-scoped HTTP requests, supplied by the host. */
export interface AssetTransport {
  reserve(
    boardId: Id,
    input: HttpBodies["reserveAssetRequest"],
    key: string,
    signal: AbortSignal,
  ): Promise<Result<HttpBodies["assetReservation"]>>;
  put(
    boardId: Id,
    assetId: Id,
    file: Blob,
    signal: AbortSignal,
    variant?: "preview" | "original",
  ): Promise<Result<void>>;
  read(
    boardId: Id,
    assetId: Id,
    variant: Parameters<AssetPort["read"]>[1],
    signal: AbortSignal,
  ): Promise<Result<Blob>>;
}

export interface SharedAssetPort extends AssetPort {
  problem(assetId: Id): Problem | undefined;
  readProblem(assetId: Id, variant: Parameters<AssetPort["read"]>[1]): Problem | undefined;
}

interface ValidatingPresencePort extends PresencePort {
  set(value: PresenceValue | null): Result<void>;
}

/** An authoritative unavailable reason is present only while its heads are usable. */
export interface SharedHistoryPort extends HistoryPort {
  unavailableReason(
    action: "undo" | "redo",
  ): Extract<HistoryHead, { kind: "unavailable" }>["reason"] | undefined;
}

export interface SharedOutboxStatus {
  readonly pending: number;
  readonly full: boolean;
}

/** [draft] Shared callers can observe local presence validation through the concrete adapter. */
export interface SharedClientSession extends Session {
  /** Transaction count and admission state. Observable through subscribeStatus. */
  outboxStatus(): SharedOutboxStatus;
  readonly history?: SharedHistoryPort;
  readonly assets: SharedAssetPort;
  readonly presence: ValidatingPresencePort;
  readonly resources: ResourcePort;
}

export interface SharedClientAdapter extends Adapter {
  open(request: OpenRequest): Promise<Result<SharedClientSession>>;
}
