import { createSceneIndex } from "@blanco/konva";
import type { ActivityEntry, HttpBodies, Id, Result } from "@blanco/model";
import { Board, useEditor, useFocusTargets, useSelection } from "@blanco/react";
import type { SharedClientSession } from "@blanco/shared-client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import "./shared-activity.css";

type ActivityPage = HttpBodies["listActivityResponse"];

interface ActivityView {
  readonly session: SharedClientSession;
  readonly opened: boolean;
  readonly open: () => void;
  readonly dismiss: () => void;
  readonly trigger: RefObject<HTMLButtonElement | null>;
}

const ActivityContext = createContext<ActivityView | null>(null);

const time = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function readActivity(
  session: SharedClientSession,
  after = "",
  objectId?: Id,
): Promise<Result<ActivityPage>> {
  return session.resources.call("listActivity", {
    after,
    ...(objectId === undefined ? {} : { objectId }),
  }) as Promise<Result<ActivityPage>>;
}

function useActivityRevision(session: SharedClientSession): number {
  const [revision, setRevision] = useState(0);
  useEffect(
    () =>
      session.resources.subscribe((kind) => {
        if (kind === "activity" || kind === "*") setRevision((prior) => prior + 1);
      }),
    [session],
  );
  return revision;
}

export function ActivityHost({
  session,
  children,
  moreTrigger,
}: {
  readonly session: SharedClientSession;
  readonly moreTrigger?: RefObject<HTMLButtonElement | null>;
  readonly children: ReactNode;
}): ReactNode {
  const [opened, setOpened] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = (returnFocus: boolean): void => {
    setOpened(false);
    if (!returnFocus) return;
    const button = moreTrigger?.current ?? trigger.current;
    if (button?.getClientRects().length) button.focus({ preventScroll: true });
    else
      button
        ?.closest("[data-blanco-board]")
        ?.querySelector<HTMLButtonElement>(".blanco-phone-bar button:last-child")
        ?.focus({ preventScroll: true });
  };
  return (
    <ActivityContext.Provider
      value={{
        session,
        opened,
        trigger,
        open: () => {
          setOpened(true);
        },
        dismiss: () => {
          setOpened(false);
        },
      }}
    >
      {children}
      {opened && <ActivityPanel session={session} close={close} />}
    </ActivityContext.Provider>
  );
}

export function useHeaderActivity(): ActivityView | null {
  return useContext(ActivityContext);
}

export function ActivityAction({ phone = false }: { readonly phone?: boolean }): ReactNode {
  const view = useContext(ActivityContext);
  if (!view) return null;
  return (
    <button
      type="button"
      className={phone ? undefined : "demo-activity-trigger"}
      ref={phone ? undefined : view.trigger}
      aria-expanded={view.opened}
      onClick={(event) => {
        if (phone) {
          view.trigger.current =
            event.currentTarget
              .closest("[data-blanco-board]")
              ?.querySelector<HTMLButtonElement>("[data-blanco-phone-more]") ?? null;
          event.currentTarget
            .closest('[role="dialog"]')
            ?.querySelector<HTMLButtonElement>("header button")
            ?.click();
        }
        view.open();
      }}
    >
      Activity
    </button>
  );
}

function entryTitle(entry: ActivityEntry): string {
  switch (entry.kind) {
    case "commit":
      return entry.description ?? "Edited board";
    case "restore":
      return "Restored a version";
    case "version":
      return "Created a version";
  }
}

