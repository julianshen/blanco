export type OfflineStatusText =
  "Preparing offline use…" | "Ready offline" | "Update available" | "Updated in another tab";

export interface ReloadState {
  status: OfflineStatusText | null;
  busy: boolean;
  message: string | null;
}

export class ReloadRefusal extends Error {}
export class UploadRefusal extends ReloadRefusal {}

export const saveError =
  "Could not confirm your changes were saved. Keep this tab open. Copy or export work before closing.";
export const editWarning = "Finish editing your text or apply pending choices, then try again.";
const timeoutError = "Still waiting for a save or image upload. Keep this tab open and try again.";

/** One coordinator per mounted page. Aborting an attempt releases its submission fence. */
export function offlineReload(
  initial: ServiceWorker | null,
  publish: (state: ReloadState) => void,
  save: (signal: AbortSignal) => Promise<void>,
  editing: () => boolean,
  reload: () => void,
  pendingInsertion: (includeOffline: boolean) => string | undefined = () => undefined,
  insertionFailure?: () => string | undefined,
  insertionOutcome?: () => "pending" | { readonly confirmedName: string } | undefined,
): {
  sync(registration: ServiceWorkerRegistration): void;
  changed(worker: ServiceWorker | null): void;
  apply(): Promise<void>;
  insertionsChanged(): void;
  editsChanged(): void;
  dispose(): void;
} {
  let controller = initial;
  let replaced = false;
  let registration: ServiceWorkerRegistration | undefined;
  let requested: ServiceWorker | null = null;
  let attempt: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let message: string | null = null;
  type Tracking = "waiting" | "failed" | false;
  let trackInsertions: Tracking = false;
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
    trackInsertions = false;
    clearTimeout(timer);
    attempt?.abort();
    attempt = undefined;
    requested = null;
  }
  function fail(reason: string, followInsertions: Tracking = false): void {
    message = reason;
    // Publish the refusal to the live region while the board is still fenced.
    update();
    release();
    trackInsertions = followInsertions;
    update();
  }
  function finish(): void {
    clearTimeout(timer);
    reload();
  }

  return {
    insertionsChanged() {
      if (!trackInsertions) return;
      const refusal = attempt ? undefined : insertionFailure?.();
      let next = refusal ?? pendingInsertion(!attempt) ?? null;
      if (refusal) trackInsertions = "failed";
      else if (next !== null) trackInsertions = "waiting";
      else if (!attempt) {
        const outcome = insertionOutcome?.();
        if (outcome === "pending") next = timeoutError;
        else {
          if (trackInsertions === "waiting" && outcome)
            next = `${outcome.confirmedName} was added. Try again.`;
          trackInsertions = false;
        }
      }
      if (next !== message) {
        message = next;
        update();
      }
    },
    editsChanged() {
      if (message === editWarning && !editing()) {
        message = null;
        update();
      }
    },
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
      trackInsertions = false;
      if (editing()) {
        message = editWarning;
        update();
        return;
      }
      const current = new AbortController();
      attempt = current;
      trackInsertions = "waiting";
      message = pendingInsertion(false) ?? null;
      timer = setTimeout(() => {
        const pending = pendingInsertion(false);
        fail(pending ?? timeoutError, pending ? "waiting" : false);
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
        else {
          fail(timeoutError);
        }
      } catch (error) {
        if (!current.signal.aborted) {
          fail(
            error instanceof ReloadRefusal ? error.message : saveError,
            error instanceof UploadRefusal ? "failed" : false,
          );
        }
      }
    },
    dispose: release,
  };
}
