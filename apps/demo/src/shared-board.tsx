import type { collectRuleSet, Plugin } from "@blanco/editor";
import type { HttpBodies, Problem } from "@blanco/model";
import { Board, BoardProvider } from "@blanco/react";
import type { Session } from "@blanco/session";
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
import {
  openSharedBoard,
  sharedApi,
  sharedLink,
  sharedRoute,
  type DemoIdentity,
} from "./shared-server-api";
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
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState("");
  const [example, setExample] = useState<ExampleView>({ kind: undefined, kanban: undefined });
  useEffect(() => {
    const lifetime = new AbortController();
    let current: Session | undefined;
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
  readonly session: Session;
  readonly example: ExampleView;
}): ReactNode {
  const subscribeStatus = useCallback(
    (listener: () => void) => session.subscribeStatus(listener),
    [session],
  );
  const status = useSyncExternalStore(subscribeStatus, () => session.status());
  const role = useSyncExternalStore(subscribeStatus, () => session.role);
  const [showShare, setShowShare] = useState(false);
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
        <div className="demo-shared-header">
          <Board.Header />
          <ConnectionState session={session} status={status} />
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
        </div>
        <ExampleContents example={example} primary />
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
