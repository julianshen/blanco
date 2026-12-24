export type OfflineStatusText =
  "Preparing offline use…" | "Ready offline" | "Update available" | "Updated in another tab";

export interface ReloadState {
  status: OfflineStatusText | null;
  busy: boolean;
  message: string | null;
}

const saveError =
  "Could not confirm your changes were saved. Keep this tab open and check available browser storage.";
const timeoutError = "Still waiting to reload. Keep this tab open and try again.";

/** One coordinator per mounted page. Aborting an attempt releases its submission fence. */
export function offlineReload(
  initial: ServiceWorker | null,
  publish: (state: ReloadState) => void,
  save: (signal: AbortSignal) => Promise<void>,
  editing: () => boolean,
  reload: () => void,
): {
  sync(registration: ServiceWorkerRegistration): void;
  changed(worker: ServiceWorker | null): void;
  apply(): Promise<void>;
  dispose(): void;
} {
  let controller = initial;
  let replaced = false;
  let registration: ServiceWorkerRegistration | undefined;
  let requested: ServiceWorker | null = null;
  let attempt: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let message: string | null = null;
  function status(): OfflineStatusText | null {
    if (replaced) return "Updated in another tab";
    if (registration?.waiting && registration.active) return "Update available";
    if (registration?.active?.state === "activated") return "Ready offline";
    return registration
      ? registration.installing || registration.active
        ? "Preparing offline use…"
        : null
      : "Preparing offline use…";
  }
  function update(): void {
    publish({ status: status(), busy: !!attempt, message });
  }
  function release(): void {
    clearTimeout(timer);
    attempt?.abort();
    attempt = undefined;
    requested = null;
  }
  function fail(reason: string): void {
    release();
    message = reason;
    update();
  }
  function finish(): void {
    clearTimeout(timer);
    reload();
  }
  return {
    sync(next: ServiceWorkerRegistration) {
      registration = next;
      if (requested?.state === "redundant") release();
      update();
    },
    changed(next: ServiceWorker | null) {
      if (!next || next === controller) return;
      if (controller) replaced = true;
      controller = next;
      if (requested === next && attempt) finish();
      else update();
    },
    async apply() {
      if (attempt || (!registration?.waiting && !replaced)) return;
      if (editing()) {
        message = "Finish editing your text, then try again.";
        update();
        return;
      }
      const current = new AbortController();
      attempt = current;
      message = null;
      timer = setTimeout(() => {
        fail(timeoutError);
      }, 15000);
      update();
      try {
        await save(current.signal);
        if (current.signal.aborted) return;
        const waiting = registration?.waiting;
        if (waiting && waiting !== controller) {
          requested = waiting;
          waiting.postMessage({ type: "SKIP_WAITING" });
        } else if (replaced) finish();
        else fail(timeoutError);
      } catch {
        if (!current.signal.aborted) fail(saveError);
      }
    },
    dispose: release,
  };
}
