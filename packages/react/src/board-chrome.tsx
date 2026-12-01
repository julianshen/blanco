import type { ChangeAttributionStore } from "./change-attribution";
import type { ViewPresence } from "./presence";
import { PresenceAvatars } from "./presence-ui";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from "react";
import type { CommandSource, Editor } from "@blanco/editor";
import type { Problem, Role } from "@blanco/model";
import type { SessionStatus, Settlement } from "@blanco/session";
import { useAvailabilitySnapshot } from "./availability";
import { activeShortcut, isTextInput } from "./board-shortcuts";
import {
  actionCommand,
  BOARD_SHORTCUT_IDS,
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
  SearchTrigger,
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

function historyFeedback(action: "undo" | "redo", settlement: Settlement): string {
  if (settlement.outcome === "applied") return "";
  const skipped = settlement.skipped
    .map(({ field, reason }) => `${field === "pose" ? "Position" : field} · ${reason}`)
    .join("; ");
  const outcome =
    settlement.outcome === "noop"
      ? action === "undo"
        ? "Nothing was undone."
        : "Nothing was redone."
      : action === "undo"
        ? "Part of the change was undone."
        : "Part of the change was redone.";
  return skipped ? `${outcome} ${skipped}` : outcome;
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
      if (status.kind !== "read-only") setFeedback("Your access changed");
    }
    wasWritable.current = writable;
  }, [editor, phone, phoneLayout, selectTool, status.kind, writable]);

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
        </style>
        <SearchContext.Provider value={search}>
          <SectionsContext.Provider value={sections}>
            {children}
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

function saveLabel(status: SessionStatus, problem: Problem | null): string {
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
      return status.pending ? `Pending sync · ${String(status.pending)} changes` : "Synced";
    case "offline":
      return `Offline · Pending sync · ${String(status.pending)} changes`;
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

/** Desktop board identity and observable session save state. [product p7, p10, hard rule 8] */
export function Header({
  className,
  leading,
}: {
  readonly className?: string;
  readonly leading?: ReactNode;
}): ReactNode {
  const sections = useSections();
  const { editor, status, role, problem } = useChrome();
  const session = editor.session;
  const title = useSyncExternalStore(
    useCallback((listener) => session.subscribe(listener), [session]),
    () => session.snapshot().scene.title,
  );
  const label = saveLabel(status, problem);
  const shared =
    status.kind === "online" || status.kind === "offline" || session.exportPolicy !== undefined;
  return (
    <header className={["blanco-header", className].filter(Boolean).join(" ")}>
      {leading}
      <span className="blanco-brand">Blanco</span>
      <h1>{title || "Untitled board"}</h1>
      <SearchTrigger disabled={sections.mode !== "closed"} />
      <span>{shared ? "Shared document" : "Local document"}</span>
      {role === "commenter" && <span className="blanco-role">Comment only</span>}
      {role === "viewer" && label !== "View only" && <span className="blanco-role">View only</span>}
      <output
        aria-label="Save state"
        className="blanco-save"
        data-state={
          label === "Saved locally" || label === "Synced"
            ? "confirmed"
            : label === "Local storage full"
              ? "error"
              : status.kind === "offline" ||
                  status.kind === "read-only" ||
                  label === "This tab only"
                ? "warning"
                : "pending"
        }
      >
        {label}
      </output>
      <PresenceAvatars />
    </header>
  );
}

interface ToolButtonProps {
  readonly name: string;
  readonly icon: string;
  readonly reason?: string | undefined;
  readonly shortcut?: ReturnType<typeof activeShortcut>;
  readonly pressed?: boolean | undefined;
  readonly buttonRef?: Ref<HTMLButtonElement> | undefined;
  readonly onClick: () => void;
}

function ToolButton({
  name,
  icon,
  reason,
  shortcut,
  pressed,
  buttonRef,
  onClick,
}: ToolButtonProps): ReactNode {
  const tooltip = useId();
  return (
    <div className="blanco-tool">
      <button
        type="button"
        aria-label={name}
        ref={buttonRef}
        aria-describedby={tooltip}
        aria-keyshortcuts={shortcut?.aria}
        aria-disabled={reason === undefined ? undefined : true}
        aria-pressed={pressed}
        onClick={() => {
          if (reason === undefined) onClick();
        }}
      >
        <span aria-hidden="true">{icon}</span>
      </button>
      <span className="blanco-tooltip" role="tooltip" id={tooltip}>
        {name}
        {shortcut ? ` · ${shortcut.text}` : ""}
        {reason ? ` · ${reason}` : ""}
      </span>
    </div>
  );
}

/** Desktop rail. Every action routes to the same command path as its shortcut. [R-16, Q-02] */
export function Toolbar(props: PhoneToolbarProps): ReactNode {
  return usePhoneLayout() ? <PhoneToolbar {...props} /> : <DesktopToolbar {...props} />;
}

function DesktopToolbar({ className }: { readonly className?: string }): ReactNode {
  const chrome = useChrome();
  const { editor, writable, selectTool, shortcuts, run, problem, feedback } = chrome;
  const [shapeOpen, setShapeOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const firstShape = useRef<HTMLButtonElement>(null);
  const popup = useId();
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
  useEffect(() => {
    if (shapeOpen) firstShape.current?.focus();
  }, [shapeOpen]);
  const closeShapes = (): void => {
    setShapeOpen(false);
    trigger.current?.focus();
  };
  return (
    <div className={["blanco-rail", className].filter(Boolean).join(" ")}>
      <div role="toolbar" aria-label="Board tools" aria-orientation="vertical">
        {snapshot?.actions.map(({ action, current }) => {
          const tool = tools[action];
          const reason = current?.available === false ? current.reason : undefined;
          if (action === "shape")
            return (
              <div
                className="blanco-tool"
                key={action}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setShapeOpen(false);
                }}
              >
                <button
                  type="button"
                  ref={trigger}
                  aria-label="Shapes"
                  aria-expanded={shapeOpen}
                  aria-controls={shapeOpen ? popup : undefined}
                  onClick={() => {
                    setShapeOpen(!shapeOpen);
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setShapeOpen(true);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                      event.preventDefault();
                      setShapeOpen(true);
                    }
                  }}
                >
                  <span aria-hidden="true">{tool.icon}</span>
                </button>
                <span className="blanco-tooltip" role="tooltip">
                  Shapes
                </span>
                {shapeOpen && (
                  <div
                    className="blanco-shapes"
                    id={popup}
                    role="group"
                    aria-label="Shape choices"
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        closeShapes();
                      }
                    }}
                  >
                    {snapshot.shapes.map(({ type, name, available }, i) => (
                      <ToolButton
                        key={type}
                        name={name}
                        icon={name}
                        buttonRef={i === 0 ? firstShape : undefined}
                        reason={available.available ? undefined : available.reason}
                        onClick={() => {
                          run("shape", "toolbar", type);
                          closeShapes();
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          const pressed =
            action === "select"
              ? selected === selectTool
              : action === "pan" || action === "text" || action === "connector"
                ? selected === BOARD_SHORTCUT_IDS[action]
                : undefined;
          return (
            <ToolButton
              key={action}
              name={tool.name}
              icon={tool.icon}
              reason={reason}
              shortcut={activeShortcut(action, shortcuts)}
              pressed={pressed}
              onClick={() => {
                run(action, "toolbar");
              }}
            />
          );
        })}
      </div>
      <div className="blanco-feedback" aria-live="polite">
        {feedback || (problem?.code === "QUOTA" ? "" : problem?.message)}
      </div>
    </div>
  );
}
