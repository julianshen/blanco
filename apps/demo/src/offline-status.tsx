import { color, size, type as typography } from "@blanco/theme";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { offlineReload, type ReloadState } from "./offline-reload";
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
    const textField = 'textarea,input:not([type]),input[type="text"],[contenteditable="true"]';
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
          if (field.dataset["blancoPendingText"] === undefined) changed.add(field);
        }
      },
      { capture: true, signal },
    );
    let frozen: HTMLElement[] = [];
    const thaw = (): void => {
      for (const el of frozen) el.inert = false;
      frozen = [];
    };
    const flow = offlineReload(
      workers.controller,
      setState,
      async (attempt) => {
        frozen = Array.from(document.querySelectorAll<HTMLElement>(".blanco-root,.gallery")).filter(
          (el) => !el.inert,
        );
        for (const el of frozen) el.inert = true;
        attempt.addEventListener("abort", thaw, { once: true });
        if (saveRef.current) await saveRef.current(attempt);
        else if (session.current) {
          const result = await session.current.prepareReload?.(attempt);
          if (!result?.ok) throw new Error("Shared outbox unavailable");
        }
      },
      () => {
        if (composing instanceof Element && composing.isConnected) return true;
        if (document.querySelector('[data-blanco-pending-text="true"]')) return true;
        for (const field of changed) {
          const current = value(field);
          if (
            field.isConnected &&
            field.dataset["blancoPendingText"] === undefined &&
            current !== "" &&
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
    );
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
      lifetime.abort();
      flow.dispose();
    };
  }, []);
  return (
    <OfflineContext.Provider value={{ ...state, applyUpdate }}>
      <ReloadSession.Provider value={session}>{children}</ReloadSession.Provider>
      {(busy || message) && (
        <div
          className="demo-reload-message"
          role="alert"
          style={{
            zIndex: size["palette.layer"],
            insetInline: size.space["4"],
            insetBlockStart: size.space["4"],
            padding: size.space["3"],
            background: color["surface.panel"],
            color: color["text.primary"],
            borderColor: color["border.strong"],
          }}
        >
          {message ?? "Saving before reload…"}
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
