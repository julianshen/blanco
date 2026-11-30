import type { ExportPolicy, JsonValue, PresenceValue, Result } from "@blanco/model";
import type { Adapter, OpenRequest, PresencePort, ResourcePort, Session } from "@blanco/session";
import type { SharedAdapterOptions as ConnectionOptions } from "./contracts";
import type { PendingStore } from "./pending-store";

/** [draft] Phase 2 extends the existing connection options with host-supplied services. */
export interface SharedAdapterOptions extends ConnectionOptions {
  readonly http?: (operationId: string, input: JsonValue) => Promise<Result<JsonValue>>;
  readonly pendingStore?: PendingStore;
  readonly exportPolicy?: ExportPolicy;
}

interface ValidatingPresencePort extends PresencePort {
  set(value: PresenceValue | null): Result<void>;
}

/** [draft] Shared callers can observe local presence validation through the concrete adapter. */
export interface SharedClientSession extends Session {
  readonly presence: ValidatingPresencePort;
  readonly resources: ResourcePort;
}

export interface SharedClientAdapter extends Adapter {
  open(request: OpenRequest): Promise<Result<SharedClientSession>>;
}
