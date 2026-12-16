import { color, size, type as typography } from "@blanco/theme";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import "./offline-status.css";

type Status = "Preparing offline use…" | "Ready offline" | "Update available";

/** Reports completed Workbox installation and a waiting update. Update wording is [draft]. */
export function OfflineStatus(): ReactNode {
  const [status, setStatus] = useState<Status | null>(null);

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
        const observed = new WeakSet<ServiceWorker>();
        const sync = (): void => {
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
        workers.addEventListener("controllerchange", sync, { signal });
        sync();
      })
      .catch(() => {
        if (!signal.aborted) setStatus(null);
      });
    return () => {
      lifetime.abort();
    };
  }, []);

  return status ? (
    <output
      aria-label="Offline availability"
      className="demo-offline-status"
      style={
        {
          backgroundColor: color["surface.panel"],
          color: color["text.secondary"],
          fontSize: typography.caption.size,
          "--demo-offline-pad": `${String(size.space["3"])}px`,
        } as CSSProperties
      }
    >
      {status}
    </output>
  ) : null;
}
