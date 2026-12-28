import { color, size, type as typography } from "@blanco/theme";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import {
  offlineReload,
  ReloadRefusal,
  UploadRefusal,
  saveError,
  type ReloadState,
} from "./offline-reload";
import type { Session } from "@blanco/session";
import "./offline-status.css";

interface OfflineState extends ReloadState {
  readonly applyUpdate: () => void;
}

const OfflineContext = createContext<OfflineState | null>(null);

const ReloadSession = createContext<{ current: Session | undefined } | null>(null);

export function useOfflineSession(session: Session | undefined): void {
  const slot = useContext(ReloadSession);
  useEffect(() => {
    if (!slot) return;
    slot.current = session;
    return () => {
      slot.current = undefined;
    };
  }, [slot, session]);
}

// Let the upload owner submit its attachment before fencing the session write queue.
function imageFailure(): string | undefined {
  if (document.querySelector('[data-blanco-upload="insert-failed"]'))
    return "The image could not be added. Retry or dismiss the insertion.";
  if (document.querySelector('[data-blanco-upload="photo-failed"]'))
    return "The photo could not be attached. Retry or dismiss the photo.";
  if (document.querySelector('[data-blanco-upload="failed"]'))
    return "An image upload failed. Keep this tab open and retry the upload.";
  return undefined;
}

const pageRoots = ".blanco-root,.gallery";

function freezePages(frozen: Set<HTMLElement>): void {
  for (const page of document.querySelectorAll<HTMLElement>(pageRoots)) {
    if (page.inert || page.hasAttribute("inert")) continue;
    frozen.add(page);
    page.inert = true;
  }
}

function waitForImageInsertion(signal: AbortSignal): Promise<void> | undefined {
  const pending = '[data-blanco-upload="pending"]';
  const failure = imageFailure();
  if (failure) throw new UploadRefusal(failure);
  const uploads = Array.from(document.querySelectorAll(pending));
  if (!uploads.length) return;
  const owners = uploads.map((upload) => upload.closest(pageRoots));
  return new Promise((resolve, reject) => {
    const observer = new MutationObserver(check);
    function check(): void {
      // An unmounted upload owner cannot confirm that it submitted the attachment.
      const left = owners.some((owner) => owner && !owner.isConnected);
      const reason = imageFailure();
      if (!signal.aborted && !left && document.querySelector(pending) && !reason) return;
      observer.disconnect();
      signal.removeEventListener("abort", check);
      if (left) reject(new ReloadRefusal(saveError));
      else if (reason) reject(new UploadRefusal(reason));
      else resolve();
    }
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-blanco-upload"],
    });
    signal.addEventListener("abort", check, { once: true });
    check();
  });
}

function reloadMessage(state: ReloadState | null): string | null {
  return state?.message ?? (state?.busy ? "Saving before reload…" : null);
}

export function useBoardReloadMessage(boardMounted = true): string | null {
  const state = useContext(OfflineContext);
  return !boardMounted && state?.busy ? null : reloadMessage(state);
}

