import type { ChangeAttributionStore } from "./change-attribution";
import type { ViewPresence } from "./presence";
import { PresenceAvatars } from "./presence-ui";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from "react";
import {
  Diamond,
  Ellipsis,
  MessageCircle,
  Plus,
  Search,
  Hand,
  LogOut,
  Maximize,
  MousePointer2,
  Redo2,
  Circle,
  Square,
  ArrowUpRight,
  StickyNote,
  Type,
  Undo2,
} from "lucide-react";
import { Button, Icon, IconButton, type Glyph } from "./ui/button";
import { Menu, MenuItem } from "./ui/menu";
import { TooltipProvider } from "./ui/tooltip";
import { uiCss } from "./ui/styles";
import type { CommandSource, Editor } from "@blanco/editor";
import type { Problem, Result, Role } from "@blanco/model";
import type { SessionStatus } from "@blanco/session";
import { useAvailabilitySnapshot } from "./availability";
import { activeShortcut, isTextInput } from "./board-shortcuts";
import {
  actionCommand,
  BOARD_SHORTCUT_IDS,
  historyFeedback,
  shapes,
  tools,
  zoomInFactor,
  type Action,
  type ShapeType,
} from "./chrome-actions";
import { DraftsReview } from "./drafts";
import { chromeCss } from "./chrome-styles";
import { PHONE_TOOL, type PhoneInteraction } from "./phone-interaction";
import { usePhoneLayout } from "./phone-layout";
import { phoneCss } from "./phone-styles";
import {
  SearchContext,
  SearchOverlay,
  useSearchState,
  searchKey,
  useSearchController,
} from "./board-search";
import {
  SectionsContext,
  SectionsOverlay,
  useSections,
  useSectionsController,
} from "./board-sections";
import { sectionsCss } from "./sections-styles";
import { searchCss } from "./search-styles";
import { PhoneToolbar, type PhoneToolbarProps } from "./phone-toolbar";

interface Chrome {
  readonly editor: Editor;
  readonly status: SessionStatus;
  readonly writable: boolean;
  readonly role: Role;
  readonly selectTool: string;
  readonly shortcuts: Readonly<Record<string, string>> | undefined;
  readonly problem: Problem | null;
  readonly feedback: string;
  readonly run: (action: Action, source: CommandSource, shape?: ShapeType) => void;
}

const ChromeContext = createContext<Chrome | null>(null);

function useChrome(): Chrome {
  const chrome = useContext(ChromeContext);
  if (!chrome) throw new Error("BoardProvider is missing");
  return chrome;
}

function availability(
  chrome: Pick<Chrome, "editor" | "writable" | "selectTool">,
  action: Action,
  shape: ShapeType,
) {
  if (!chrome.writable && (action === "text" || action === "connector"))
    return { available: false, reason: "Session is read-only" } as const;
  const { id, input } = actionCommand(action, chrome.editor, chrome.selectTool, shape);
  return chrome.editor.availability(id, input);
}

const actionNames = Object.keys(tools) as Action[];

interface BoardRootProps {
  readonly editor: Editor;
  readonly attribution: ChangeAttributionStore;
  readonly presence: ViewPresence | undefined;
  readonly phone: PhoneInteraction;
  readonly role: Role;
  readonly selectTool: string;
  readonly shortcuts: Chrome["shortcuts"];
  readonly onProblem: ((problem: Problem) => void) | undefined;
  readonly children: ReactNode;
}

