import {
  newId,
  type CommentDescription,
  type HttpBodies,
  type Id,
  type JsonValue,
  type Problem,
  type ThreadAnchor,
  type ThreadDescription,
} from "@blanco/model";
import { Board } from "@blanco/react";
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
  type CSSProperties,
  type ReactNode,
} from "react";
import { demoIdentities, isDemoIdentity } from "./shared-server-api";
import "./shared-comments.css";

type Panel =
  | { readonly kind: "list" }
  | { readonly kind: "new"; readonly target: ThreadAnchor }
  | { readonly kind: "thread"; readonly id: Id };
type Write = "createThread" | "setThreadState" | "createComment" | "editComment" | "deleteComment";
interface Request {
  readonly threadId?: Id;
  readonly commentId?: Id;
  readonly body?: JsonValue;
}
type WriteResult =
  | { readonly ok: true; readonly value: JsonValue }
  | { readonly ok: false; readonly problem: Problem };

interface Discussion {
  readonly actorId: Id;
  readonly canWrite: boolean;
  readonly canModerate: boolean;
  readonly threads: readonly ThreadDescription[];
  readonly picking: boolean;
  readonly startPicking: () => void;
  readonly cancelPicking: () => void;
  readonly place: (anchor: ThreadAnchor) => void;
  readonly open: (id: Id) => void;
  readonly panelOpen: boolean;
  readonly toggleList: () => void;
  readonly write: (operation: Write, request: Request, key: string) => Promise<WriteResult>;
}

const DiscussionContext = createContext<Discussion | null>(null);

export function useDiscussion(): Discussion | null {
  return useContext(DiscussionContext);
}

function anchorInput(anchor: ThreadAnchor): JsonValue {
  return anchor.kind === "point"
    ? { kind: anchor.kind, at: { x: anchor.at.x, y: anchor.at.y } }
    : { ...anchor };
}

function person(id: Id): string {
  return isDemoIdentity(id) ? demoIdentities[id] : id;
}