export function OfflineProvider({
  board,
  children,
  save,
}: {
  readonly board: boolean;
  readonly children: ReactNode;
  readonly save?: (signal: AbortSignal) => Promise<void>;
}): ReactNode {
  const [state, setState] = useState<ReloadState>({ status: null, busy: false, message: null });
  const session = useRef<Session | undefined>(undefined);
  const boardRef = useRef(board);
  boardRef.current = board;
  const saveRef = useRef(save);
  saveRef.current = save;
  const action = useRef<(() => Promise<void>) | null>(null);
  const applyUpdate = (): void => {
    void action.current?.();
  };
  const savingAlert = useRef<HTMLDivElement>(null);
  const { status, busy } = state;
  const message = reloadMessage(state);
  const frozen = useRef<Set<HTMLElement> | null>(null);
  useLayoutEffect(() => {
    // A batched refusal and Back can reuse the alert hidden during the board handoff.
    if (!board) savingAlert.current?.removeAttribute("inert");
    // Freeze route replacements in the same commit, before the next paint.
    if (frozen.current) freezePages(frozen.current);
  });

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const workers = navigator.serviceWorker;
    const lifetime = new AbortController();
    const { signal } = lifetime;
    let composing: EventTarget | null = null;
    // Bound editors and persistent composers expose their live draft state. For
    // ordinary form controls, remember the value before typing (including undo).
    const textField =
      'textarea,input:not([type]),input[type="text"],input[type="number"],input[type="url"],input[type="date"],input[type="datetime-local"],[contenteditable="true"]';
    const original = new WeakMap<HTMLElement, string>();
    const changed = new Set<HTMLElement>();
    const value = (field: HTMLElement): string =>
      field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
        ? field.value
        : field.textContent;
    document.addEventListener(
      "focusin",
      (event) => {
        const field = event.target;
        if (field instanceof HTMLElement && field.matches(textField) && !changed.has(field))
          original.set(field, value(field));
      },
      { capture: true, signal },
    );
    document.addEventListener(
      "compositionstart",
      (event) => {
        composing = event.target;
      },
      { capture: true, signal },
    );
    document.addEventListener(
      "compositionend",
      () => {
        composing = null;
      },
      { capture: true, signal },
    );
    document.addEventListener(
      "input",
      (event) => {
        const field = event.target;
        if (
          field instanceof HTMLElement &&
          field.matches(textField) &&
          !field.closest('[role="combobox"],[role="search"]')
        ) {
          for (const previous of changed) if (!previous.isConnected) changed.delete(previous);
          if (!field.closest("[data-blanco-pending-text]")) changed.add(field);
        }
      },
      { capture: true, signal },
    );
    const thaw = (): void => {
      // Hand the same committed text back to the lane before removing the outside alert.
      if (boardRef.current) savingAlert.current?.setAttribute("inert", "");
      const pages = frozen.current;
      frozen.current = null;
      if (pages) for (const page of pages) page.inert = false;
    };
    const edits = new MutationObserver((records) => {
      // A room can finish opening without re-rendering this provider.
      if (
        frozen.current &&
        records.some((record) => record.addedNodes.length || record.attributeName === "inert")
      )
        freezePages(frozen.current);
      flow.editsChanged();
      flow.insertionsChanged();
    });
    let namedInsertion: HTMLElement | null = null;
    const flow = offlineReload(
      workers.controller,
      (next) => {
        if (next.message || next.busy)
          edits.observe(document.body, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: [
              "inert",
              "data-blanco-pending-text",
              "data-blanco-insertion-name",
              "data-blanco-upload",
            ],
          });
        else edits.disconnect();
        if (next.busy && !frozen.current) {
          frozen.current = new Set();
          freezePages(frozen.current);
        }
        if (boardRef.current && next.busy) {
          // Commit the live text before abort can thaw the visual copy.
          flushSync(() => {
            setState(next);
          });
        } else setState(next);
      },
      async (attempt) => {
        attempt.addEventListener("abort", thaw, { once: true });
        const savePage = saveRef.current;
        const source = session.current;
        const insertion = waitForImageInsertion(attempt);
        if (insertion) await insertion;
        if (attempt.aborted) return;
        if (savePage) await savePage(attempt);
        else if (source) {
          const result = await source.prepareReload?.(attempt);
          if (result && !result.ok)
            throw new ReloadRefusal(saveError + " " + result.problem.message);
          if (!result) throw new Error("Shared outbox unavailable");
        }
      },
      () => {
        if (composing instanceof Element && composing.isConnected) return true;
        if (document.querySelector('[data-blanco-pending-text="true"]')) return true;
        for (const field of changed) {
          const current = value(field);
          if (
            field.isConnected &&
            !field.closest("[data-blanco-pending-text]") &&
            current !== original.get(field)
          )
            return true;
          changed.delete(field);
        }
        return false;
      },
      () => {
        window.location.reload();
      },
      (includeOffline) => {
        const row = document.querySelector<HTMLElement>(
          includeOffline
            ? "[data-blanco-insertion-name]"
            : '[data-blanco-upload="pending"][data-blanco-insertion-name]',
        );
        if (row) namedInsertion = row;
        const name = row?.dataset["blancoInsertionName"];
        return name
          ? `Waiting for the board to confirm insertion of ${name}. Keep this tab open and try again.`
          : undefined;
      },
      imageFailure,
      () => {
        if (document.querySelector('[data-blanco-upload="pending"]')) return "pending";
        const confirmedName =
          namedInsertion?.dataset["blancoInsertionConfirmed"] === "true"
            ? namedInsertion.dataset["blancoInsertionName"]
            : undefined;
        namedInsertion = null;
        return confirmedName ? { confirmedName } : undefined;
      },
    );
    const checkEdits = (): void => {
      queueMicrotask(() => {
        if (!signal.aborted) flow.editsChanged();
      });
    };
    for (const type of ["input", "change", "reset", "compositionend", "focusout"])
      document.addEventListener(type, checkEdits, { signal });
    action.current = () => flow.apply();
    setState({ status: "Preparing offline use…", busy: false, message: null });
    workers.addEventListener(
      "controllerchange",
      () => {
        flow.changed(workers.controller);
      },
      {
        signal,
      },
    );
    const script = new URL(`${import.meta.env.BASE_URL}sw.js`, location.href);
    void workers
      .register(script, { updateViaCache: "none" })
      .then((registration) => {
        if (signal.aborted) return;
        const observed = new WeakSet<ServiceWorker>();
        const sync = (): void => {
          for (const worker of [
            registration.active,
            registration.waiting,
            registration.installing,
          ]) {
            if (worker && !observed.has(worker)) {
              observed.add(worker);
              worker.addEventListener("statechange", sync, { signal });
            }
          }
          flow.sync(registration);
        };
        registration.addEventListener("updatefound", sync, { signal });
        sync();
      })
      .catch(() => {
        if (!signal.aborted) setState({ status: null, busy: false, message: null });
      });
    return () => {
      edits.disconnect();
      lifetime.abort();
      flow.dispose();
    };
  }, []);
  return (
    <OfflineContext.Provider value={{ ...state, applyUpdate }}>
      <ReloadSession.Provider value={session}>{children}</ReloadSession.Provider>
      {message && (!board || busy) && (
        // Keep one live node across routes. The board's visual copy is inside its inert root.
        <div
          ref={savingAlert}
          className={
            board ? "demo-offline-announcement" : "demo-reload-message demo-start-reload-strip"
          }
          role="alert"
          style={
            board
              ? undefined
              : {
                  zIndex: size["palette.layer"],
                  padding: size.space["3"],
                  background: color["surface.panel"],
                  color: color["text.primary"],
                  borderColor: color["border.strong"],
                }
          }
        >
          {message}
        </div>
      )}
      {board && import.meta.env.PROD && (
        <output
          className="demo-offline-announcement"
          aria-label="Offline availability"
          aria-live="polite"
        >
          {status}
        </output>
      )}
    </OfflineContext.Provider>
  );
}

