import { galleryVars } from "./gallery-theme";
import { Share2 } from "lucide-react";
import type { collectRuleSet, Plugin } from "@blanco/editor";
import { newId, type HttpBodies, type Problem } from "@blanco/model";
import { useBoardReloadMessage, useOfflineSession, useOfflineMenuEntries } from "./offline-status";
import { BoardCamera } from "./board-camera";
import { Input, Board, BoardProvider } from "@blanco/react";
import type { SharedClientSession, SharedHistoryPort } from "@blanco/shared-client";
import { OUTBOX_OVERFLOW_MESSAGE } from "@blanco/shared-client";
import { color, font, size, type as typography } from "@blanco/theme";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { IdentityChooser, InviteJoin } from "./shared-identity";
import { ShareDialog } from "./shared-share";
import { ExampleContents, exampleView, type ExampleView } from "./example-view";
import { InsertImage } from "./insert-image";
import { createSharedGrid } from "./grid-preferences";
import {
  openSharedBoard,
  sharedApi,
  sharedLink,
  sharedRoute,
  type DemoIdentity,
} from "./shared-server-api";
import { MobileCommentsAction, SharedComments, useDiscussion } from "./shared-comments";
import { RestoreNotice, VersionsPanel } from "./shared-versions";
import { ActivityHost, useHeaderActivity } from "./shared-activity";
import { canSaveSessionEditableFile, saveSessionEditableFile } from "./native-download";
import { selectionPictures, useExportPreferences } from "./export-dialog";
import { BoardFiles, canExportBoardPicture } from "./board-files";
import "./shared-board.css";
import { historyUnavailableCopy } from "./history-copy";

type Rules = Extract<ReturnType<typeof collectRuleSet>, { ok: true }>["value"];

const layout = {
  "--shared-gap": `${String(size.space["3"])}px`,
  "--shared-target": `${String(size["target.min"])}px`,
  "--split-pad": `${String(size.space["3"])}px`,
  "--split-header": `${String(size["header.height"])}px`,
  "--split-target": `${String(size["target.min"])}px`,
  "--shared-bg": color["surface.canvas"],
  "--shared-panel": color["surface.panel"],
  "--shared-border": color["border.default"],
  "--shared-text": color["text.primary"],
  "--shared-danger": color["text.danger"],
  "--shared-warning-panel": color["surface.warningSubtle"],
  "--shared-font": `${String(typography.body.size)}px / ${String(typography.body.lineHeight)} ${font.ui}`,
  "--share-action": color["action.primary"],
  "--share-on-action": color["text.onPrimary"],
  "--share-focus": color["focus.ring"],
  "--share-control-border": color["border.strong"],
  "--share-input-size": `${String(typography["input.phone"].size)}px`,
  "--share-radius": `${String(size.radius.lg)}px`,
  "--share-width": galleryVars["--share-width"],
  "--share-desktop-target": `${String(size["target.desktop"])}px`,
  "--share-button-pad": `${String(size.space["3"])}px`,
  "--share-button-size": `${String(typography.button.size)}px`,
  "--share-button-line": String(typography.button.lineHeight),
  "--share-button-weight": String(typography.button.weight),
} as React.CSSProperties;

function describe(problem: Problem): string {
  return `${problem.code} · ${problem.message}`;
}

function Launch({
  url,
  route,
}: {
  readonly url: URL;
  readonly route: ReturnType<typeof sharedRoute>;
}): ReactNode {
  const [identity, setIdentity] = useState<DemoIdentity>(route.identity);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      request.current?.abort();
    },
    [],
  );
  async function create(): Promise<void> {
    setBusy(true);
    setError("");
    const controller = new AbortController();
    request.current = controller;
    try {
      const api = sharedApi(route.origin, identity, controller.signal);
      const auth = await api.signIn();
      const board = auth.ok
        ? await api.authorized<HttpBodies["board"]>("/api/v1/boards", {
            body: { title: title.trim() },
            key: newId(),
          })
        : auth;
      if (controller.signal.aborted) return;
      if (!board.ok) setError(describe(board.problem));
      else location.assign(sharedLink(url, identity, board.value.boardId));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="gallery" style={galleryVars}>
      <main className="gallery-main gallery-launch">
        <h1>Shared board</h1>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy && title.trim()) void create();
          }}
        >
          <IdentityChooser identity={identity} disabled={busy} onChange={setIdentity} />
          <label>
            Board title
            <Input
              value={title}
              required
              maxLength={200}
              disabled={busy}
              onChange={(event) => {
                setTitle(event.currentTarget.value);
              }}
            />
          </label>
          <button className="gallery-primary" type="submit" disabled={busy || !title.trim()}>
            Create shared board
          </button>
        </form>
        {error && (
          <p className="gallery-alert" role="alert">
            {error}
          </p>
        )}
        <a href={url.pathname}>Your boards</a>
      </main>
    </div>
  );
}