function ActivityPanel({
  session,
  close,
}: {
  readonly session: SharedClientSession;
  readonly close: (returnFocus: boolean) => void;
}): ReactNode {
  const editor = useEditor();
  const focusTargets = useFocusTargets();
  const scene = useSyncExternalStore(
    useCallback((listener) => editor.session.subscribe(listener), [editor]),
    () => editor.session.snapshot().scene,
  );
  const revision = useActivityRevision(session);
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState<ActivityPage>({ entries: [], next: null });
  const [ready, setReady] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const title = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const objects = new Map([...scene.nodes, ...scene.edges].map((item) => [item.id, item]));

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const current = new AbortController();
    request.current = current;
    void readActivity(session).then((result) => {
      if (current.signal.aborted) return;
      setLoadingMore(false);
      setReady(true);
      if (result.ok) {
        setPage(result.value);
        setError("");
      } else {
        setError(result.problem.message);
      }
    });
    return () => {
      current.abort();
      request.current?.abort();
      request.current = null;
    };
  }, [revision, retry, session]);

  async function loadMore(): Promise<void> {
    const after = page.next;
    if (!after || loadingMore) return;
    const current = new AbortController();
    request.current?.abort();
    request.current = current;
    setLoadingMore(true);
    setError("");
    const result = await readActivity(session, after);
    if (current.signal.aborted) return;
    setLoadingMore(false);
    if (result.ok) {
      setPage((prior) => ({
        entries: [...prior.entries, ...result.value.entries],
        next: result.value.next,
      }));
    } else {
      setError(result.problem.message);
    }
  }

  function focus(id: Id, origin: HTMLElement): void {
    const room = origin.closest("[data-blanco-board]");
    const selected = editor.execute("core.select.set", { ids: [id] }, "host");
    if (!selected.ok || !editor.view().selection.includes(id)) return;
    if (!focusTargets?.focus(editor, id)) {
      if (!room?.querySelector("[data-blanco-stage]")) {
        room?.querySelector<HTMLButtonElement>(".demo-diagram-toggle button")?.click();
      }
      requestAnimationFrame(() => {
        const stage = room?.querySelector<HTMLElement>("[data-blanco-stage]");
        if (!stage) return;
        const fit = editor.execute("core.view.fit", { target: "selection" }, "host");
        if (!fit.ok) {
          // Fit selection uses node geometry. Center a selected edge using its rendered endpoints.
          const index = createSceneIndex((type) => editor.shape(type));
          try {
            index.update(editor.session.snapshot().scene);
            const edge = index.get(id);
            if (edge?.kind === "edge") {
              const camera = editor.view().camera;
              const bounds = stage.getBoundingClientRect();
              editor.execute(
                "core.view.pan",
                {
                  dx: bounds.width / 2 - ((edge.a.x + edge.b.x) / 2) * camera.zoom - camera.offsetX,
                  dy:
                    bounds.height / 2 - ((edge.a.y + edge.b.y) / 2) * camera.zoom - camera.offsetY,
                },
                "host",
              );
            }
          } finally {
            index.dispose();
          }
        }
        stage.focus({ preventScroll: true });
      });
    }
    close(false);
  }

  return (
    <section
      data-blanco-occupied="panel"
      className="demo-activity-panel"
      role="dialog"
      aria-labelledby={title}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          close(true);
        }
      }}
    >
      <header className="demo-activity-heading">
        <h2 id={title} ref={heading} tabIndex={-1}>
          Activity
        </h2>
        <button
          type="button"
          aria-label="Close activity"
          onClick={() => {
            close(true);
          }}
        >
          Close
        </button>
      </header>
      <div className="demo-activity-scroll">
        {error && (
          <div>
            <p role="alert">{error}</p>
            <button
              type="button"
              aria-label="Retry activity"
              onClick={() => {
                setRetry((prior) => prior + 1);
              }}
            >
              Retry
            </button>
          </div>
        )}
        {!ready ? (
          <p role="status">Loading activity…</p>
        ) : page.entries.length ? (
          <ol aria-label="Recent activity" className="demo-activity-list">
            {page.entries.map((entry) => {
              const date = new Date(entry.at);
              return (
                <li key={entry.id}>
                  <div className="demo-activity-heading">
                    <strong>{entry.actor.name}</strong>
                    <time dateTime={date.toISOString()}>{time.format(date)}</time>
                  </div>
                  <p>
                    {entryTitle(entry)}
                    {entry.outcome !== "applied" &&
                      ` · ${entry.outcome === "partial" ? "Partially applied" : "No change"}`}
                  </p>
                  {entry.affected.length > 0 && (
                    <ul className="demo-activity-targets">
                      {entry.affected.map((id) => {
                        const object = objects.get(id);
                        if (!object) return <li key={id}>{id} · Object deleted</li>;
                        const taskId = object.props["taskId"];
                        const name =
                          typeof taskId === "string" && object.texts["title"]
                            ? `${taskId} ${object.texts["title"]}`
                            : (object.texts["title"] ?? object.texts["label"] ?? id);
                        return (
                          <li key={id}>
                            <button
                              type="button"
                              onClick={(event) => {
                                focus(id, event.currentTarget);
                              }}
                            >
                              {name || id}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        ) : (
          !error && <p>No activity yet.</p>
        )}
        {page.next && (
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => {
              void loadMore();
            }}
          >
            Load more
          </button>
        )}
      </div>
    </section>
  );
}

function InspectorAuthor({ session }: { readonly session: SharedClientSession }): ReactNode {
  const selection = useSelection();
  const object = selection.length === 1 ? selection[0] : undefined;
  const revision = useActivityRevision(session);
  const [latest, setLatest] = useState<{ readonly id: Id; readonly author: string }>();

  useEffect(() => {
    if (object === undefined) return;
    let active = true;
    void readActivity(session, "", object).then((result) => {
      if (!active) return;
      const author = result.ok ? result.value.entries[0]?.actor.name : undefined;
      setLatest(author === undefined ? undefined : { id: object, author });
    });
    return () => {
      active = false;
    };
  }, [object, revision, session]);

  return latest && latest.id === object ? (
    <p className="demo-activity-author">Latest author: {latest.author}</p>
  ) : null;
}

function SharedActivityInspector({
  session,
}: {
  readonly session: SharedClientSession;
}): ReactNode {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const attach = useCallback((container: HTMLDivElement | null) => {
    if (!container) return;
    const board = container.closest("[data-blanco-board]");
    const update = (): void => {
      const phoneInspector = board?.querySelector<HTMLElement>(
        ".blanco-phone-sheet[aria-labelledby][data-height] > .blanco-phone-body",
      );
      setTarget(container.querySelector("aside") ?? phoneInspector ?? null);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(board ?? container, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
    };
  }, []);
  return (
    <div className="demo-activity-inspector" ref={attach}>
      <Board.Inspector />
      {target && createPortal(<InspectorAuthor session={session} />, target)}
    </div>
  );
}

/** Add the host's activity row to the SDK's desktop sidebar or phone object sheet. */
export function ActivityInspector(): ReactNode {
  const activity = useContext(ActivityContext);
  return activity ? <SharedActivityInspector session={activity.session} /> : <Board.Inspector />;
}
