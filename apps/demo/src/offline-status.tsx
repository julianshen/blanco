import { color, size, type as typography } from "@blanco/theme";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import "./offline-status.css";

type Status = "Preparing offline use…" | "Ready offline" | "Update available";

interface OfflineState {
  readonly status: Status | null;
  readonly applyUpdate: () => void;
}

const OfflineContext = createContext<OfflineState | null>(null);

export function OfflineProvider({
  board,
  children,
}: {
  readonly board: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const [status, setStatus] = useState<Status | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const requested = useRef<ServiceWorker | null>(null);
  const applyUpdate = (): void => {
    const waiting = registrationRef.current?.waiting;
    if (!waiting || requested.current) return;
    requested.current = waiting;
    waiting.postMessage({ type: "SKIP_WAITING" });
  };

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;

    const workers = navigator.serviceWorker;
    const lifetime = new AbortController();
    const { signal } = lifetime;
    const script = new URL(`${import.meta.env.BASE_URL}sw.js`, location.href);
    setStatus("Preparing offline use…");
    void workers
      .register(script, { updateViaCache: "none" })
      .then((registration) => {
        if (signal.aborted) return;
        registrationRef.current = registration;
        const observed = new WeakSet<ServiceWorker>();
        const sync = (): void => {
          if (requested.current?.state === "redundant") requested.current = null;
          const { active, waiting, installing } = registration;
          for (const worker of [active, waiting, installing]) {
            if (worker && !observed.has(worker)) {
              observed.add(worker);
              worker.addEventListener("statechange", sync, { signal });
            }
          }
          if (waiting && active) setStatus("Update available");
          else if (active?.state === "activated") setStatus("Ready offline");
          else if (installing || active) setStatus("Preparing offline use…");
          else setStatus(null);
        };
        registration.addEventListener("updatefound", sync, { signal });
        workers.addEventListener(
          "controllerchange",
          () => {
            if (requested.current && workers.controller === requested.current) {
              requested.current = null;
              window.location.reload();
            } else sync();
          },
          { signal },
        );
        sync();
      })
      .catch(() => {
        if (!signal.aborted) setStatus(null);
      });
    return () => {
      lifetime.abort();
      registrationRef.current = null;
    };
  }, []);

  return (
    <OfflineContext.Provider value={{ status, applyUpdate }}>
      {children}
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
  label: Status;
  disabled: boolean;
  onSelect: () => void;
}[] {
  const offline = useContext(OfflineContext);
  if (!offline?.status) return [];
  return [
    {
      id: "offline-availability",
      label: offline.status,
      disabled: offline.status !== "Update available",
      onSelect: offline.applyUpdate,
    },
  ];
}

export function OfflineStatus(): ReactNode {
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
      {status === "Update available" && (
        <button
          type="button"
          style={{ fontSize: typography.caption.size, marginInlineStart: size.space["2"] }}
          onClick={offline.applyUpdate}
        >
          Update
        </button>
      )}
    </>
  ) : null;
}