/** Provider-owned keyboard dispatch and transient command feedback. [product p5, D-05] */
export function BoardRoot({
  editor,
  attribution,
  phone,
  presence,
  role,
  selectTool,
  shortcuts,
  onProblem,
  children,
}: BoardRootProps): ReactNode {
  const phoneLayout = usePhoneLayout();
  const root = useRef<HTMLDivElement>(null);
  const search = useSearchController(editor, root);
  const sections = useSectionsController(editor, root, presence?.stopFollowing);
  const session = editor.session;
  useSyncExternalStore(
    useCallback((listener) => session.subscribeStatus(listener), [session]),
    () => JSON.stringify(session.status()),
  );
  const status = session.status();
  const writable =
    (role === "owner" || role === "editor") &&
    status.kind !== "read-only" &&
    status.kind !== "closed" &&
    status.kind !== "opening";
  const wasWritable = useRef(writable);
  const [accessChanged, setAccessChanged] = useState(false);
  const composing = useRef(false);
  const latest = useRef(0);
  const [feedback, setFeedback] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);

  useEffect(() => {
    if (!phoneLayout) return;
    const previous = editor.view().tool;
    editor.execute("core.tool.set", { tool: PHONE_TOOL }, "host");
    return () => {
      phone.reset();
      editor.execute("core.tool.set", { tool: previous }, "host");
    };
  }, [editor, phone, phoneLayout]);

  useEffect(() => {
    if (wasWritable.current && !writable) {
      if (phoneLayout) phone.reset();
      editor.execute("core.tool.set", { tool: phoneLayout ? PHONE_TOOL : selectTool }, "host");
      if (status.kind !== "read-only" || status.reason === "role") setAccessChanged(true);
    }
    wasWritable.current = writable;
  }, [editor, phone, phoneLayout, selectTool, status, writable]);

  const run = (action: Action, source: CommandSource, chosen: ShapeType = "core.rect"): void => {
    if (!availability({ editor, writable, selectTool }, action, chosen).available) return;
    const { id, input } = actionCommand(action, editor, selectTool, chosen);
    if (action === "escape" && id === "core.group.exit") {
      editor.execute("core.tool.set", { tool: selectTool }, source);
    }
    const result = editor.execute(id, input, source);
    const fail = (failure: Problem): void => {
      setProblem(failure);
      onProblem?.(failure);
    };
    if (!result.ok) {
      latest.current++;
      setFeedback("");
      fail(result.problem);
      return;
    }
    const receipt = result.value.receipt;
    if (!receipt) return;
    const invocation = ++latest.current;
    setFeedback("");
    void receipt.settled.then((settled) => {
      if (invocation !== latest.current) return;
      if (!settled.ok) {
        if (action === "undo" && settled.problem.code === "STALE_EPOCH") {
          setFeedback("That change is from before a restore and can no longer be undone.");
        }
        fail(settled.problem);
      } else {
        setProblem(null);
        if (action === "undo" || action === "redo")
          setFeedback(historyFeedback(action, settled.value));
      }
    });
  };

  return (
    <ChromeContext.Provider
      value={{ editor, status, writable, role, selectTool, shortcuts, feedback, problem, run }}
    >
      <div
        ref={root}
        className="blanco-root"
        data-blanco-board=""
        data-blanco-phone={phoneLayout ? "" : undefined}
        data-blanco-sections={sections.mode}
        onCompositionStart={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest("[data-blanco-board]") === event.currentTarget
          )
            composing.current = true;
        }}
        onCompositionEnd={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest("[data-blanco-board]") === event.currentTarget
          )
            composing.current = false;
        }}
        onBlur={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest("[data-blanco-board]") === event.currentTarget
          )
            composing.current = false;
        }}
        onKeyDownCapture={(event) => {
          if (
            !search.state &&
            event.key === "Escape" &&
            !event.nativeEvent.isComposing &&
            !composing.current &&
            event.target instanceof Element &&
            event.target.closest("[data-blanco-board]") === event.currentTarget &&
            presence?.stopFollowing()
          ) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onKeyDown={(event) => {
          const target = event.target;
          if (
            event.defaultPrevented ||
            event.repeat ||
            event.nativeEvent.isComposing ||
            event.key === "Process" ||
            composing.current ||
            !(target instanceof Element) ||
            target.closest("[data-blanco-board]") !== event.currentTarget ||
            isTextInput(target)
          )
            return;
          if (sections.mode === "present") {
            if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
              event.preventDefault();
              editor.execute(
                "core.sections.present",
                { action: event.key === "ArrowRight" ? "next" : "previous" },
                "keyboard",
              );
            } else if (event.key === "Escape") {
              event.preventDefault();
              sections.close();
            }
            return;
          }
          if (sections.mode === "focused" && event.key === "Escape") {
            event.preventDefault();
            sections.list();
            return;
          }
          if (
            sections.mode === "closed" &&
            event.key === searchKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey &&
            !actionNames.some((action) =>
              activeShortcut(action, shortcuts)?.matches(event.nativeEvent),
            )
          ) {
            event.preventDefault();
            search.open();
            return;
          }
          if (
            !phoneLayout &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            (event.key === "+" || event.key === "-")
          ) {
            event.preventDefault();
            const result = editor.execute(
              "core.view.zoom",
              { factor: event.key === "+" ? zoomInFactor : 1 / zoomInFactor },
              "keyboard",
            );
            if (!result.ok) {
              setProblem(result.problem);
              onProblem?.(result.problem);
            }
            return;
          }
          const action = actionNames.find((action) =>
            activeShortcut(action, shortcuts)?.matches(event.nativeEvent),
          );
          if (phoneLayout && action === "escape") {
            event.preventDefault();
            if (!phone.back()) {
              if (editor.view().groupPath.length) {
                editor.execute("core.group.exit", {}, "keyboard");
              } else {
                phone.mode("select");
              }
            }
            return;
          }
          if (phoneLayout && (action === "select" || action === "pan")) {
            event.preventDefault();
            phone.mode(action);
            return;
          }
          if (phoneLayout && (action === "text" || action === "sticky")) {
            const stage = event.currentTarget.querySelector<HTMLElement>("[data-blanco-stage]");
            event.preventDefault();
            phone.create(action === "text" ? "core.text" : "core.sticky", stage);
            return;
          }
          if (
            action === undefined ||
            !availability({ editor, writable, selectTool }, action, "core.rect").available
          )
            return;
          event.preventDefault();
          run(action, "keyboard");
        }}
      >
        <style>
          {chromeCss}
          {phoneCss}
          {searchCss}
          {sectionsCss}
          {uiCss}
        </style>
        <SearchContext.Provider value={search}>
          <SectionsContext.Provider value={sections}>
            <TooltipProvider>
              {children}
              {accessChanged && (
                <aside className="blanco-access-notice" aria-label="Board access">
                  <span role="alert">Your access changed</span>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setAccessChanged(false);
                    }}
                  >
                    Dismiss
                  </Button>
                </aside>
              )}
            </TooltipProvider>
            {sections.mode !== "closed" && <SectionsOverlay editor={editor} root={root} />}
          </SectionsContext.Provider>
          {search.state && (
            <SearchOverlay editor={editor} root={root} stopFollowing={presence?.stopFollowing} />
          )}
        </SearchContext.Provider>
        {session.drafts && (
          <DraftsReview
            editor={editor}
            attribution={attribution}
            port={session.drafts}
            writable={writable}
            phone={phoneLayout}
          />
        )}
      </div>
    </ChromeContext.Provider>
  );
}

