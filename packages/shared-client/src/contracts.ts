import type {
  Actor,
  Checkpoint,
  Cleanup,
  ClientFrame,
  Id,
  Result,
  ServerFrame,
} from "@blanco/model";
import type { RuleSet } from "@blanco/rules";

export interface ConnectionClose {
  readonly code: number;
  readonly reason: string;
}

export interface Connection {
  send(frame: ClientFrame): void;
  close(): void;
  onMessage(listener: (frame: ServerFrame) => void): Cleanup;
  onClose(listener: (close: ConnectionClose) => void): Cleanup;
}

export interface Transport {
  connect(url: string): Connection;
}

export interface SharedAdapterOptions {
  readonly transport: Transport;
  readonly issueTicket: (boardId: Id) => Promise<Result<{ url: string; ticket: string }>>;
  /** The port must enforce the supplied URL's origin on every redirect. */
  readonly fetchState: (url: string, signal: AbortSignal) => Promise<Result<Checkpoint>>;
  readonly rules: RuleSet;
  readonly actor: Actor;
  readonly newId: () => string;
  readonly clock: {
    now(): number;
    schedule(delayMs: number, task: () => void): Cleanup;
  };
  readonly random: () => number;
}