function Room({
  url,
  route,
  room,
  rules,
  plugins,
}: {
  readonly url: URL;
  readonly route: ReturnType<typeof sharedRoute>;
  readonly room: string;
  readonly rules: Rules;
  readonly plugins: readonly Plugin[];
}): ReactNode {
  const [session, setSession] = useState<SharedClientSession>();
  useOfflineSession(session);
  const [error, setError] = useState("");
  const [example, setExample] = useState<ExampleView>({ kind: undefined, kanban: undefined });
  useEffect(() => {
    const lifetime = new AbortController();
    let current: SharedClientSession | undefined;
    const stop = (): void => {
      lifetime.abort();
      void current?.close();
    };
    window.addEventListener("pagehide", stop, { once: true });
    void openSharedBoard(route, room, rules, lifetime.signal)
      .then((result) => {
        if (!result.ok) {
          if (!lifetime.signal.aborted) setError(describe(result.problem));
          return;
        }
        current = result.value;
        if (lifetime.signal.aborted) {
          void current.close();
          return;
        }
        setSession(current);
      })
      .catch(() => {
        if (!lifetime.signal.aborted) setError("Could not open the shared board");
      });
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [room, route, rules]);
  useEffect(() => {
    if (!session) return;
    const update = (): void => {
      const next = exampleView(session.snapshot().scene);
      setExample((prior) =>
        prior.kind === next.kind && prior.kanban === next.kanban ? prior : next,
      );
    };
    update();
    return session.subscribe(update);
  }, [session]);
  if (error)
    return (
      <main className="demo-shared-launch">
        <p role="alert">{error}</p>
        <a href={url.pathname}>Your boards</a>
      </main>
    );
  if (!session)
    return (
      <main className="demo-shared-launch" role="status">
        Opening…
      </main>
    );
  return (
    <ActiveRoom
      url={url}
      route={route}
      room={room}
      plugins={plugins}
      session={session}
      example={example}
    />
  );
}

function UnavailableImages({ session }: { readonly session: SharedClientSession }): ReactNode {
  const [images, setImages] = useState<readonly { id: string; name: string; reason: string }[]>([]);
  useEffect(() => {
    const update = (): void => {
      const { scene } = session.snapshot();
      const referenced = new Set(scene.nodes.flatMap(({ assetIds }) => assetIds));
      setImages(
        scene.assets.flatMap(({ id, name }) => {
          const reason = session.assets.readProblem(id, "preview")?.message;
          return referenced.has(id) && reason ? [{ id, name, reason }] : [];
        }),
      );
    };
    const stopScene = session.subscribe(update);
    const stopResources = session.resources.subscribe((kind) => {
      if (kind === "asset") update();
    });
    update();
    return () => {
      stopScene();
      stopResources();
    };
  }, [session]);
  return (
    images.length > 0 && (
      <ul className="demo-shared-image-notices" aria-label="Unavailable images">
        {images.map(({ id, name, reason }) => (
          <li key={id}>
            <span role="status">
              {name} · Image unavailable: {reason}
            </span>
          </li>
        ))}
      </ul>
    )
  );
}

function HistoryNotice({ history }: { readonly history: SharedHistoryPort }): ReactNode {
  const subscribe = useCallback((listener: () => void) => history.subscribe(listener), [history]);
  const message = useSyncExternalStore(subscribe, () => {
    const reasons = [history.unavailableReason("undo"), history.unavailableReason("redo")];
    return historyUnavailableCopy(reasons);
  });
  return message ? (
    <output aria-label="Undo history" className="demo-shared-history-notice">
      {message}
    </output>
  ) : null;
}

function QueueOverflowNotice({ session }: { readonly session: SharedClientSession }): ReactNode {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canSave = canSaveSessionEditableFile(session);
  const save = (): void => {
    setBusy(true);
    setError("");
    void saveSessionEditableFile(session)
      .then((result) => {
        if (!result.ok) setError(result.problem.message);
      })
      .catch(() => {
        setError("Could not save an editable file");
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <aside aria-label="Pending changes" className="demo-shared-overflow">
      <p role="status">{OUTBOX_OVERFLOW_MESSAGE}</p>
      <button
        className="demo-header-primary"
        type="button"
        disabled={!canSave || busy || session.snapshot().epoch === 0}
        onClick={save}
      >
        Save editable file
      </button>
      {!canSave && <p>Export policy denies this editable file.</p>}
      {error && <p role="alert">{error}</p>}
    </aside>
  );
}

function SharedHeader({
  home,
  links,
  moreTrigger,
  pending,
  session,
  openShare,
  dismissShare,
  openVersions,
  dismissVersions,
  phoneMore,
  showLinks,
  setShowLinks,
}: {
  readonly home: string;
  readonly links: ReactNode;
  readonly moreTrigger: RefObject<HTMLButtonElement | null>;
  readonly pending: number;
  readonly session: SharedClientSession;
  readonly openShare: () => void;
  readonly dismissShare: () => void;
  readonly openVersions: () => void;
  readonly dismissVersions: () => void;
  readonly phoneMore: () => HTMLButtonElement | null | undefined;
  readonly showLinks: boolean;
  readonly setShowLinks: (open: boolean) => void;
}): ReactNode {
  const offlineEntries = useOfflineMenuEntries();
  const exportPreferences = useExportPreferences();
  const discussion = useDiscussion();
  const activity = useHeaderActivity();
  const linkPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (showLinks) linkPanel.current?.querySelector("a")?.focus({ preventScroll: true });
  }, [showLinks]);
  const [exportError, setExportError] = useState("");
  const [showPictures, setShowPictures] = useState<false | "picture" | "selection">(false);
  const closePictures = (): void => {
    setShowPictures(false);
  };
  const closeLinks = (): void => {
    setShowLinks(false);
    (moreTrigger.current ?? phoneMore())?.focus({ preventScroll: true });
  };
  return (
    <>
      <Board.Header
        leading={
          <a href={home} className="blanco-header-logo" aria-label="Your boards">
            b
          </a>
        }
        pendingTransactions={pending}
        moreTriggerRef={moreTrigger}
        comments={
          discussion
            ? {
                expanded: discussion.panelOpen,
                onClick: discussion.toggleList,
              }
            : undefined
        }
        primaryAction={
          <button
            type="button"
            className="demo-header-primary"
            aria-label="Share"
            onClick={openShare}
          >
            <Share2 aria-hidden="true" size={size["icon.size"]} strokeWidth={size["icon.stroke"]} />
            <span>Share</span>
          </button>
        }
        dismissPrimaryPanel={dismissShare}
        selectionPicture={selectionPictures(session, () => {
          setShowPictures("selection");
        })}
        moreEntries={[
          ...offlineEntries,
          { id: "versions", label: "Versions", onSelect: openVersions, onDismiss: dismissVersions },
          ...(canExportBoardPicture(session)
            ? [
                {
                  id: "export-picture",
                  label: "Export PNG or SVG",
                  onSelect: () => {
                    setShowPictures("picture");
                  },
                  onDismiss: closePictures,
                },
              ]
            : []),
          ...(activity
            ? [
                {
                  id: "activity",
                  label: "Activity",
                  onSelect: activity.open,
                  onDismiss: activity.dismiss,
                },
              ]
            : []),
          {
            id: "board-links",
            label: "Board links",
            onSelect: () => {
              setShowLinks(true);
            },
            onDismiss: () => {
              setShowLinks(false);
            },
          },
          ...(canSaveSessionEditableFile(session)
            ? [
                {
                  id: "export-native",
                  label: "Save editable file",
                  onSelect: () => {
                    setExportError("");
                    void saveSessionEditableFile(session)
                      .then((result) => {
                        if (!result.ok) setExportError(result.problem.message);
                      })
                      .catch((error: unknown) => {
                        setExportError(
                          error instanceof Error
                            ? error.message
                            : "Could not save the editable file",
                        );
                      });
                  },
                },
              ]
            : []),
        ]}
      />
      {showPictures && canExportBoardPicture(session) && (
        <div
          data-blanco-occupied="panel"
          className="demo-header-file-panel"
          data-blanco-header-tools=""
        >
          <BoardFiles
            preferences={exportPreferences}
            source={session}
            desktop={{
              action: showPictures,
              close: closePictures,
              restoreFocus: () => {
                (moreTrigger.current ?? phoneMore())?.focus({ preventScroll: true });
              },
            }}
          />
        </div>
      )}
      <div
        data-blanco-header-tools=""
        data-blanco-occupied="panel"
        className="demo-board-links"
        hidden={!showLinks}
      >
        {showLinks && (
          <section
            ref={linkPanel}
            aria-label="Board links"
            data-blanco-header-tools=""
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              closeLinks();
            }}
          >
            {links}
            <button type="button" onClick={closeLinks}>
              Close board links
            </button>
          </section>
        )}
      </div>
      {exportError && (
        <p className="demo-header-notice" role="alert">
          {exportError}
        </p>
      )}
    </>
  );
}

