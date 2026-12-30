import { lineChoices } from "./line-choices";
import { linePresets, lineToolId, type LinePreset } from "./connector-gesture";
import { shapeIcons } from "./shape-icons";
import { isShapeType, shapes, type ShapeType } from "./shape-choices";
import { MinimapControls, MinimapSwitch } from "./minimap";
import { groupAction } from "./group-action";
import { CanvasMenu, canvasTarget, menuAnchor } from "./canvas-menu";
import { CommandPalette, PaletteContext, PaletteCommands, PaletteSources } from "./command-palette";
import { selectionCommands } from "./palette-commands";
import type { PaletteEntry } from "./palette-ranking";
import { Input } from "./ui/fields";
import { InspectorContext } from "./inspector-state";
import { keyboardStage, useCanvasKeyboard } from "./canvas-keyboard";
import { ShortcutSheet } from "./shortcut-sheet";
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
  Ellipsis,
  Frame,
  Image,
  ListTree,
  MessageCircle,
  Minus,
  Highlighter,
  Eraser,
  Pen,
  Plus,
  Search,
  Hand,
  Maximize,
  MousePointer2,
  Redo2,
  Square,
  ArrowUpRight,
  StickyNote,
  Type,
  Undo2,
  Users,
} from "lucide-react";
import { Button, Icon, IconButton, type Glyph } from "./ui/button";
import { Menu, MenuItem } from "./ui/menu";
import { TooltipProvider } from "./ui/tooltip";
import { uiCss } from "./ui/styles";
import type { CommandSource, Editor } from "@blanco/editor";
import { openObjectLink } from "./object-links";
import {
  isLinkableType,
  parseObjectLink,
  canvasMetrics,
  type Problem,
  type Result,
  type Role,
} from "@blanco/model";
import type { SessionStatus } from "@blanco/session";
import { breakpoint } from "@blanco/theme";
import {
  type GridPreferences,
  defaultGrid,
  applyTransform,
  invertTransform,
  nudgeStep,
} from "@blanco/geometry";
import { nodeTransform } from "./phone-geometry";
import { useAvailabilitySnapshot } from "./availability";
import { PlacementChips } from "./color-picker";
import { useBoardContext } from "./board-provider";
import { MarkerOptions, PenPanel } from "./pen-panel";
import { GridViewMenu } from "./board-grid";
import { useHostPanelVisible } from "./board-dom";
import { fitWorkspace, revealWorkspace, usePanelReveal, workspace } from "./workspace-camera";
import { placeToolId, placeTypeForTool } from "./place-tool";
import {
  copySelectionToClipboard,
  deleteSelection,
  pasteFromClipboard,
  type PastePointer,
} from "./board-clipboard";
import {
  BOARD_KEYMAP,
  selectionKeys,
  commentKey,
  activeShortcut,
  isTextInput,
  matchBoardKey,
} from "./board-shortcuts";
import {
  actionCommand,
  BOARD_SHORTCUT_IDS,
  historyFeedback,
  tools,
  zoomInFactor,
  type Action,
} from "./chrome-actions";
import { DraftsReview } from "./drafts";
import { Notifications, type Notify } from "./notify";
import { chromeCss } from "./chrome-styles";
import { PHONE_TOOL, type PhoneInteraction } from "./phone-interaction";
import { usePhoneLayout } from "./phone-layout";
import { phoneCss } from "./phone-styles";
import {
  isOverlayBlockingSearch,
  SearchContext,
  SearchOverlay,
  searchKey,
  useSearchState,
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

interface SelectionPictureActions {
  readonly export: () => void;
  readonly copy?: ((editor: Editor) => Promise<Problem | undefined>) | undefined;
}
interface Chrome {
  readonly pictureActions: { current: SelectionPictureActions | undefined };
  readonly openPalette: (from?: "header" | "phone") => void;
  readonly setMenuCommands: (entries: readonly HeaderMenuEntry[]) => void;
  readonly openShortcuts: () => void;
  readonly editor: Editor;
  readonly status: SessionStatus;
  readonly writable: boolean;
  readonly role: Role;
  readonly selectTool: string;
  readonly shortcuts: Readonly<Record<string, string>> | undefined;
  readonly problem: Problem | null;
  readonly feedback: string;
  readonly tablet: boolean;
  readonly presence: ViewPresence | undefined;
  readonly beforePanel: (key: string, dismiss?: () => void) => void;
  readonly registerComment: (activate: () => void) => () => void;
  readonly armLine: (preset: LinePreset, source: CommandSource) => void;
  readonly run: (action: Action, source: CommandSource, shape?: ShapeType) => void;
}

const ChromeContext = createContext<Chrome | null>(null);

function useChrome(): Chrome {
  const chrome = useContext(ChromeContext);
  if (!chrome) throw new Error("BoardProvider is missing");
  return chrome;
}

/** Register a host panel before opening it. Its dismiss callback closes without restoring focus.
 * Mark its visible root with data-blanco-occupied="panel" to reserve space and suspend the inspector. */
export function useBoardPanel(): Chrome["beforePanel"] {
  return useChrome().beforePanel;
}

function availability(
  chrome: Pick<Chrome, "editor" | "writable" | "selectTool">,
  action: Action,
  shape: ShapeType,
) {
  if (
    !chrome.writable &&
    ["text", "connector", "pen", "highlighter", "eraser", "sticky", "shape", "section"].includes(
      action,
    )
  )
    return { available: false, reason: "Session is read-only" } as const;
  if (action === "pen" || action === "highlighter") {
    const draw = chrome.editor.availability("core.node.create", { type: "core.freehand" });
    if (!draw.available) return draw;
  }
  const { id, input } = actionCommand(action, chrome.editor, chrome.selectTool, shape);
  return chrome.editor.availability(id, input);
}

const actionNames = Object.keys(tools) as Action[];

const tabletQuery = `(${String(breakpoint.tablet.min)}px <= width < ${String(breakpoint.desktop.min)}px)`;
const tabletMatches = (): boolean =>
  typeof globalThis.matchMedia === "function" && matchMedia(tabletQuery).matches;
function subscribeTablet(listener: () => void): () => void {
  if (typeof globalThis.matchMedia !== "function") return () => undefined;
  const media = matchMedia(tabletQuery);
  media.addEventListener("change", listener);
  return () => {
    media.removeEventListener("change", listener);
  };
}

interface BoardRootProps {
  readonly assertiveNotice: string | null | undefined;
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
  assertiveNotice,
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
  const { objectLinks, penPreferences, keepPlacing, placeNode, subscribeProblem, setGrid } =
    useBoardContext();
  const phoneLayout = usePhoneLayout();
  const tablet = useSyncExternalStore(subscribeTablet, tabletMatches, () => false);
  const root = useRef<HTMLDivElement>(null);
  const lastPointer = useRef<PastePointer | null>(null);
  usePanelReveal(editor, root);
  const hostPanelVisible = useHostPanelVisible(root);
  const comment = useRef<(() => void) | null>(null);
  const keyboard = useCanvasKeyboard(editor, selectTool);
  const inspectorMode = useSyncExternalStore(phone.subscribe, () => phone.read().inspectorMode);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const paletteOpener = useRef<HTMLElement | null>(null);
  const pictureActions = useRef<SelectionPictureActions | undefined>(undefined);
  const [context, setContext] = useState<{
    point: PastePointer;
    stage: HTMLElement;
    object: boolean;
  } | null>(null);
  const [sources] = useState(() => new Map<symbol, readonly PaletteEntry[]>());
  const [menuCommands] = useState(() => {
    let entries = emptyMenuEntries;
    const listeners = new Set<() => void>();
    return {
      read: () => entries,
      set: (next: readonly HeaderMenuEntry[]) => {
        entries = next;
        for (const notify of listeners) notify();
      },
      subscribe(notify: () => void) {
        listeners.add(notify);
        return () => {
          listeners.delete(notify);
        };
      },
    };
  });
  const openPalette = (from?: "header" | "phone"): void => {
    const active = root.current?.ownerDocument.activeElement;
    const trigger = from
      ? root.current?.querySelector<HTMLElement>(
          from === "header" ? "[data-blanco-board-actions]" : "[data-blanco-phone-more]",
        )
      : null;
    paletteOpener.current = trigger ?? (active instanceof HTMLElement ? active : null);
    beforePanel("palette", () => {
      setPaletteOpen(false);
    });
    setPaletteOpen(true);
  };
  const [helpOpen, setHelpOpen] = useState(false);
  const helpOpener = useRef<HTMLElement | null>(null);
  const openShortcuts = (): void => {
    const active = root.current?.ownerDocument.activeElement;
    helpOpener.current = active instanceof HTMLElement ? active : null;
    beforePanel("shortcuts", () => {
      setHelpOpen(false);
    });
    setHelpOpen(true);
  };

  const registerComment = useCallback((activate: () => void) => {
    comment.current = activate;
    return () => {
      if (comment.current === activate) comment.current = null;
    };
  }, []);
  const searchController = useSearchController(editor, root);
  const sectionsController = useSectionsController(editor, root, presence?.stopFollowing);
  const hostPanels = useRef(new Map<string, () => void>());
  const lastPanel = useRef<string | null>(null);
  const wasTablet = useRef(tablet);
  const dismissOtherPanels = (keep: string | null) => {
    if (keep !== "search" && searchController.state) searchController.dismiss?.();
    if (keep !== "sections" && sectionsController.mode !== "closed") sectionsController.dismiss?.();
    for (const [key, dismiss] of hostPanels.current) {
      if (key === keep) continue;
      hostPanels.current.delete(key);
      dismiss();
    }
  };
  const beforePanel = (key: string, dismiss?: () => void) => {
    if (!phoneLayout) dismissOtherPanels(key);
    if (dismiss) hostPanels.current.set(key, dismiss);
    lastPanel.current = key;
  };
  useEffect(() => {
    if (tablet && !wasTablet.current) dismissOtherPanels(lastPanel.current);
    wasTablet.current = tablet;
  });
  const primaryOpen =
    !phoneLayout &&
    (hostPanelVisible ||
      helpOpen ||
      searchController.state?.kind === "query" ||
      sectionsController.mode === "list" ||
      sectionsController.mode === "present");
  const search = {
    ...searchController,
    open(query?: string) {
      if (sectionsController.mode !== "closed") sectionsController.dismiss?.();
      beforePanel("search");
      searchController.open(query);
    },
  };
  const sections = {
    ...sectionsController,
    open(trigger?: HTMLElement) {
      if (sectionsController.mode !== "closed") {
        sectionsController.close();
        return;
      }
      if (searchController.state) searchController.dismiss?.();
      beforePanel("sections");
      sectionsController.open(trigger);
    },
    openObjectList(trigger?: HTMLElement) {
      if (sectionsController.mode !== "closed") {
        sectionsController.close();
        return;
      }
      if (searchController.state) searchController.dismiss?.();
      beforePanel("sections");
      sectionsController.openObjectList(trigger);
    },
  };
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
  useEffect(
    () =>
      subscribeProblem((next) => {
        setProblem(next);
        onProblem?.(next);
      }),
    [subscribeProblem, onProblem],
  );
  const [accessChanged, setAccessChanged] = useState(false);
  const composing = useRef(false);
  const spaceHeld = useRef(false);
  const spacePreviousTool = useRef<string | null>(null);
  const clipboardFallback = useRef<string | null>(null);
  const notifyRef = useRef<Notify>(() => undefined);
  const latest = useRef(0);
  const [feedback, setFeedback] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);

  useEffect(() => {
    const restore = (): void => {
      spaceHeld.current = false;
      const prev = spacePreviousTool.current;
      if (prev === null) return;
      spacePreviousTool.current = null;
      editor.execute("core.tool.set", { tool: prev }, "keyboard");
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        !phoneLayout &&
        event.key === " " &&
        !event.repeat &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !(document.activeElement instanceof Element && isTextInput(document.activeElement))
      ) {
        spaceHeld.current = true;
      }
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.key === " ") restore();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", restore);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", restore);
    };
  }, [editor, phoneLayout]);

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
    if (result.ok && action === "escape" && id === "core.group.exit") {
      editor.execute("core.select.clear", {}, source);
    }
    if (id === "core.node.create" && result.ok && result.value.affected[0])
      revealWorkspace(editor, root.current, result.value.affected[0]);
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
    if (!phoneLayout && source === "toolbar") {
      root.current
        ?.querySelector<HTMLElement>("[data-blanco-stage]")
        ?.focus({ preventScroll: true });
    }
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

  const reportFailure = (failure: Problem): void => {
    setProblem(failure);
    onProblem?.(failure);
  };
  const armLine = (preset: LinePreset, source: CommandSource): void => {
    if (!writable) return;
    if (phoneLayout) phone.armLine(preset);
    else {
      const result = editor.execute("core.tool.set", { tool: lineToolId(preset) }, source);
      if (!result.ok) reportFailure(result.problem);
    }
  };
  const boardAction = (
    label: string,
    key: string,
    available: boolean,
    runAction: () => void,
  ): PaletteEntry => ({
    id: key,
    label,
    available,
    shortcut: BOARD_KEYMAP.find(
      (entry) => entry.id === (key === "zoom-in" || key === "zoom-out" ? "zoom" : key),
    )?.key,
    run: runAction,
  });
  const toggleMinimap = (): void => {
    const grid = editor.view().grid ?? defaultGrid;
    setGrid({ ...grid, minimap: !editor.view().grid?.minimap });
  };
  const selectedLinkNode = () => {
    const ids = editor.view().selection;
    if (ids.length !== 1) return undefined;
    return editor.session
      .snapshot()
      .scene.nodes.find((node) => node.id === ids[0] && isLinkableType(node.type));
  };
  const linkCommands = (): PaletteEntry[] => {
    const node = selectedLinkNode();
    if (!node) return [];
    const rows: PaletteEntry[] = [];
    if (
      writable &&
      editor.availability("core.field.unset", { target: "node", id: node.id, path: ["link"] })
        .available
    )
      rows.push(
        boardAction("Link…", "object-link", true, () => {
          objectLinks.edit(node.id);
        }),
      );
    if (parseObjectLink(node.props["link"]))
      rows.push({
        id: "open-link",
        label: "Open link",
        available: true,
        run: () => {
          openObjectLink(editor, node.id, root.current, (message) => {
            notifyRef.current(message);
          });
        },
      });
    return rows;
  };
  const groupEntries = (): PaletteEntry[] => {
    const action = !phoneLayout && groupAction(editor, writable);
    return action
      ? [
          {
            id: action.id,
            label: action.label,
            available: true,
            shortcut: BOARD_KEYMAP.find((k) => k.id === action.id)?.key,
            run: () => {
              const result = editor.execute(action.id, action.input, "menu");
              if (!result.ok) reportFailure(result.problem);
            },
          },
        ]
      : [];
  };
  const paletteEntries = (): PaletteEntry[] => [
    ...(!phoneLayout ? [boardAction("Minimap", "minimap", true, toggleMinimap)] : []),
    ...Array.from(sources.values()).flat(),
    ...actionNames.map((action) => ({
      id: action,
      label: action === "fit" ? "Fit board" : tools[action].name,
      available: availability({ editor, writable, selectTool }, action, "core.rect").available,
      aliases: action === "sticky" ? ["note", "post it"] : [],
      shortcut: activeShortcut(action, shortcuts)?.text,
      run: () => {
        if (action === "fit" || action === "fitSelection")
          fitWorkspace(editor, root.current, action === "fit" ? "board" : "selection");
        else if (phoneLayout && action === "eraser")
          phone.activatePlugin(BOARD_SHORTCUT_IDS.eraser, tools.eraser.name);
        else if (phoneLayout && action === "highlighter")
          phone.activatePlugin(BOARD_SHORTCUT_IDS.highlighter, tools.highlighter.name);
        else if (
          phoneLayout &&
          ["select", "pan", "sticky", "pen", "connector", "escape"].includes(action)
        )
          phone.mode(
            action === "connector"
              ? "connect"
              : action === "pen"
                ? "pen"
                : action === "pan"
                  ? "pan"
                  : action === "sticky"
                    ? "sticky"
                    : "select",
          );
        else if (phoneLayout && (action === "section" || action === "shape" || action === "text"))
          phone.armPlace(
            action === "section" ? "core.section" : action === "text" ? "core.text" : "core.rect",
          );
        else run(action, "menu");
      },
    })),
    ...(["dots", "lines", "none"] as const).map((mode) => ({
      id: "grid." + mode,
      label: mode === "dots" ? "Dots" : mode === "lines" ? "Lines" : "No grid",
      available: true,
      run: () => {
        setGrid({ ...(editor.view().grid ?? defaultGrid), mode });
      },
    })),
    ...(["snap", "guides"] as const).map((key) => ({
      id: "grid." + key,
      label: key === "snap" ? "Snap to grid" : "Alignment guides",
      available: true,
      run: () => {
        const grid: GridPreferences = editor.view().grid ?? defaultGrid;
        setGrid({ ...grid, [key]: key === "guides" ? grid.guides === false : !grid.snap });
      },
    })),
    {
      id: "keep-placing",
      label: "Keep placing",
      available: writable,
      run: () => {
        keepPlacing.set(!keepPlacing.read());
      },
    },
    ...shapes.map(([type, label]) => ({
      id: type,
      label,
      available: availability({ editor, writable, selectTool }, "shape", type).available,
      run: () => {
        if (phoneLayout) phone.armPlace(type);
        else run("shape", "menu", type);
      },
    })),
    ...linePresets.map((preset) => ({
      id: lineToolId(preset),
      label: lineChoices[preset].label,
      available:
        writable && editor.availability("core.tool.set", { tool: lineToolId(preset) }).available,
      run: () => {
        armLine(preset, "menu");
      },
    })),
    ...penPreferences.presets().map((_, i) => ({
      id: "pen.preset." + String(i + 1),
      label: "Pen: preset " + String(i + 1),
      available:
        writable && availability({ editor, writable, selectTool }, "pen", "core.rect").available,
      run: () => {
        penPreferences.select(i);
        if (phoneLayout) phone.mode("pen");
        else run("pen", "menu");
      },
    })),
    ...linkCommands(),
    ...groupEntries(),
    ...selectionCommands(editor, writable, reportFailure),
    boardAction("Copy", "copy", editor.view().selection.length > 0, () => {
      void copySelectionToClipboard(editor, clipboardFallback);
    }),
    boardAction(
      "Cut",
      "cut",
      writable &&
        editor.view().selection.length > 0 &&
        editor.availability("core.node.delete", { ids: [...editor.view().selection] }).available,
      () => {
        void copySelectionToClipboard(editor, clipboardFallback).then((ok) => {
          if (ok) {
            const result = deleteSelection(editor);
            if (result && !result.ok) reportFailure(result.problem);
          }
        });
      },
    ),
    boardAction("Paste", "paste", writable, () => {
      void pasteFromClipboard(editor, clipboardFallback, reportFailure, { board: root.current });
    }),
    boardAction("Select all", "select-all", true, () => {
      const { scene } = session.snapshot();
      editor.execute(
        "core.select.set",
        { ids: [...scene.nodes, ...scene.edges].map((n) => n.id) },
        "menu",
      );
    }),
    ...(["Zoom in", "Zoom out", "Zoom to 100%"] as const).map((label) =>
      boardAction(
        label,
        label === "Zoom to 100%" ? "zoom-100" : label === "Zoom in" ? "zoom-in" : "zoom-out",
        true,
        () => {
          editor.execute(
            "core.view.zoom",
            {
              factor:
                label === "Zoom in"
                  ? zoomInFactor
                  : label === "Zoom out"
                    ? 1 / zoomInFactor
                    : 1 / editor.view().camera.zoom,
            },
            "menu",
          );
        },
      ),
    ),

    ...menuCommands.read().map((entry) => ({
      id: entry.id,
      label: entry.label,
      available: !entry.disabled,
      run: () => {
        if (entry.onDismiss) beforePanel(entry.label, entry.onDismiss);
        entry.onSelect();
      },
    })),
    {
      id: "shortcuts",
      label: "Keyboard shortcuts",
      available: true,
      run: openShortcuts,
      shortcut: BOARD_KEYMAP.find((k) => k.id === "shortcuts")?.key,
    },
    {
      id: "object-list",
      label: "Object list",
      available: true,
      run: () => {
        sections.openObjectList();
      },
    },
    {
      id: "search",
      label: "Search board",
      available: true,
      run: () => {
        search.open();
      },
      shortcut: BOARD_KEYMAP.find((k) => k.id === "search")?.key,
    },
  ];
  const canvasEntries = (): PaletteEntry[] => {
    if (!context) return [];
    const rows = paletteEntries();
    const picture = pictureActions.current;
    const names = context.object
      ? writable
        ? [
            "Copy",
            "Paste",
            "Duplicate",
            "Copy as PNG",
            "Export selection…",
            "Link…",
            "Open link",
            "Group",
            "Ungroup",
            "Bring to front",
            "Bring forward",
            "Send backward",
            "Send to back",
            "Move to frame…",
            "Lock",
            "Unlock",
            "Delete",
          ]
        : ["Copy", "Export selection…", "Open link"]
      : ["Paste", "Select all", "Fit board"];
    const commands = [...rows];
    if (context.object && picture) {
      if (writable && picture.copy)
        commands.push({
          id: "copy-png",
          label: "Copy as PNG",
          available: true,
          run: () => {
            void picture
              .copy?.(editor)
              .catch((): Problem => ({
                code: "UNAVAILABLE",
                requestId: "export",
                retryable: true,
                message: "Could not render the selection as PNG.",
              }))
              .then((problem) => {
                if (problem) {
                  notifyRef.current(problem.message, { priority: "assertive" });
                  reportFailure(problem);
                }
              });
          },
        });
      commands.push({
        id: "export-selection",
        label: "Export selection…",
        available: true,
        run: picture.export,
      });
    }
    const entries = names.flatMap((name) => commands.filter((row) => row.label === name));
    if (!context.object)
      entries.push(boardAction("Command palette…", "palette", true, openPalette));
    return entries.map((entry) =>
      entry.label === "Paste"
        ? {
            ...entry,
            run: () => {
              void pasteFromClipboard(editor, clipboardFallback, reportFailure, {
                pointer: context.point,
                board: root.current,
              });
            },
          }
        : entry,
    );
  };
  return (
    <ChromeContext.Provider
      value={{
        armLine,
        openShortcuts,
        openPalette,
        setMenuCommands: menuCommands.set,
        pictureActions,
        editor,
        status,
        writable,
        role,
        selectTool,
        shortcuts,
        feedback,
        problem,
        run,
        tablet,
        presence,
        beforePanel,
        registerComment,
      }}
    >
      <div
        ref={root}
        className="blanco-root"
        data-blanco-board=""
        data-blanco-phone={phoneLayout ? "" : undefined}
        data-blanco-tablet={tablet ? "" : undefined}
        data-blanco-sections={sections.mode}
        onContextMenu={(event) => {
          const target = event.target;
          if (phoneLayout || !(target instanceof Element) || isTextInput(target)) return;
          const stage = target.closest<HTMLElement>("[data-blanco-stage]");
          if (!stage) return;
          event.preventDefault();
          const point = { x: event.clientX, y: event.clientY };
          const id = canvasTarget(editor, stage, point);
          if (!id || !editor.view().selection.includes(id))
            editor.execute("core.select.set", { ids: id ? [id] : [] }, "menu");
          setContext({ stage, point, object: id !== undefined });
        }}
        onPointerMoveCapture={(event) => {
          lastPointer.current =
            event.target instanceof Element && event.target.closest("[data-blanco-stage]") !== null
              ? { x: event.clientX, y: event.clientY }
              : null;
        }}
        onPointerLeave={() => {
          lastPointer.current = null;
        }}
        onPointerDownCapture={(event) => {
          keyboard.clear();
          if (
            event.target instanceof Element &&
            event.target.closest("[data-blanco-stage]") !== null
          )
            lastPointer.current = { x: event.clientX, y: event.clientY };
          if (
            !phoneLayout &&
            spaceHeld.current &&
            event.target instanceof Element &&
            event.target.closest("[data-blanco-stage]") !== null &&
            spacePreviousTool.current === null
          ) {
            const currentTool = editor.view().tool;
            if (currentTool !== BOARD_SHORTCUT_IDS.pan) {
              spacePreviousTool.current = currentTool;
              editor.execute("core.tool.set", { tool: BOARD_SHORTCUT_IDS.pan }, "keyboard");
            }
          }
        }}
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
          if (search.state?.kind === "result") {
            if (isOverlayBlockingSearch(target)) {
              return;
            }
            if (event.key === "Escape") {
              event.preventDefault();
              search.finish();
              root.current?.querySelector<HTMLElement>("[data-blanco-stage]")?.focus({
                preventScroll: true,
              });
              return;
            }
            if (
              event.key === "Enter" &&
              !event.ctrlKey &&
              !event.metaKey &&
              !event.altKey &&
              (target === event.currentTarget || target.matches("[data-blanco-stage]")) &&
              !target.closest(
                "button, a, input, textarea, select, [role='button'], [role='menuitem'], [role='option'], [role='switch'], [role='dialog']",
              )
            ) {
              event.preventDefault();
              search.step?.(event.shiftKey ? -1 : 1);
              return;
            }
          }
          if (sections.mode === "focused" && event.key === "Escape") {
            event.preventDefault();
            sections.list();
            return;
          }
          if (
            event.key === "ContextMenu" ||
            (event.key === "F10" &&
              event.shiftKey &&
              !event.altKey &&
              !event.ctrlKey &&
              !event.metaKey)
          ) {
            const stage = keyboardStage(target);
            if (stage) {
              event.preventDefault();
              setContext({
                stage,
                point: menuAnchor(editor, stage),
                object: editor.view().selection.length > 0,
              });
              return;
            }
          }
          const boardKey = matchBoardKey(event, phoneLayout);
          if (boardKey?.id === "core.group.create" || boardKey?.id === "core.group.dissolve") {
            if (isOverlayBlockingSearch(target)) return;
            const action = groupAction(editor, writable);
            if (action?.id === boardKey.id) {
              event.preventDefault();
              const result = editor.execute(action.id, action.input, "keyboard");
              if (!result.ok) reportFailure(result.problem);
            }
            return;
          }
          if (
            boardKey &&
            keyboardStage(target) &&
            selectionKeys.some(([key]) => key === boardKey.id)
          ) {
            event.preventDefault();
            const ids = [...editor.view().selection],
              direction = boardKey.id;
            const command =
              direction === "grow" || direction === "shrink"
                ? "core.node.stepSize"
                : "core.arrange.order";
            if (writable && editor.availability(command, { ids, direction }).available) {
              const result = editor.execute(command, { ids, direction }, "keyboard");
              if (!result.ok) reportFailure(result.problem);
            }
            return;
          }
          if (boardKey?.id === "minimap" && !isOverlayBlockingSearch(target)) {
            event.preventDefault();
            if (target.closest(".blanco-minimap"))
              root.current
                ?.querySelector<HTMLElement>("[data-blanco-stage]")
                ?.focus({ preventScroll: true });
            toggleMinimap();
            return;
          }
          if (boardKey?.id === "object-link" && !isOverlayBlockingSearch(target)) {
            const command = linkCommands().find((entry) => entry.label === "Link…");
            if (command) {
              event.preventDefault();
              command.run?.();
            }
            return;
          }
          if (boardKey?.id === "palette") {
            if (isOverlayBlockingSearch(target)) return;
            event.preventDefault();
            openPalette();
            return;
          }
          if (boardKey?.id === "shortcuts") {
            event.preventDefault();
            openShortcuts();
            return;
          }
          if (
            writable &&
            event.key === "Enter" &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey &&
            !target.closest(
              "button, a, input, textarea, select, [role='button'], [role='menuitem'], [role='option'], [role='switch'], [role='dialog']",
            )
          ) {
            const phoneState = phoneLayout ? phone.read() : null;
            const activePlaceType = phoneState
              ? phoneState.mode === "sticky"
                ? "core.sticky"
                : phoneState.mode === "place"
                  ? phoneState.placeType
                  : null
              : placeTypeForTool(editor.view().tool);
            if (activePlaceType !== null) {
              event.preventDefault();
              const scene = editor.session.snapshot().scene;
              const view = editor.view();
              const activeGroup = view.groupPath.at(-1) ?? null;
              const pose = editor.shape(activePlaceType)?.defaults().pose ?? { w: 160, h: 160 };
              const area = workspace(root.current, true);
              const viewport = editor.viewport() ?? { width: 0, height: 0 };
              const centre = area
                ? {
                    x: (area.right / 2 - view.camera.offsetX) / view.camera.zoom,
                    y: ((area.top + area.bottom) / 2 - view.camera.offsetY) / view.camera.zoom,
                  }
                : {
                    x: (viewport.width / 2 - view.camera.offsetX) / view.camera.zoom,
                    y: (viewport.height / 2 - view.camera.offsetY) / view.camera.zoom,
                  };
              const inverse = activeGroup
                ? invertTransform(nodeTransform(scene.nodes, activeGroup))
                : null;
              const localCentre = inverse?.ok ? applyTransform(inverse.value, centre) : centre;
              const created = placeNode(
                activePlaceType,
                { x: localCentre.x - pose.w / 2, y: localCentre.y - pose.h / 2 },
                false,
                "keyboard",
                "local",
                phoneLayout ? "sheet" : "canvas",
              );
              if (created.ok && created.value.affected[0]) {
                if (phoneLayout) {
                  if (!(activePlaceType === "core.sticky" && keepPlacing.read())) {
                    phone.mode("select");
                  }
                  if (editor.view().tool !== PHONE_TOOL) {
                    editor.execute("core.tool.set", { tool: PHONE_TOOL }, "host");
                  }
                  phone.inspect(created.value.affected[0], true, true);
                } else revealWorkspace(editor, root.current, created.value.affected[0]);
              }
              return;
            }
          }
          if (!phoneLayout && keyboard.handle(event, target, writable)) return;
          const stage = keyboardStage(target);
          const onStage = stage !== null;
          if (
            !phoneLayout &&
            onStage &&
            event.key === " " &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey
          ) {
            event.preventDefault();
            if (spacePreviousTool.current === null) {
              const currentTool = editor.view().tool;
              if (currentTool !== BOARD_SHORTCUT_IDS.pan) {
                spacePreviousTool.current = currentTool;
                editor.execute("core.tool.set", { tool: BOARD_SHORTCUT_IDS.pan }, "keyboard");
              }
            }
            return;
          }
          if (
            writable &&
            onStage &&
            (event.key === "Delete" || event.key === "Backspace") &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey
          ) {
            const result = deleteSelection(editor);
            if (!result) return;
            event.preventDefault();
            if (!result.ok) {
              notifyRef.current(result.problem.message, {
                priority: "assertive",
                valid: () => false,
                subscribe: (onChange) => {
                  const stopView = editor.subscribeView(onChange);
                  const stopScene = editor.session.subscribe(onChange);
                  return () => {
                    stopView();
                    stopScene();
                  };
                },
              });
              onProblem?.(result.problem);
            } else if (
              target.hasAttribute("data-blanco-keyboard-object") ||
              target.hasAttribute("data-blanco-confirmed-connector")
            ) {
              keyboard.clear();
              stage.focus({ preventScroll: true });
            }
            return;
          }
          if (onStage && event.ctrlKey !== event.metaKey && !event.altKey && !event.shiftKey) {
            const lower = event.key.toLowerCase();
            const reportFailure = (failure: Problem): void => {
              setProblem(failure);
              onProblem?.(failure);
            };
            if (writable && lower === "d") {
              event.preventDefault();
              const ids = [...editor.view().selection];
              if (ids.length > 0 && editor.availability("core.node.duplicate", { ids }).available) {
                const dup = editor.execute("core.node.duplicate", { ids }, "keyboard");
                if (!dup.ok) reportFailure(dup.problem);
              }
              return;
            }
            if (lower === "c") {
              event.preventDefault();
              void copySelectionToClipboard(editor, clipboardFallback);
              return;
            }
            if (writable && lower === "x") {
              event.preventDefault();
              void copySelectionToClipboard(editor, clipboardFallback).then((copied) => {
                if (!copied) return;
                const deleted = deleteSelection(editor);
                if (deleted && !deleted.ok) reportFailure(deleted.problem);
              });
              return;
            }
            if (writable && lower === "v") {
              event.preventDefault();
              void pasteFromClipboard(editor, clipboardFallback, reportFailure, {
                pointer: lastPointer.current,
                board: root.current,
              });
              return;
            }
          }
          if (
            writable &&
            target.matches("[data-blanco-stage]") &&
            (phoneLayout ? phone.read().mode === "select" : editor.view().tool === selectTool) &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey
          ) {
            const { selection, grid } = editor.view();
            const x = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
            const y = Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
            if (selection.length && (x || y)) {
              const ids = editor.session
                .snapshot()
                .scene.nodes.filter(({ id }) => selection.includes(id))
                .map(({ id }) => id);
              if (!ids.length) return;
              event.preventDefault();
              const step = nudgeStep(grid, event.shiftKey);
              const moved = editor.execute(
                "core.node.move",
                { ids, delta: { x: x * step, y: y * step }, nudge: true },
                "keyboard",
              );
              if (!moved.ok) {
                setProblem(moved.problem);
                onProblem?.(moved.problem);
              }
              return;
            }
          }
          if (
            boardKey?.id === "search" &&
            !actionNames.some((action) =>
              activeShortcut(action, shortcuts)?.matches(event.nativeEvent),
            )
          ) {
            event.preventDefault();
            search.open();
            return;
          }
          if (boardKey?.id === "zoom" || boardKey?.id === "zoom-100") {
            event.preventDefault();
            const factor =
              boardKey.id === "zoom-100"
                ? 1 / editor.view().camera.zoom
                : event.key === "+"
                  ? zoomInFactor
                  : 1 / zoomInFactor;
            const result = editor.execute("core.view.zoom", { factor }, "keyboard");
            if (!result.ok) {
              setProblem(result.problem);
              onProblem?.(result.problem);
            }
            return;
          }
          if (boardKey?.id === "fit") {
            event.preventDefault();
            fitWorkspace(editor, root.current, "board");
            return;
          }
          const action = actionNames.find((action) =>
            activeShortcut(action, shortcuts)?.matches(event.nativeEvent),
          );
          if (
            !phoneLayout &&
            action === undefined &&
            comment.current &&
            event.key.toUpperCase() === commentKey &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.shiftKey
          ) {
            event.preventDefault();
            comment.current();
            return;
          }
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
          if (
            phoneLayout &&
            writable &&
            phone.read().linePreset &&
            (action === "connector" || action === "pen")
          ) {
            event.preventDefault();
            phone.mode(action === "connector" ? "connect" : "pen");
            return;
          }
          if (phoneLayout && (action === "select" || action === "pan")) {
            event.preventDefault();
            phone.mode(action);
            return;
          }
          if (
            phoneLayout &&
            (action === "text" || action === "sticky" || action === "shape" || action === "section")
          ) {
            event.preventDefault();
            phone.armPlace(
              action === "text"
                ? "core.text"
                : action === "sticky"
                  ? "core.sticky"
                  : action === "section"
                    ? "core.section"
                    : "core.rect",
            );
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
        <style aria-hidden="true">
          {chromeCss}
          {phoneCss}
          {searchCss}
          {sectionsCss}
          {uiCss}
        </style>
        <SearchContext.Provider value={search}>
          <SectionsContext.Provider value={sections}>
            <TooltipProvider>
              <InspectorContext.Provider
                value={{
                  mode: primaryOpen ? "closed" : inspectorMode,
                  show: () => {
                    beforePanel("inspector");
                    phone.update({ inspectorMode: "manual" });
                  },
                  close: () => {
                    phone.update({ inspectorMode: "closed" });
                  },
                }}
              >
                <Notifications
                  assertiveNotice={assertiveNotice}
                  onNotifyReady={(notify) => {
                    notifyRef.current = notify;
                  }}
                >
                  <PaletteSources.Provider value={sources}>{children}</PaletteSources.Provider>
                </Notifications>
              </InspectorContext.Provider>
              {context && (
                <CanvasMenu
                  point={context.point}
                  stage={context.stage}
                  entries={canvasEntries()}
                  close={() => {
                    setContext(null);
                  }}
                />
              )}
              {keyboard.ring}
              {paletteOpen && (
                <CommandPalette
                  root={root}
                  entries={paletteEntries}
                  menuChanges={menuCommands}
                  phone={phoneLayout}
                  opener={paletteOpener.current}
                  close={() => {
                    setPaletteOpen(false);
                  }}
                  search={(query) => {
                    search.open(query);
                  }}
                />
              )}
              <ShortcutSheet
                root={root}
                open={helpOpen}
                close={() => {
                  setHelpOpen(false);
                }}
                opener={helpOpener}
                shortcuts={shortcuts}
                comments={comment.current !== null}
              />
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

const emptyMenuEntries: readonly HeaderMenuEntry[] = [];

interface HeaderMenuEntry {
  readonly id: string;
  readonly label: string;
  readonly onSelect: () => void;
  readonly disabled?: boolean;
  readonly onDismiss?: () => void;
}

/** [draft] Board identity and host actions for the board header. */
export interface HeaderProps {
  readonly selectionPicture?: SelectionPictureActions | undefined;
  readonly className?: string;
  readonly leading?: ReactNode;
  readonly title?: string | undefined;
  readonly onRename?: ((title: string) => Promise<Result<void>>) | undefined;
  readonly actions?: ReactNode;
  readonly comments?:
    | {
        readonly expanded: boolean;
        readonly onClick: () => void;
      }
    | undefined;
  readonly moreEntries?: readonly HeaderMenuEntry[];
  readonly moreTriggerRef?: Ref<HTMLButtonElement> | undefined;
  readonly primaryAction?: ReactNode;
  readonly dismissPrimaryPanel?: () => void;
  readonly pendingTransactions?: number;
}

function selectBoardTitle(input: HTMLInputElement | null): void {
  if (input && (input.selectionStart !== 0 || input.selectionEnd !== input.value.length))
    input.select();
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
  const field = useRef<HTMLInputElement>(null);
  const openedTitle = useRef(title);
  const awaitingLeave = useRef(false);
  const composition = useRef<"idle" | "typing" | "leaving">("idle");
  const submitting = useRef(false);
  const attach = useCallback((input: HTMLInputElement | null) => {
    field.current = input;
    if (!input) return;
    selectBoardTitle(input);
    return () => {
      field.current = null;
      composition.current = "idle";
      awaitingLeave.current = false;
    };
  }, []);
  const finish = useCallback((restore: boolean): void => {
    submitting.current = true;
    returnFocus.current = restore;
    setIssue("");
    setDraft(null);
  }, []);
  const save = useCallback(
    async (enter: boolean): Promise<void> => {
      const input = field.current;
      if (
        !rename ||
        submitting.current ||
        !input?.isConnected ||
        input.matches(":disabled") ||
        input.closest("[inert]")
      )
        return;
      awaitingLeave.current = false;
      if (composition.current !== "idle") {
        if (!enter) composition.current = "leaving";
        return;
      }
      const name = input.value.trim();
      if (!name || input.value === openedTitle.current || input.value === title || name === title) {
        finish(enter);
        return;
      }
      // Submit and blur can both arrive before readOnly renders.
      submitting.current = true;
      setBusy(true);
      setIssue("");
      try {
        const result = await rename(name);
        if (result.ok) {
          finish(enter && input.ownerDocument.activeElement === input);
          return;
        }
        setIssue(result.problem.message);
      } catch (error) {
        setIssue(error instanceof Error ? error.message : "Could not rename the board");
      } finally {
        setBusy(false);
      }
      submitting.current = false;
    },
    [finish, rename, title],
  );
  const editing = !!rename && draft !== null;
  useEffect(() => {
    const input = field.current;
    if (!editing || !input) return;
    const doc = input.ownerDocument;
    // Dismissing the keyboard can leave focus on the document. There will
    // be no second blur, and touch controls can suppress mouse events.
    const leave = (event: Event): void => {
      if (!awaitingLeave.current || !event.isTrusted || event.target === input || !doc.hasFocus())
        return;
      // Closing the editor moves the adjacent Board actions trigger. Let
      // that button receive its click at the original pointer position.
      if (
        event.type === "pointerdown" &&
        event.target instanceof Element &&
        event.target.closest("[data-blanco-board-actions]")
      )
        return;
      void save(false);
    };
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    doc.addEventListener("pointerdown", leave, options);
    doc.addEventListener("focusin", leave, options);
    // WebKit can blur to a null destination between pointerdown and click.
    doc.addEventListener("click", leave, options);
    return () => {
      controller.abort();
    };
  }, [editing, save]);
  useEffect(() => {
    if (draft !== null || !returnFocus.current) return;
    returnFocus.current = false;
    trigger.current?.focus({ preventScroll: true });
  }, [draft]);
  if (editing)
    return (
      <form
        className="blanco-header-title"
        onSubmit={(event) => {
          event.preventDefault();
          void save(true);
        }}
      >
        <Input
          ref={attach}
          autoFocus
          aria-label="Board title"
          data-blanco-pending-text={busy || !!issue || draft !== title}
          aria-invalid={issue ? true : undefined}
          title={issue || undefined}
          maxLength={200}
          readOnly={busy}
          value={draft}
          onChange={(event) => {
            setIssue("");
            setDraft(event.currentTarget.value);
          }}
          onFocus={() => {
            awaitingLeave.current = false;
          }}
          onBlur={(event) => {
            if (event.relatedTarget) void save(false);
            else {
              const input = event.currentTarget;
              awaitingLeave.current =
                !submitting.current &&
                input.ownerDocument.hasFocus() &&
                !input.matches(":disabled") &&
                !input.closest("[inert]");
            }
          }}
          onCompositionStart={() => {
            composition.current = "typing";
          }}
          onCompositionEnd={(event) => {
            const leaving = composition.current === "leaving";
            composition.current = "idle";
            if (!leaving) return;
            // The final input can follow compositionend in the same turn.
            const input = event.currentTarget;
            queueMicrotask(() => {
              if (field.current === input) void save(false);
            });
          }}
          onKeyDown={(event) => {
            if (
              event.key !== "Escape" ||
              event.nativeEvent.isComposing ||
              composition.current !== "idle" ||
              submitting.current
            )
              return;
            event.preventDefault();
            event.stopPropagation();
            finish(true);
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
            submitting.current = false;
            composition.current = "idle";
            openedTitle.current = title;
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
  moreEntries = emptyMenuEntries,
  selectionPicture,
  moreTriggerRef,
  primaryAction,
  dismissPrimaryPanel,
  pendingTransactions,
}: HeaderProps): ReactNode {
  const sections = useSections();
  const search = useSearchState();
  const { openShortcuts, openPalette, setMenuCommands, pictureActions } = useChrome();
  useEffect(() => {
    pictureActions.current = selectionPicture;
    return () => {
      pictureActions.current = undefined;
    };
  }, [pictureActions, selectionPicture]);
  useEffect(() => {
    setMenuCommands(moreEntries);
    return () => {
      setMenuCommands(emptyMenuEntries);
    };
  }, [moreEntries, setMenuCommands]);
  const phone = usePhoneLayout();
  const { editor, status, role, problem, writable, tablet, beforePanel } = useChrome();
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
  const save = (
    <output aria-label="Save state" className="blanco-save" data-state={state} title={label}>
      <span>{label}</span>
    </output>
  );
  const primary = dismissPrimaryPanel ? (
    <div
      onClickCapture={() => {
        beforePanel("primary", dismissPrimaryPanel);
      }}
    >
      {primaryAction}
    </div>
  ) : (
    primaryAction
  );
  return (
    <>
      <header
        className={["blanco-header", !phone && "blanco-header--floating", className]
          .filter(Boolean)
          .join(" ")}
        data-document={shared ? "shared" : "local"}
      >
        <div
          className="blanco-header-identity"
          role={phone ? undefined : "group"}
          aria-label={phone ? undefined : "Board identity"}
          data-blanco-header-tools={phone ? undefined : ""}
        >
          {!phone && leading}
          <IconButton
            name="Board outline"
            icon={ListTree}
            data-blanco-sections-trigger=""
            aria-haspopup="dialog"
            aria-expanded={sections.mode !== "closed"}
            onClick={(event) => {
              sections.open(event.currentTarget);
            }}
          />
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
          {!phone && save}
          <Menu
            label="Board actions"
            placement="header"
            trigger={
              <IconButton
                data-blanco-board-actions=""
                name="Board actions"
                icon={Ellipsis}
                ref={moreTriggerRef}
              />
            }
          >
            {moreEntries.map(({ id, label, onSelect, disabled, onDismiss }) => (
              <MenuItem
                key={id}
                disabled={disabled ?? false}
                onSelect={() => {
                  if (onDismiss) beforePanel(label, onDismiss);
                  onSelect();
                }}
              >
                <Button variant="ghost">{label}</Button>
              </MenuItem>
            ))}
            <MenuItem
              onSelect={() => {
                openPalette("header");
              }}
            >
              <Button variant="ghost">Command palette…</Button>
            </MenuItem>
            <MenuItem onSelect={openShortcuts}>
              <Button variant="ghost" title="Keyboard shortcuts (?)">
                Keyboard shortcuts
              </Button>
            </MenuItem>
          </Menu>
        </div>
        <div
          className="blanco-header-actions"
          role={phone ? undefined : "group"}
          aria-label={phone ? undefined : "Collaboration"}
          data-blanco-header-tools={phone ? undefined : ""}
        >
          {phone ? save : tablet ? <TabletPeople /> : <PresenceAvatars />}
          {!phone && (
            <IconButton
              name="Search"
              icon={Search}
              shortcut={searchKey}
              className="blanco-header-search blanco-search-trigger"
              aria-haspopup="dialog"
              aria-expanded={search.state !== null}
              aria-keyshortcuts={searchKey}
              onClick={() => {
                search.open();
              }}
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
          {primary}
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

const noMembers: ReturnType<ViewPresence["read"]> = Object.freeze([]);
const readNoMembers = () => noMembers;
const noSubscription = () => () => undefined;
const noFollowing = () => undefined;

function TabletPeople(): ReactNode {
  const { presence, beforePanel } = useChrome();
  const members = useSyncExternalStore(
    presence?.subscribe ?? noSubscription,
    presence?.read ?? readNoMembers,
    readNoMembers,
  );
  const following = useSyncExternalStore(
    presence?.subscribeFollow ?? noSubscription,
    presence?.readFollow ?? noFollowing,
    noFollowing,
  );
  if (!members.length) return null;
  return (
    <>
      <Menu
        label="People"
        placement="header"
        onOpenChange={(open) => {
          if (open) beforePanel("people");
        }}
        trigger={<IconButton name="People" icon={Users} />}
      >
        {members.map((member) => (
          <MenuItem
            key={member.actorId}
            disabled={!member.value.view || following?.actorId === member.actorId}
            onSelect={() => {
              presence?.follow(member.actorId);
            }}
          >
            <Button
              variant="ghost"
              aria-label={
                member.value.view && following?.actorId !== member.actorId
                  ? `Follow ${member.name}`
                  : member.name
              }
            >
              {member.name} · {member.value.device}
            </Button>
          </MenuItem>
        ))}
      </Menu>
      {following && (
        <div className="blanco-tablet-follow">
          <span>Following {following.name}</span>
          <Button
            variant="ghost"
            onClick={() => {
              presence?.stopFollowing();
            }}
          >
            Stop
          </Button>
        </div>
      )}
    </>
  );
}

const toolIcons = {
  select: MousePointer2,
  sticky: StickyNote,
  text: Type,
  pen: Pen,
  eraser: Eraser,
  highlighter: Highlighter,
  connector: ArrowUpRight,
  undo: Undo2,
  redo: Redo2,
} satisfies Partial<Record<Action, Glyph>>;

type ToolButtonAction = keyof typeof toolIcons;
const creationActions = [
  "select",
  "sticky",
  "text",
  "shape",
  "pen",
  "highlighter",
  "eraser",
  "connector",
] as const;
const historyActions = ["undo", "redo"] as const;

/** [draft] Desktop dock and navigation. The phone retains its own bar and sheets. */
type ToolbarProps = PhoneToolbarProps & {
  readonly insertImage?: (() => void) | undefined;
  readonly insertOnly?: boolean;
  readonly comment?:
    | {
        readonly active: boolean;
        readonly onClick: () => void;
      }
    | undefined;
  readonly insertEntries?: readonly HeaderMenuEntry[];
};

export function Toolbar({
  insertImage,
  insertOnly = false,
  comment,
  insertEntries,
  ...props
}: ToolbarProps): ReactNode {
  const { openPalette, writable, editor } = useChrome();
  const { phone } = useBoardContext();
  const mobile = usePhoneLayout();
  const entries: PaletteEntry[] = [
    ...(insertImage
      ? [{ id: "insert-image", label: "Insert image", available: writable, run: insertImage }]
      : []),
    ...(insertEntries ?? [])
      .filter((e) => !mobile || !props.phonePluginTools?.some((t) => t.tool === e.id))
      .map((e) => ({
        id: e.id,
        label: e.label,
        available: writable && !e.disabled,
        run: e.onSelect,
      })),
    ...(comment
      ? [
          {
            id: "comment",
            label: "Comment",
            available: true,
            run: comment.onClick,
            shortcut: commentKey,
          },
        ]
      : []),
    ...(props.phonePluginTools ?? []).map(({ tool, label }) => ({
      id: tool,
      label,
      available: writable && editor.availability("core.tool.set", { tool }).available,
      run: () => {
        if (mobile) phone.activatePlugin(tool, label);
        else editor.execute("core.tool.set", { tool }, "menu");
      },
    })),
  ];
  return (
    <>
      <PaletteCommands entries={entries} />
      {mobile ? (
        insertOnly ? null : (
          <PaletteContext.Provider
            value={() => {
              openPalette("phone");
            }}
          >
            <PhoneToolbar {...props} />
          </PaletteContext.Provider>
        )
      ) : (
        <DesktopToolbar
          {...props}
          insertImage={insertImage}
          insertOnly={insertOnly}
          comment={comment}
          {...(insertEntries ? { insertEntries } : {})}
        />
      )}
    </>
  );
}

function DesktopToolbar({
  className,
  insertImage,
  insertOnly,
  comment,
  insertEntries = [],
}: ToolbarProps): ReactNode {
  const {
    editor,
    writable,
    selectTool,
    shortcuts,
    run,
    armLine,
    problem,
    feedback,
    registerComment,
  } = useChrome();
  const { penPreferences, keepPlacing } = useBoardContext();
  const keepPlacingActive = useSyncExternalStore(
    useCallback((listener) => keepPlacing.subscribe(listener), [keepPlacing]),
    keepPlacing.read,
  );
  const commentAction = comment?.onClick;
  useEffect(
    () => (commentAction ? registerComment(commentAction) : undefined),
    [commentAction, registerComment],
  );
  const zoomControls = useRef<HTMLDivElement>(null);
  const returnToStage = useRef(false);
  const focusStage = (): void => {
    zoomControls.current
      ?.closest("[data-blanco-board]")
      ?.querySelector<HTMLElement>("[data-blanco-stage]")
      ?.focus({ preventScroll: true });
  };
  const closeMenuToStage = (event: Event): void => {
    if (!returnToStage.current) return;
    returnToStage.current = false;
    event.preventDefault();
    // Radix defers this callback. A newly opened editor may already own focus.
    const doc = zoomControls.current?.ownerDocument;
    if (doc && doc.activeElement === doc.body) focusStage();
  };
  const selected = useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    useCallback(() => editor.view().tool, [editor]),
  );
  const zoom = useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    useCallback(() => editor.view().camera.zoom, [editor]),
  );
  const readAvailability = useCallback(() => {
    const context = { editor, writable, selectTool };
    const check = (action: Action) => availability(context, action, "core.rect");
    return {
      select: check("select"),
      sticky: check("sticky"),
      text: check("text"),
      pen: check("pen"),
      eraser: check("eraser"),
      highlighter: check("highlighter"),
      connector: check("connector"),
      undo: check("undo"),
      redo: check("redo"),
      pan: check("pan"),
      section: check("section"),
      fit: check("fit"),
      fitSelection: check("fitSelection"),
      lines: linePresets.map((preset) => ({
        preset,
        available: editor.availability("core.tool.set", { tool: lineToolId(preset) }),
      })),
      shapes: shapes.map(([type, name]) => ({
        type,
        name,
        available: availability(context, "shape", type),
      })),
    };
  }, [editor, selectTool, writable]);
  const snapshot = useAvailabilitySnapshot(editor, readAvailability);
  if (!snapshot || (insertOnly && !writable && !comment)) return null;

  const armed = placeTypeForTool(selected);
  const placementHint = (
    <div
      className="blanco-place-hint"
      role="region"
      aria-label={armed === "core.sticky" ? "Sticky placement" : "Placement options"}
    >
      <PlacementChips type={armed} />
      <span role="status">Click or drag to place</span>
      {armed === "core.sticky" && (
        <button
          type="button"
          role="switch"
          aria-checked={keepPlacingActive}
          onClick={() => {
            keepPlacing.set(!keepPlacingActive);
          }}
        >
          Keep placing
        </button>
      )}
    </div>
  );
  const toolButton = (action: ToolButtonAction): ReactNode => {
    const tool = tools[action];
    const current = snapshot[action];
    const reason = current.available ? undefined : current.reason;
    const shortcut = activeShortcut(action, shortcuts);
    const pressed =
      action === "select"
        ? selected === selectTool
        : action === "sticky"
          ? selected === placeToolId("core.sticky")
          : action === "text" ||
              action === "connector" ||
              action === "pen" ||
              action === "eraser" ||
              action === "highlighter"
            ? selected === BOARD_SHORTCUT_IDS[action]
            : undefined;
    return (
      <div className="blanco-tool" key={action}>
        <IconButton
          name={tool.name}
          icon={toolIcons[action]}
          reason={reason}
          shortcut={shortcut?.text}
          shortcutStyle="parentheses"
          aria-keyshortcuts={shortcut?.aria}
          aria-pressed={pressed}
          onClick={() => {
            run(action, "toolbar");
          }}
        />
        {((action === "sticky" && armed === "core.sticky") ||
          (action === "text" && armed === "core.text")) &&
          placementHint}
        {action === "highlighter" && selected === BOARD_SHORTCUT_IDS.highlighter && (
          <MarkerOptions preferences={penPreferences} />
        )}
        {action === "pen" && selected === BOARD_SHORTCUT_IDS.pen && (
          <PenPanel preferences={penPreferences} />
        )}
      </div>
    );
  };
  const shapeShortcut = activeShortcut("shape", shortcuts);
  const handShortcut = activeShortcut("pan", shortcuts);
  const hasCommentShortcut = !actionNames.some(
    (action) => activeShortcut(action, shortcuts)?.aria === commentKey,
  );
  const shapeControl = (
    <div className="blanco-tool" key="shape">
      <Menu
        label="Shape choices"
        placement="dock"
        buttonGroup
        onCloseAutoFocus={closeMenuToStage}
        trigger={
          <IconButton
            name={tools.shape.name}
            icon={Square}
            shortcut={shapeShortcut?.text}
            shortcutStyle="parentheses"
            aria-keyshortcuts={shapeShortcut?.aria}
            aria-pressed={
              isShapeType(armed) || linePresets.some((preset) => lineToolId(preset) === selected)
            }
          />
        }
      >
        {snapshot.shapes.map(({ type, name, available }) => (
          <MenuItem
            key={type}
            button
            disabled={!available.available}
            onSelect={() => {
              returnToStage.current = true;
              run("shape", "toolbar", type);
            }}
          >
            <Button variant="ghost" title={available.available ? undefined : available.reason}>
              <Icon icon={shapeIcons[type]} />
              {name}
            </Button>
          </MenuItem>
        ))}
        {snapshot.lines.map(({ preset, available }) => (
          <MenuItem
            key={preset}
            button
            disabled={!available.available}
            onSelect={() => {
              returnToStage.current = true;
              armLine(preset, "toolbar");
            }}
          >
            <Button
              variant="ghost"
              aria-pressed={selected === lineToolId(preset)}
              title={available.available ? undefined : available.reason}
            >
              <Icon icon={lineChoices[preset].icon} />
              {lineChoices[preset].label}
            </Button>
          </MenuItem>
        ))}
      </Menu>
      {isShapeType(armed) && placementHint}
    </div>
  );
  return (
    <>
      <div
        className={["blanco-dock", className].filter(Boolean).join(" ")}
        role="toolbar"
        aria-label="Board tools"
      >
        {!insertOnly &&
          (writable ? creationActions : (["select"] as const)).map((action) =>
            action === "shape" ? shapeControl : toolButton(action),
          )}
        {comment && (
          <div className="blanco-tool">
            <IconButton
              name="Comment"
              icon={MessageCircle}
              shortcut={hasCommentShortcut ? commentKey : undefined}
              shortcutStyle="parentheses"
              aria-keyshortcuts={hasCommentShortcut ? commentKey : undefined}
              aria-pressed={comment.active}
              onClick={comment.onClick}
            />
          </div>
        )}
        {(!insertOnly || writable) && (
          <div className="blanco-tool">
            <Menu
              label="More tools"
              placement="dock"
              onCloseAutoFocus={closeMenuToStage}
              trigger={
                <IconButton
                  name="More"
                  icon={Ellipsis}
                  aria-pressed={
                    selected === BOARD_SHORTCUT_IDS.pan || selected === placeToolId("core.section")
                  }
                />
              }
            >
              {!insertOnly && (
                <MenuItem
                  disabled={!snapshot.pan.available}
                  onSelect={() => {
                    returnToStage.current = true;
                    run("pan", "toolbar");
                  }}
                >
                  <Button variant="ghost" aria-current={selected === BOARD_SHORTCUT_IDS.pan}>
                    <Icon icon={Hand} />
                    {handShortcut ? `Hand (${handShortcut.text})` : "Hand"}
                  </Button>
                </MenuItem>
              )}
              {writable && (
                <>
                  {insertImage && (
                    <MenuItem
                      onSelect={() => {
                        returnToStage.current = true;
                        insertImage();
                      }}
                    >
                      <Button variant="ghost">
                        <Icon icon={Image} />
                        Insert image
                      </Button>
                    </MenuItem>
                  )}
                  {!insertOnly && (
                    <MenuItem
                      disabled={!snapshot.section.available}
                      onSelect={() => {
                        returnToStage.current = true;
                        run("section", "toolbar");
                      }}
                    >
                      <Button
                        variant="ghost"
                        aria-current={selected === placeToolId("core.section") ? "true" : undefined}
                      >
                        <Icon icon={Frame} />
                        Section
                      </Button>
                    </MenuItem>
                  )}
                  {insertEntries.map(({ id, label, onSelect, disabled }) => (
                    <MenuItem
                      key={id}
                      disabled={disabled ?? false}
                      onSelect={() => {
                        returnToStage.current = true;
                        onSelect();
                      }}
                    >
                      <Button variant="ghost">
                        <Icon icon={Plus} />
                        {label}
                      </Button>
                    </MenuItem>
                  ))}
                </>
              )}
            </Menu>
            {armed === "core.section" && placementHint}
          </div>
        )}
      </div>
      {!insertOnly && (
        <>
          <div
            className="blanco-history-tools"
            role="toolbar"
            aria-label="History"
            hidden={!writable}
          >
            {writable && historyActions.map(toolButton)}
            <div className="blanco-feedback" data-problem-code={problem?.code} aria-live="polite">
              {feedback || (problem?.code === "QUOTA" ? "" : problem?.message)}
            </div>
          </div>
          <div ref={zoomControls} className="blanco-zoom-tools" role="toolbar" aria-label="Zoom">
            <MinimapControls returnFocus={focusStage} />
            <IconButton
              name="Zoom out"
              icon={Minus}
              shortcut="−"
              shortcutStyle="parentheses"
              reason={zoom <= canvasMetrics.zoomMin ? "At minimum zoom" : undefined}
              onClick={() => {
                editor.execute("core.view.zoom", { factor: 1 / zoomInFactor }, "toolbar");
                focusStage();
              }}
            />
            <span aria-label="Zoom level">{Math.round(zoom * 100)}%</span>
            <IconButton
              name="Zoom in"
              icon={Plus}
              shortcut="+"
              shortcutStyle="parentheses"
              reason={zoom >= canvasMetrics.zoomMax ? "At maximum zoom" : undefined}
              onClick={() => {
                editor.execute("core.view.zoom", { factor: zoomInFactor }, "toolbar");
                focusStage();
              }}
            />
            <Menu
              label="Fit"
              placement="dock"
              onCloseAutoFocus={closeMenuToStage}
              trigger={<IconButton name="Fit" icon={Maximize} />}
            >
              <MenuItem
                disabled={!snapshot.fit.available}
                onSelect={() => {
                  returnToStage.current = true;
                  fitWorkspace(editor, zoomControls.current, "board");
                }}
              >
                <Button variant="ghost">Fit board</Button>
              </MenuItem>
              <MenuItem
                disabled={!snapshot.fitSelection.available}
                onSelect={() => {
                  returnToStage.current = true;
                  fitWorkspace(editor, zoomControls.current, "selection");
                }}
              >
                <Button variant="ghost">Fit selection</Button>
              </MenuItem>
              <MinimapSwitch />
              <GridViewMenu />
            </Menu>
          </div>
        </>
      )}
    </>
  );
}
