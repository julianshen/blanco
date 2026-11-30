import type { Cleanup } from "@blanco/model";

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