function ActiveRoom({
  url,
  route,
  room,
  plugins,
  session,
  example,
}: {
  readonly url: URL;
  readonly route: ReturnType<typeof sharedRoute>;
  readonly room: string;
  readonly plugins: readonly Plugin[];
  readonly session: SharedClientSession;
  readonly example: ExampleView;
}): ReactNode {
  const gridPreferences = useMemo(
    () => createSharedGrid(route.origin, room, route.identity),
    [route.origin, room, route.identity],
  );
  const subscribeStatus = useCallback(
    (listener: () => void) => session.subscribeStatus(listener),
    [session],
  );
  const status = useSyncExternalStore(subscribeStatus, () => session.status());
  const message = useBoardReloadMessage(status.kind !== "closed");
  const outbox = useSyncExternalStore(subscribeStatus, () => session.outboxStatus());
  const role = useSyncExternalStore(subscribeStatus, () => session.role);
  const [showShare, setShowShare] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [showLinks, setShowLinks] = useState(false);
  const moreTrigger = useRef<HTMLButtonElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const openVersions = (): void => {
    setShowVersions(true);
  };
  const phoneMore = () =>
    surface.current
      ?.closest("[data-blanco-board]")
      ?.querySelector<HTMLButtonElement>("[data-blanco-phone-more]");
  const closeVersions = (): void => {
    setShowVersions(false);
    (moreTrigger.current ?? phoneMore())?.focus({ preventScroll: true });
  };
  if (status.kind === "closed") {
    return (
      <main className="demo-shared-launch">
        <p role="alert">Your access changed. Ask the board owner if you still need access.</p>
        {message && <p role="alert">{message}</p>}
        <a href={url.pathname}>Your boards</a>
      </main>
    );
  }
  const links = (
    <nav aria-label="Shared board links">
      <a href={url.pathname}>Your boards</a>
      <a href={sharedLink(url, "ian", room)}>Open as Ian</a>
      <a href={sharedLink(url, "yuki", room)}>Open as Yuki</a>
      <a href={sharedLink(url, "viewer", room)}>Open as viewer</a>
      <a href={sharedLink(url, "commenter", room)}>Open as commenter</a>
    </nav>
  );
  return (
    <>
      <BoardProvider
        assertiveNotice={message}
        session={session}
        plugins={plugins}
        selectTool="core.select"
        gridPreferences={gridPreferences}
      >
        <BoardCamera
          shared
          storageKey={JSON.stringify(["shared", route.origin, room, route.identity])}
        />
        <ActivityHost session={session} moreTrigger={moreTrigger}>
          <SharedComments session={session} actorId={route.identity}>
            <div ref={surface}>
              <SharedHeader
                home={url.pathname}
                links={links}
                moreTrigger={moreTrigger}
                pending={outbox.pending}
                session={session}
                openShare={() => {
                  setShowShare(true);
                }}
                dismissShare={() => {
                  setShowShare(false);
                }}
                openVersions={openVersions}
                dismissVersions={() => {
                  setShowVersions(false);
                }}
                phoneMore={phoneMore}
                showLinks={showLinks}
                setShowLinks={setShowLinks}
              />
              <div className="demo-header-notices">
                <RestoreNotice session={session} />
                {session.history && <HistoryNotice history={session.history} />}
                {outbox.full && <QueueOverflowNotice session={session} />}
              </div>
            </div>
            <InsertImage shared={session}>
              {(open) => (
                <ExampleContents
                  example={example}
                  primary
                  showKanbanCanvas
                  insertImage={open}
                  moreActions={<MobileCommentsAction />}
                />
              )}
            </InsertImage>
            <UnavailableImages session={session} />
            {showVersions && (
              <VersionsPanel
                session={session}
                role={role}
                status={status}
                onClose={closeVersions}
              />
            )}
          </SharedComments>
        </ActivityHost>
        {showShare && (
          <ShareDialog
            key={role}
            url={url}
            route={route}
            room={room}
            role={role}
            onClose={() => {
              setShowShare(false);
            }}
          />
        )}
      </BoardProvider>
    </>
  );
}

export function SharedBoard({
  url,
  joining,
  rules,
  plugins,
}: {
  readonly url: URL;
  readonly joining: boolean;
  readonly rules: Rules;
  readonly plugins: readonly Plugin[];
}): ReactNode {
  try {
    const route = sharedRoute(url);
    return (
      <div className="demo-shared" style={layout}>
        {joining ? (
          <InviteJoin url={url} route={route} />
        ) : route.room ? (
          <Room url={url} route={route} room={route.room} rules={rules} plugins={plugins} />
        ) : (
          <Launch url={url} route={route} />
        )}
      </div>
    );
  } catch (error) {
    return (
      <main className="demo-shared-launch" style={layout}>
        <p role="alert">{error instanceof Error ? error.message : "Invalid shared board link"}</p>
        <a href={url.pathname}>Your boards</a>
      </main>
    );
  }
}
