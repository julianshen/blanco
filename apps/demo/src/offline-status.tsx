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

function waitForImageInsertion(signal: AbortSignal): Promise<void> | undefined {
  const pending = '[data-blanco-upload="pending"]';
  const failure = imageFailure();
  if (failure) throw new UploadRefusal(failure);
  if (!document.querySelector(pending)) return;
  return new Promise((resolve, reject) => {
    const observer = new MutationObserver(check);
    function check(): void {
      const reason = imageFailure();
      if (!signal.aborted && document.querySelector(pending) && !reason) return;
      observer.disconnect();
      signal.removeEventListener("abort", check);
      if (reason) reject(new UploadRefusal(reason));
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

const upperBoardSurfaces = [
  ".blanco-header",
  ".blanco-access-notice",
  "[data-blanco-drafts] > [role=alert]",
  ".demo-header-notice",
  ".demo-header-notices > *",
  ".demo-shared-overflow",
  ".blanco-notification",
].join(",");

const otherBoardSurfaces = [
  ".blanco-empty-choices",
  ".demo-image-feedback",
  ".blanco-photo-feedback",
  ".blanco-phone-bar",
  ".blanco-phone-selection",
  ".blanco-selection-bar",
  ".blanco-phone-fit",
  ".blanco-dock",
  ".blanco-zoom-tools",
  ".blanco-phone-sheet",
  '[role="dialog"]',
].join(",");
const boardSurfaces = upperBoardSurfaces + "," + otherBoardSurfaces;

function ReloadMessage({
  board,
  text,
}: {
  readonly board: boolean;
  readonly text: string;
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const alert = ref.current;
    if (!alert || !board) return;
    const root = alert.parentElement;
    if (!root) return;
    const measure = (): void => {
      const bottom = Math.max(
        0,
        ...Array.from(
          root.querySelectorAll(upperBoardSurfaces),
          (surface) => surface.getBoundingClientRect().bottom,
        ),
      );
      const gap = size.space["2"];
      const preferred = bottom + gap;
      const box = alert.getBoundingClientRect();
      let top = preferred;
      const obstacles = Array.from(root.querySelectorAll(otherBoardSurfaces), (surface) =>
        surface.getBoundingClientRect(),
      )
        .filter((wall) => wall.height && wall.left < box.right && box.left < wall.right)
        .sort((a, b) => a.top - b.top);
      for (const wall of obstacles) {
        if (top + box.height + gap <= wall.top) break;
        if (top < wall.bottom + gap) top = wall.bottom + gap;
      }
      alert.style.top = String(top + box.height <= window.innerHeight ? top : preferred) + "px";
    };
    const sizes = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    const observe = (): void => {
      sizes?.disconnect();
      sizes?.observe(alert);
      root.querySelectorAll(boardSurfaces).forEach((surface) => sizes?.observe(surface));
      measure();
    };
    const changes = new MutationObserver((records) => {
      if (
        records.some((record) =>
          [...record.addedNodes, ...record.removedNodes].some(
            (node) =>
              node instanceof Element &&
              (node.matches(boardSurfaces) || node.querySelector(boardSurfaces)),
          ),
        )
      )
        observe();
    });
    changes.observe(root, { subtree: true, childList: true });
    window.addEventListener("resize", measure);
    observe();
    return () => {
      changes.disconnect();
      sizes?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [board]);
  return (
    <div
      ref={ref}
      className={board ? "demo-reload-message" : "demo-reload-message demo-start-reload-strip"}
      role="alert"
      style={{
        zIndex: size["palette.layer"],
        insetInline: board ? size.space["4"] : undefined,
        padding: size.space["3"],
        background: color["surface.panel"],
        color: color["text.primary"],
        borderColor: color["border.strong"],
      }}
    >
      {text}
    </div>
  );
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
  const saveRef = useRef(save);
  saveRef.current = save;
  const action = useRef<(() => Promise<void>) | null>(null);
  const applyUpdate = (): void => {
    void action.current?.();
  };
  const { status, busy, message } = state;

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
    let frozen: HTMLElement[] = [];
    const thaw = (): void => {
      for (const el of frozen) el.inert = false;
      frozen = [];
    };
    const edits = new MutationObserver(() => {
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
              "data-blanco-pending-text",
              "data-blanco-insertion-name",
              "data-blanco-upload",
            ],
          });
        else edits.disconnect();
        setState(next);
      },
      async (attempt) => {
        frozen = Array.from(document.querySelectorAll<HTMLElement>(".blanco-root,.gallery")).filter(
          (el) => !el.inert,
        );
        for (const el of frozen) el.inert = true;
        attempt.addEventListener("abort", thaw, { once: true });
        const insertion = waitForImageInsertion(attempt);
        if (insertion) await insertion;
        if (attempt.aborted) return;
        if (saveRef.current) await saveRef.current(attempt);
        else if (session.current) {
          const result = await session.current.prepareReload?.(attempt);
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
      {(busy || message) && (
        <ReloadMessage board={board} text={message ?? "Saving before reload…"} />
      )}
      <ReloadSession.Provider value={session}>{children}</ReloadSession.Provider>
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
