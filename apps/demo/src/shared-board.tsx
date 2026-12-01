import type { collectRuleSet, Plugin } from "@blanco/editor";
import type { HttpBodies, Problem } from "@blanco/model";
import { Board, BoardProvider } from "@blanco/react";
import type { Session } from "@blanco/session";
import type { SharedClientSession, SharedHistoryPort } from "@blanco/shared-client";
import { OUTBOX_OVERFLOW_MESSAGE } from "@blanco/shared-client";
import { color, size, type as typography } from "@blanco/theme";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { IdentityChooser, InviteJoin } from "./shared-identity";
import { ShareDialog } from "./shared-share";
import { ExampleContents, exampleView, type ExampleView } from "./example-view";
import { InsertImage } from "./insert-image";
import {
  openSharedBoard,
  sharedApi,
  sharedLink,
  sharedRoute,
  type DemoIdentity,
} from "./shared-server-api";
import { CommentActions, MobileCommentAction, SharedComments } from "./shared-comments";
import { RestoreNotice, VersionsAction, VersionsPanel } from "./shared-versions";
import { ActivityAction, ActivityHost } from "./shared-activity";
import { canSaveSessionEditableFile, saveSessionEditableFile } from "./native-download";
import "./shared-board.css";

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
  "--shared-font": `${String(typography.body.size)}px / ${String(typography.body.lineHeight)} system-ui, sans-serif`,
  "--share-action": color["action.primary"],
  "--share-on-action": color["text.onPrimary"],
  "--share-focus": color["focus.ring"],
  "--share-control-border": color["border.strong"],
  "--share-input-size": `${String(typography["input.phone"].size)}px`,
  "--share-radius": `${String(size.radius.lg)}px`,
  "--share-width": `${String(size["inspector.width"] + size.space["6"] * 4)}px`,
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
            key: crypto.randomUUID(),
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
    <main className="demo-shared-launch">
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
          <input
            value={title}
            required
            maxLength={200}
            disabled={busy}
            onChange={(event) => {
              setTitle(event.currentTarget.value);
            }}
          />
        </label>
        <button type="submit" disabled={busy || !title.trim()}>
          Create shared board
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <a href={url.pathname}>Your boards</a>
    </main>
  );
}

function ConnectionState({
  session,
  status,
}: {
  readonly session: Session;
  readonly status: ReturnType<Session["status"]>;
}): ReactNode {
  let label: string;
  switch (status.kind) {
    case "opening":
      label = "Connecting";
      break;
    case "online":
      label = status.pending ? "Syncing" : "Online";
      break;
    case "offline":
      label = "Offline";
      break;
    case "read-only":
      label = status.reason === "role" ? `Read-only · ${session.role} access` : "Read-only";
      break;
    case "closed":
      label = "Disconnected";
      break;
    case "local":
      return null;
  }
  return <output aria-label="Connection state">{label}</output>;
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
          const reason = session.assets.readProblem(id, "original")?.message;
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
    if (reasons.includes("new-epoch"))
      return "Undo history was cleared when the board was restored";
    if (reasons.includes("expired")) return "Earlier undo history expired";
    return "";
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
        className="demo-share-trigger"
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
  const subscribeStatus = useCallback(
    (listener: () => void) => session.subscribeStatus(listener),
    [session],
  );
  const status = useSyncExternalStore(subscribeStatus, () => session.status());
  const outbox = useSyncExternalStore(subscribeStatus, () => session.outboxStatus());
  const role = useSyncExternalStore(subscribeStatus, () => session.role);
  const [showShare, setShowShare] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const versionsTrigger = useRef<HTMLButtonElement>(null);
  const openVersions = (): void => {
    setShowVersions(true);
  };
  const closeVersions = (): void => {
    setShowVersions(false);
    if (versionsTrigger.current?.getClientRects().length) versionsTrigger.current.focus();
    else
      versionsTrigger.current
        ?.closest("[data-blanco-board]")
        ?.querySelector<HTMLButtonElement>(".blanco-phone-bar button:last-child")
        ?.focus({ preventScroll: true });
  };
  if (status.kind === "closed") {
    return (
      <main className="demo-shared-launch">
        <p role="alert">Your access changed. Ask the board owner if you still need access.</p>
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
      <BoardProvider session={session} plugins={plugins} selectTool="core.select">
        <ActivityHost session={session}>
          <SharedComments session={session} actorId={route.identity}>
            <div className="demo-shared-header">
              <Board.Header pendingTransactions={outbox.pending} />
              <ConnectionState session={session} status={status} />
              <CommentActions />
              <VersionsAction
                onOpen={openVersions}
                buttonRef={versionsTrigger}
                expanded={showVersions}
              />
              <ActivityAction />
              <RestoreNotice session={session} />
              <button
                className="demo-share-trigger"
                type="button"
                onClick={() => {
                  setShowShare(true);
                }}
              >
                Share
              </button>
              <details>
                <summary>Board links</summary>
                {links}
              </details>
              {session.history && <HistoryNotice history={session.history} />}
              {outbox.full && <QueueOverflowNotice session={session} />}
            </div>
            <ExampleContents
              example={example}
              primary
              showKanbanCanvas
              footerActions={<InsertImage shared={session} />}
              moreActions={
                <>
                  <MobileCommentAction />
                  <VersionsAction phone onOpen={openVersions} expanded={showVersions} />
                  <ActivityAction phone />
                </>
              }
            />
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
      </BoardProvider>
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