function saveLabel(
  status: SessionStatus,
  problem: Problem | null,
  pendingTransactions?: number,
): string {
  switch (status.kind) {
    case "local":
      if (status.tabOnly) return "This tab only";
      if (problem?.code === "QUOTA") return "Local storage full";
      return status.durable ? "Saved locally" : "Saving…";
    case "opening":
      return "Opening…";
    case "closed":
      return "Closed";
    case "online":
    case "offline": {
      const pending = pendingTransactions ?? status.pending;
      const changes = `Pending sync · ${String(pending)} ${pending === 1 ? "change" : "changes"}`;
      if (status.kind === "offline") return `Offline · ${changes}`;
      if (pending) return changes;
      return status.pending ? "Syncing" : "Synced";
    }
    case "read-only":
      switch (status.reason) {
        case "lease":
          return "Open in another tab";
        case "epoch":
          return "A version was restored";
        case "role":
          return "Your access changed";
        case "version":
          return "View only";
      }
  }
}

interface HeaderMenuEntry {
  readonly label: string;
  readonly onSelect: () => void;
  readonly disabled?: boolean;
}

/** [draft] Board identity and host actions for the board header. */
export interface HeaderProps {
  readonly className?: string;
  readonly leading?: ReactNode;
  readonly title?: string | undefined;
  readonly onRename?: ((title: string) => Promise<Result<void>>) | undefined;
  readonly actions?: ReactNode;
  readonly comments?: { readonly expanded: boolean; readonly onClick: () => void } | undefined;
  readonly moreEntries?: readonly HeaderMenuEntry[];
  readonly moreTriggerRef?: Ref<HTMLButtonElement> | undefined;
  readonly primaryAction?: ReactNode;
  readonly pendingTransactions?: number;
}

