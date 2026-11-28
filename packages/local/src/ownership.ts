import type { Id } from "@blanco/model";

const RELOAD_WAIT_MS = 2000;

/** [draft] Browser tab ownership lock, used to detect whether a previous writer tab is still live. */
export interface TabOwnership {
  /** Resolves once this tab holds the board's lock, or null if another live tab holds it. */
  claim(boardId: Id, options: { readonly wait: boolean }): Promise<{ release(): void } | null>;
}

/**
 * Web Locks API implementation of `TabOwnership`. [arch p12; draft]
 * Holds an exclusive lock per board until `release()` or page unload.
 */
export function webLocksOwnership(locks: LockManager): TabOwnership {
  return {
    claim(boardId, options) {
      const name = `blanco:board:${boardId}`;
      if (!options.wait) {
        return new Promise((resolve) => {
          void locks
            .request(name, { ifAvailable: true }, (lock) => {
              if (!lock) {
                resolve(null);
                return;
              }
              return new Promise<void>((release) => {
                resolve({ release });
              });
            })
            .catch(() => {
              resolve(null);
            });
        });
      }
      return new Promise((resolve) => {
        const controller = new AbortController();
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            controller.abort();
            resolve(null);
          }
        }, RELOAD_WAIT_MS);
        void locks
          .request(name, { signal: controller.signal }, (lock) => {
            clearTimeout(timer);
            if (!lock || settled) {
              if (!settled) {
                settled = true;
                resolve(null);
              }
              return;
            }
            settled = true;
            return new Promise<void>((release) => {
              resolve({ release });
            });
          })
          .catch(() => {
            clearTimeout(timer);
            if (!settled) {
              settled = true;
              resolve(null);
            }
          });
      });
    },
  };
}