export function SharedComments({
  session,
  actorId,
  children,
}: {
  readonly session: SharedClientSession;
  readonly actorId: Id;
  readonly children: ReactNode;
}): ReactNode {
  const beforePanel = Board.usePanel();
  const enabled = session.capabilities.includes("comments");
  const canWrite = session.role !== "viewer";
  const canModerate = session.role === "owner" || session.role === "editor";
  const [threads, setThreads] = useState<readonly ThreadDescription[]>([]);
  const [picking, setPicking] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [loadIssue, setLoadIssue] = useState("");
  const refresh = useRef<() => void>(() => undefined);
  const focusReturn = useRef<HTMLElement | null>(null);
  const board = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const lifetime = new AbortController();
    const active = (): boolean => !lifetime.signal.aborted;
    let outstanding = false;
    let requested = 0;
    let applied = 0;
    const requestedSince = (version: number): boolean => requested !== version;
    const drain = async (): Promise<void> => {
      outstanding = true;
      try {
        while (active() && requestedSince(applied)) {
          applied = requested;
          const result = await session.resources.call("listThreads", null);
          if (!active() || requestedSince(applied)) continue;
          if (result.ok) {
            setThreads((result.value as unknown as HttpBodies["listThreadsResponse"]).threads);
            setLoadIssue("");
          } else {
            setLoadIssue(result.problem.message);
          }
        }
      } finally {
        outstanding = false;
      }
    };
    const schedule = (): void => {
      requested++;
      if (!outstanding) void drain();
    };
    refresh.current = schedule;
    const unsubscribe = session.resources.subscribe((kind) => {
      if (kind === "thread" || kind === "comment" || kind === "*") schedule();
    });
    schedule();
    return () => {
      lifetime.abort();
      refresh.current = () => undefined;
      unsubscribe();
    };
  }, [enabled, session]);

  useEffect(() => {
    if (canWrite && enabled) return;
    const reset = (): void => {
      setPicking(false);
      setPanel((prior) => (prior?.kind === "new" ? null : prior));
    };
    reset();
  }, [canWrite, enabled]);

  const rememberFocus = (): void => {
    const element = document.activeElement;
    if (element instanceof HTMLElement) focusReturn.current = element;
  };

  const close = (): void => {
    setPanel(null);
    const element = focusReturn.current;
    requestAnimationFrame(() => {
      if (element?.isConnected) element.focus({ preventScroll: true });
      else
        board.current
          ?.querySelector<HTMLElement>(
            '[data-blanco-phone-more], .blanco-header button[aria-label="Comments"]',
          )
          ?.focus({ preventScroll: true });
    });
  };

  const write = useCallback(
    async (operation: Write, request: Request, key: string): Promise<WriteResult> => {
      const result = await session.resources.call(operation, { ...request, key });
      if (result.ok) refresh.current();
      return result;
    },
    [session],
  );

  const openDiscussion = () => {
    beforePanel("comments", () => {
      setPicking(false);
      setPanel(null);
    });
  };
  const context: Discussion | null = enabled
    ? {
        actorId,
        canWrite,
        canModerate,
        threads,
        picking: picking && canWrite,
        startPicking: () => {
          if (!canWrite) return;
          rememberFocus();
          setPanel(null);
          setPicking(true);
        },
        cancelPicking: () => {
          setPicking(false);
          const element = focusReturn.current;
          if (element?.isConnected) element.focus({ preventScroll: true });
        },
        place: (anchor) => {
          if (!canWrite) return;
          openDiscussion();
          setPicking(false);
          setPanel({ kind: "new", target: anchor });
        },
        open: (id) => {
          openDiscussion();
          rememberFocus();
          setPicking(false);
          setPanel({ kind: "thread", id });
        },
        panelOpen: panel !== null,
        toggleList: () => {
          if (panel) close();
          else {
            openDiscussion();
            rememberFocus();
            setPicking(false);
            setPanel({ kind: "list" });
          }
        },
        write,
      }
    : null;

  return (
    <DiscussionContext.Provider value={context}>
      <div className="demo-comment-host" ref={board}>
        {children}
        {context?.picking && (
          <div className="demo-comment-instructions">
            <span role="status">Choose a point or object to place a comment.</span>
            <button type="button" onClick={context.cancelPicking}>
              Cancel
            </button>
          </div>
        )}
        {context && panel && (
          <CommentPanel
            key={panel.kind === "thread" ? panel.id : panel.kind}
            panel={panel}
            discussion={context}
            loadIssue={loadIssue}
            onReload={() => {
              refresh.current();
            }}
            close={close}
            list={() => {
              setPanel({ kind: "list" });
            }}
            created={(thread) => {
              setThreads((prior) =>
                prior.some(({ id }) => id === thread.id) ? prior : [...prior, thread],
              );
              setPanel({ kind: "thread", id: thread.id });
            }}
          />
        )}
      </div>
    </DiscussionContext.Provider>
  );
}

export function MobileCommentsAction(): ReactNode {
  const discussion = useDiscussion();
  if (!discussion) return null;
  return (
    <button
      type="button"
      onClick={(event) => {
        event.currentTarget
          .closest('[role="dialog"]')
          ?.querySelector<HTMLButtonElement>("header button")
          ?.click();
        discussion.toggleList();
      }}
    >
      Comments
    </button>
  );
}

export function MobileCommentAction(): ReactNode {
  const discussion = useDiscussion();
  if (!discussion?.canWrite) return null;
  return (
    <button
      type="button"
      onClick={(event) => {
        // The host action is rendered in the existing More sheet. Use its Back control.
        event.currentTarget
          .closest('[role="dialog"]')
          ?.querySelector<HTMLButtonElement>("header button")
          ?.click();
        discussion.startPicking();
      }}
    >
      Comment
    </button>
  );
}

function useSideWrite(write: Discussion["write"]) {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState("");
  const busy = useRef(false);
  const retry = useRef<{ fingerprint: string; key: string } | undefined>(undefined);
  const clear = (): void => {
    setProblem("");
  };
  const run = async (operation: Write, request: Request): Promise<JsonValue | undefined> => {
    if (busy.current) return undefined;
    const fingerprint = JSON.stringify([operation, request]);
    const key = retry.current?.fingerprint === fingerprint ? retry.current.key : newId();
    retry.current = { fingerprint, key };
    busy.current = true;
    setPending(true);
    clear();
    try {
      const result = await write(operation, request, key);
      if (!result.ok) {
        setProblem(result.problem.message);
        return undefined;
      }
      retry.current = undefined;
      return result.value;
    } finally {
      busy.current = false;
      setPending(false);
    }
  };
  return { pending, problem, clear, run };
}