function HeaderTitle({
  title,
  rename,
}: {
  readonly title: string;
  readonly rename: HeaderProps["onRename"];
}): ReactNode {
  const [draft, setDraft] = useState<string | null>(null);
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const finish = (): void => {
    returnFocus.current = true;
    setDraft(null);
  };
  useEffect(() => {
    if (draft !== null || !returnFocus.current) return;
    returnFocus.current = false;
    trigger.current?.focus({ preventScroll: true });
  }, [draft]);
  if (rename && draft !== null)
    return (
      <form
        className="blanco-header-title"
        onSubmit={(event) => {
          event.preventDefault();
          const name = draft.trim();
          if (!name || busy) return;
          setBusy(true);
          setIssue("");
          void rename(name)
            .then((result) => {
              if (result.ok) finish();
              else setIssue(result.problem.message);
            })
            .catch((error: unknown) => {
              setIssue(error instanceof Error ? error.message : "Could not rename the board");
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        <input
          autoFocus
          aria-label="Board title"
          aria-invalid={issue ? true : undefined}
          title={issue || undefined}
          maxLength={200}
          readOnly={busy}
          value={draft}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.nativeEvent.isComposing || busy) return;
            event.preventDefault();
            event.stopPropagation();
            setIssue("");
            finish();
          }}
        />
        {issue && (
          <span className="blanco-title-error" role="alert">
            {issue}
          </span>
        )}
      </form>
    );
  return (
    <h1 className="blanco-header-title">
      {rename ? (
        <button
          type="button"
          ref={trigger}
          title={title}
          onClick={() => {
            setDraft(title);
          }}
        >
          {title}
        </button>
      ) : (
        <span title={title}>{title}</span>
      )}
    </h1>
  );
}

/** Board identity and observable save state. [R-27, product p7, p10, hard rule 8] */
export function Header({
  className,
  leading,
  title,
  onRename,
  actions,
  comments,
  moreEntries = [],
  moreTriggerRef,
  primaryAction,
  pendingTransactions,
}: HeaderProps): ReactNode {
  const sections = useSections();
  const search = useSearchState();
  const phone = usePhoneLayout();
  const { editor, status, role, problem, writable } = useChrome();
  const session = editor.session;
  const sceneTitle = useSyncExternalStore(
    useCallback((listener) => session.subscribe(listener), [session]),
    () => session.snapshot().scene.title,
  );
  const label =
    status.kind === "read-only" &&
    status.reason === "role" &&
    (role === "viewer" || role === "commenter")
      ? "Read-only"
      : saveLabel(status, problem, pendingTransactions);
  const shared =
    status.kind === "online" || status.kind === "offline" || session.exportPolicy !== undefined;
  const state =
    label === "Saved locally" || label === "Synced"
      ? "confirmed"
      : label === "Local storage full"
        ? "error"
        : status.kind === "offline" || status.kind === "read-only" || label === "This tab only"
          ? "warning"
          : "pending";
  return (
    <>
      <header
        className={["blanco-header", className].filter(Boolean).join(" ")}
        data-document={shared ? "shared" : "local"}
      >
        <div className="blanco-header-identity">
          {leading ?? (
            <span className="blanco-header-logo" aria-hidden="true">
              b
            </span>
          )}
          <span className="blanco-brand">Blanco</span>
          <HeaderTitle
            title={(title ?? sceneTitle) || "Untitled board"}
            rename={writable ? onRename : undefined}
          />
          <span className="blanco-document-kind">
            {shared ? "Shared document" : "Local document"}
          </span>
          {role === "commenter" && <span className="blanco-role">Comment only</span>}
          {role === "viewer" && label !== "View only" && (
            <span className="blanco-role">View only</span>
          )}
        </div>
        <div className="blanco-header-actions">
          <output aria-label="Save state" className="blanco-save" data-state={state} title={label}>
            <span>{label}</span>
          </output>
          {!phone && <PresenceAvatars />}
          {!phone && (
            <IconButton
              name="Search"
              icon={Search}
              shortcut={searchKey}
              className="blanco-header-search blanco-search-trigger"
              aria-haspopup="dialog"
              aria-expanded={search.state !== null}
              aria-keyshortcuts={searchKey}
              disabled={sections.mode !== "closed"}
              onClick={search.open}
            />
          )}
          {!phone && comments && (
            <IconButton
              name="Comments"
              icon={MessageCircle}
              aria-expanded={comments.expanded}
              onClick={comments.onClick}
            />
          )}
          {!phone && actions}
          {!phone && moreEntries.length > 0 && (
            <Menu
              label="More"
              placement="header"
              trigger={
                <IconButton
                  name="More"
                  icon={Ellipsis}
                  ref={moreTriggerRef}
                  data-blanco-sections-trigger=""
                />
              }
            >
              {moreEntries.map(({ label, onSelect, disabled }) => (
                <MenuItem key={label} disabled={disabled ?? false} onSelect={onSelect}>
                  <Button variant="ghost">{label}</Button>
                </MenuItem>
              ))}
              <MenuItem disabled={search.state !== null} onSelect={sections.open}>
                <Button variant="ghost">Sections</Button>
              </MenuItem>
            </Menu>
          )}
          {primaryAction}
        </div>
      </header>
      {phone && (
        <div className="blanco-phone-presence">
          <PresenceAvatars />
        </div>
      )}
    </>
  );
}

const toolIcons = {
  select: MousePointer2,
  pan: Hand,
  shape: Square,
  sticky: StickyNote,
  text: Type,
  connector: ArrowUpRight,
  escape: LogOut,
  undo: Undo2,
  redo: Redo2,
  fit: Maximize,
} satisfies Record<Action, Glyph>;

const shapeIcons = {
  "core.rect": Square,
  "core.ellipse": Circle,
  "core.diamond": Diamond,
} satisfies Record<ShapeType, Glyph>;

/** Desktop rail. Every action routes to the same command path as its shortcut. [R-16, Q-02] */
type ToolbarProps = PhoneToolbarProps & {
  readonly insertImage?: (() => void) | undefined;
  readonly insertOnly?: boolean;
};

export function Toolbar({ insertImage, insertOnly = false, ...props }: ToolbarProps): ReactNode {
  return usePhoneLayout() ? (
    insertOnly ? null : (
      <PhoneToolbar {...props} />
    )
  ) : (
    <DesktopToolbar {...props} insertImage={insertImage} insertOnly={insertOnly} />
  );
}

function DesktopToolbar({ className, insertImage, insertOnly }: ToolbarProps): ReactNode {
  const chrome = useChrome();
  const { editor, writable, selectTool, shortcuts, run, problem, feedback } = chrome;
  const selected = useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    useCallback(() => editor.view().tool, [editor]),
  );
  const readAvailability = useCallback(() => {
    const context = { editor, writable, selectTool };
    const actions = writable ? actionNames : (["select", "pan"] as const);
    return {
      actions: actions.map((action) => ({
        action,
        current: action === "shape" ? undefined : availability(context, action, "core.rect"),
      })),
      shapes: writable
        ? shapes.map(([type, name]) => ({
            type,
            name,
            available: availability(context, "shape", type),
          }))
        : [],
    };
  }, [editor, selectTool, writable]);
  const snapshot = useAvailabilitySnapshot(editor, readAvailability);
  const insert = writable && insertImage;
  if (insertOnly && !insert) return null;
  const history = (action: Action): boolean =>
    action === "undo" || action === "redo" || action === "fit";
  const controls = (inHistory: boolean) =>
    snapshot?.actions
      .filter(({ action }) => history(action) === inHistory)
      .map(({ action, current }) => {
        const tool = tools[action];
        const reason = current?.available === false ? current.reason : undefined;
        if (action === "shape")
          return (
            <div className="blanco-tool" key={action}>
              <Menu
                label="Shape choices"
                buttonGroup
                trigger={<IconButton name={tool.name} icon={toolIcons.shape} />}
              >
                {snapshot.shapes.map(({ type, name, available }) => (
                  <MenuItem
                    key={type}
                    button
                    disabled={!available.available}
                    onSelect={() => {
                      run("shape", "toolbar", type);
                    }}
                  >
                    <Button
                      variant="ghost"
                      title={available.available ? undefined : available.reason}
                    >
                      <Icon icon={shapeIcons[type]} />
                      {name}
                    </Button>
                  </MenuItem>
                ))}
              </Menu>
            </div>
          );
        const pressed =
          action === "select"
            ? selected === selectTool
            : action === "pan" || action === "text" || action === "connector"
              ? selected === BOARD_SHORTCUT_IDS[action]
              : undefined;
        const shortcut = activeShortcut(action, shortcuts);
        return (
          <div className="blanco-tool" key={action}>
            <IconButton
              name={tool.name}
              icon={toolIcons[action]}
              reason={reason}
              shortcut={shortcut?.text}
              aria-keyshortcuts={shortcut?.aria}
              aria-pressed={pressed}
              onClick={() => {
                run(action, "toolbar");
              }}
            />
          </div>
        );
      });
  return (
    <>
      <div className={["blanco-rail", className].filter(Boolean).join(" ")}>
        <div role="toolbar" aria-label="Board tools" aria-orientation="vertical">
          {!insertOnly && controls(false)}
          {insert && (
            <>
              {!insertOnly && <div className="blanco-rail-divider" role="separator" />}
              <div className="blanco-tool">
                <Menu label="Insert" trigger={<IconButton name="Insert" icon={Plus} />}>
                  <MenuItem onSelect={insert}>
                    <Button variant="ghost">Insert image</Button>
                  </MenuItem>
                </Menu>
              </div>
            </>
          )}
        </div>
        <div className="blanco-feedback" aria-live="polite">
          {feedback || (problem?.code === "QUOTA" ? "" : problem?.message)}
        </div>
      </div>
      {writable && !insertOnly && (
        <div className="blanco-history-tools" role="toolbar" aria-label="History and zoom">
          {controls(true)}
        </div>
      )}
    </>
  );
}