export function useOfflineMenuEntries(): readonly {
  id: string;
  label: string;
  disabled: boolean;
  onSelect: () => void;
}[] {
  const offline = useContext(OfflineContext);
  if (!offline?.status) return [];
  const reload = offline.status === "Updated in another tab";
  return [
    {
      id: "offline-availability",
      label: offline.status,
      disabled: offline.busy || offline.status !== "Update available",
      onSelect: offline.applyUpdate,
    },
    ...(reload
      ? [
          {
            id: "offline-reload",
            label: "Reload",
            disabled: offline.busy,
            onSelect: offline.applyUpdate,
          },
        ]
      : []),
  ];
}

export function OfflineStatus({
  disabled = false,
}: { readonly disabled?: boolean } = {}): ReactNode {
  const offline = useContext(OfflineContext);
  const status = offline?.status;
  return status ? (
    <>
      <output
        aria-label="Offline availability"
        className="demo-offline-status"
        style={{
          backgroundColor: color["surface.panel"],
          color: color["text.secondary"],
          fontSize: typography.caption.size,
          paddingInline: size.space["3"],
        }}
      >
        {status}
      </output>
      {(status === "Update available" || status === "Updated in another tab") && (
        <button
          type="button"
          style={{ fontSize: typography.caption.size, marginInlineStart: size.space["2"] }}
          disabled={disabled || offline.busy}
          onClick={offline.applyUpdate}
        >
          {status === "Update available" ? "Update" : "Reload"}
        </button>
      )}
    </>
  ) : null;
}