function CommentForm({
  label,
  submit,
  initial = "",
  pending,
  problem,
  send,
  cancel,
  focus = false,
}: {
  readonly label: string;
  readonly submit: string;
  readonly initial?: string;
  readonly pending: boolean;
  readonly problem: string;
  readonly send: (value: string) => Promise<boolean>;
  readonly cancel?: () => void;
  readonly focus?: boolean;
}): ReactNode {
  const input = useRef<HTMLTextAreaElement>(null);
  const composition = useRef(false);
  const [text, setText] = useState(initial);
  useLayoutEffect(() => {
    if (focus) input.current?.focus({ preventScroll: true });
  }, [focus]);
  return (
    <form
      className="demo-comment-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (composition.current || !text.trim() || pending) return;
        void send(text).then((saved) => {
          if (saved) setText((current) => (current === text ? "" : current));
        });
      }}
    >
      <label>
        {label}
        <textarea
          ref={input}
          value={text}
          data-blanco-pending-text={pending || (text !== "" && text !== initial)}
          rows={2}
          onCompositionStart={() => {
            composition.current = true;
          }}
          onCompositionEnd={() => {
            composition.current = false;
          }}
          onChange={(event) => {
            setText(event.currentTarget.value);
          }}
        />
      </label>
      {problem && <p role="alert">{problem}</p>}
      <div className="demo-comment-actions">
        <button type="submit" disabled={pending || !text.trim()}>
          {submit}
        </button>
        {cancel && (
          <button type="button" disabled={pending} onClick={cancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function CommentItem({
  comment,
  threadId,
  discussion,
}: {
  readonly comment: CommentDescription;
  readonly threadId: Id;
  readonly discussion: Discussion;
}): ReactNode {
  const [mode, setMode] = useState<"view" | "menu" | "edit">("view");
  const action = useSideWrite(discussion.write);
  const owned = discussion.canWrite && discussion.actorId === comment.authorId;
  const name = person(comment.authorId);
  return (
    <li className="demo-comment-item">
      <div className="demo-comment-meta">
        <strong>{name}</strong>
        {comment.editedAt !== null && <span>Edited</span>}
        {owned && mode !== "edit" && (
          <button
            type="button"
            aria-label={`More actions for ${name}`}
            aria-expanded={mode === "menu"}
            onClick={() => {
              setMode(mode === "menu" ? "view" : "menu");
            }}
          >
            More
          </button>
        )}
      </div>
      {owned && mode === "menu" && (
        <div className="demo-comment-actions" role="group" aria-label="Comment actions">
          <button
            type="button"
            onClick={() => {
              action.clear();
              setMode("edit");
            }}
          >
            Edit
          </button>
          <button
            type="button"
            disabled={action.pending}
            onClick={() => {
              void action.run("deleteComment", { threadId, commentId: comment.id });
            }}
          >
            Delete
          </button>
        </div>
      )}
      {owned && mode === "edit" ? (
        <CommentForm
          label="Edit comment"
          submit="Save comment"
          initial={comment.body}
          focus
          pending={action.pending}
          problem={action.problem}
          send={async (body) => {
            const saved = await action.run("editComment", {
              threadId,
              commentId: comment.id,
              body: { body },
            });
            if (saved !== undefined) setMode("view");
            return saved !== undefined;
          }}
          cancel={() => {
            action.clear();
            setMode("view");
          }}
        />
      ) : (
        <>
          <p className="demo-comment-body">{comment.body}</p>
          {action.problem && <p role="alert">{action.problem}</p>}
        </>
      )}
    </li>
  );
}

function useSheetViewport() {
  const [bounds, setBounds] = useState<{ height: number; bottom: number }>();
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const measure = (): void => {
      const height = viewport?.height ?? window.innerHeight;
      const bottom = viewport ? Math.max(0, window.innerHeight - height - viewport.offsetTop) : 0;
      setBounds({ height, bottom });
    };
    measure();
    viewport?.addEventListener("resize", measure);
    viewport?.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    return () => {
      viewport?.removeEventListener("resize", measure);
      viewport?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, []);
  if (!bounds) return undefined;
  return {
    "--comment-visible-height": `${String(bounds.height)}px`,
    "--comment-keyboard": `${String(bounds.bottom)}px`,
  } as CSSProperties;
}

function CommentPanel({
  panel,
  discussion,
  loadIssue,
  onReload,
  close,
  list,
  created,
}: {
  readonly panel: Panel;
  readonly discussion: Discussion;
  readonly loadIssue: string;
  readonly onReload: () => void;
  readonly close: () => void;
  readonly list: () => void;
  readonly created: (thread: ThreadDescription) => void;
}): ReactNode {
  const action = useSideWrite(discussion.write);
  const reply = useSideWrite(discussion.write);
  const heading = useRef<HTMLHeadingElement>(null);
  const style = useSheetViewport();
  const title =
    panel.kind === "list" ? "Comments" : panel.kind === "new" ? "New comment" : "Thread";
  const id = useId();
  useLayoutEffect(() => {
    if (panel.kind !== "new") heading.current?.focus({ preventScroll: true });
  }, [panel.kind]);
  const thread =
    panel.kind === "thread" ? discussion.threads.find((item) => item.id === panel.id) : undefined;
  const canResolve =
    thread !== undefined &&
    discussion.canWrite &&
    (discussion.canModerate || thread.createdBy === discussion.actorId);
  const resolved = thread !== undefined && thread.resolvedAt !== null;
  return (
    <section
      data-blanco-occupied="panel"
      className="demo-comment-panel"
      role="dialog"
      aria-labelledby={id}
      style={style}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.stopPropagation();
          close();
        }
      }}
    >
      <header className="demo-comment-heading">
        {panel.kind === "thread" && (
          <button type="button" aria-label="Back to comments" onClick={list}>
            Back
          </button>
        )}
        <h2 id={id} tabIndex={-1} ref={heading}>
          {title}
        </h2>
        {canResolve && (
          <button
            type="button"
            disabled={action.pending}
            onClick={() => {
              void action.run("setThreadState", {
                threadId: thread.id,
                body: { resolved: !resolved },
              });
            }}
          >
            {resolved ? "Reopen" : "Resolve"}
          </button>
        )}
        <button type="button" aria-label="Close comments" onClick={close}>
          Close
        </button>
      </header>
      {action.problem && panel.kind !== "new" && <p role="alert">{action.problem}</p>}
      {loadIssue && (
        <div className="demo-comment-actions">
          <p role="alert">{loadIssue}</p>
          <button type="button" onClick={onReload}>
            Reload comments
          </button>
        </div>
      )}
      {panel.kind === "list" && (
        <div className="demo-comment-scroll">
          {discussion.threads.length === 0 ? (
            <p>No comments yet.</p>
          ) : (
            <ul className="demo-comment-list">
              {discussion.threads.map((thread) => (
                <li key={thread.id}>
                  <button
                    type="button"
                    onClick={() => {
                      discussion.open(thread.id);
                    }}
                  >
                    {thread.comments[0]?.body ?? "Empty thread"}
                  </button>
                  {thread.targetMissing && <span>Object deleted</span>}
                  {thread.resolvedAt !== null && <span>Resolved</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {panel.kind === "new" && discussion.canWrite && (
        <CommentForm
          label="Comment"
          submit="Post comment"
          focus
          pending={action.pending}
          problem={action.problem}
          cancel={close}
          send={async (body) => {
            const payload = { anchor: anchorInput(panel.target), body };
            const value = await action.run("createThread", { body: payload });
            if (value === undefined) return false;
            created((value as unknown as HttpBodies["threadResponse"]).thread);
            return true;
          }}
        />
      )}
      {thread && (
        <>
          {thread.targetMissing && <p className="demo-comment-missing">Object deleted</p>}
          {resolved && <p className="demo-comment-resolved">Resolved</p>}
          <div className="demo-comment-scroll">
            <ol className="demo-comment-list" aria-label="Thread comments">
              {thread.comments.map((comment) => (
                <CommentItem
                  key={comment.id}
                  comment={comment}
                  threadId={thread.id}
                  discussion={discussion}
                />
              ))}
            </ol>
            {thread.comments.length === 0 && <p>No comments in this thread.</p>}
          </div>
          {discussion.canWrite && (
            <CommentForm
              key={thread.id}
              label="Reply"
              submit="Post reply"
              pending={reply.pending}
              problem={reply.problem}
              send={async (body) =>
                (await reply.run("createComment", { threadId: thread.id, body: { body } })) !==
                undefined
              }
            />
          )}
        </>
      )}
    </section>
  );
}
