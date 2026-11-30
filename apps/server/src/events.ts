import type { Cleanup, ResourceKind, Role } from "@blanco/model";

export interface ResetNotice {
  readonly boardId: string;
  readonly epoch: number;
  readonly seq: number;
  readonly stateUrl: string;
}

/** Production reset fan-out to connected room sockets. */
export class ResetBus {
  readonly #listeners = new Set<(notice: ResetNotice) => void>();

  subscribe(listener: (notice: ResetNotice) => void): Cleanup {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  publish(notice: ResetNotice): void {
    for (const listener of [...this.#listeners]) listener(notice);
  }
}

export interface AclNotice {
  readonly boardId: string;
  readonly actorId: string;
  /** The new role, or null when the member was removed and must be disconnected. */
  readonly role: Role | null;
}

/** Production role-change fan-out to connected room sockets. */
export class AclBus {
  readonly #listeners = new Set<(notice: AclNotice) => void>();

  subscribe(listener: (notice: AclNotice) => void): Cleanup {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  publish(notice: AclNotice): void {
    for (const listener of [...this.#listeners]) listener(notice);
  }
}

export interface ResourceNotice {
  readonly boardId: string;
  readonly kind: ResourceKind;
  readonly id: string;
}

export class ResourceBus {
  readonly #listeners = new Set<(notice: ResourceNotice) => void>();

  subscribe(listener: (notice: ResourceNotice) => void): Cleanup {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  publish(notice: ResourceNotice): void {
    for (const listener of [...this.#listeners]) listener(notice);
  }
}
