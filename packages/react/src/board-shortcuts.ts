export const commentKey = "M";
import { BOARD_SHORTCUT_IDS, tools, type Action } from "./chrome-actions";

interface Shortcut {
  readonly text: string;
  readonly aria: string;
  matches(event: KeyboardEvent): boolean;
}

function parse(text: string): Shortcut | null {
  const pieces = text.split("+").map((piece) => piece.trim().toLowerCase());
  const key = pieces.pop();
  if (!key) return null;
  const modifiers = new Set(pieces);
  if (
    modifiers.size !== pieces.length ||
    pieces.some(
      (part) =>
        !["ctrl/cmd", "mod", "ctrl", "control", "cmd", "meta", "alt", "shift"].includes(part),
    )
  )
    return null;
  const portable = modifiers.has("ctrl/cmd") || modifiers.has("mod");
  const ctrl = modifiers.has("ctrl") || modifiers.has("control");
  const meta = modifiers.has("cmd") || modifiers.has("meta");
  if (portable && (ctrl || meta)) return null;
  const alt = modifiers.has("alt"),
    shift = modifiers.has("shift");
  const normalized = key === "esc" ? "escape" : key === "space" ? " " : key;
  const ariaKey =
    normalized === " " ? "Space" : normalized.charAt(0).toUpperCase() + normalized.slice(1);
  const aria = (control: boolean, command: boolean): string =>
    [control && "Control", command && "Meta", alt && "Alt", shift && "Shift", ariaKey]
      .filter(Boolean)
      .join("+");
  return {
    text,
    aria: portable ? `${aria(true, false)} ${aria(false, true)}` : aria(ctrl, meta),
    matches(event) {
      return (
        event.key.toLowerCase() === normalized &&
        (portable
          ? event.ctrlKey !== event.metaKey
          : event.ctrlKey === ctrl && event.metaKey === meta) &&
        event.altKey === alt &&
        event.shiftKey === shift
      );
    },
  };
}

/** [draft] An empty override disables an action's shortcut. Invalid modifiers use the default. */
export function activeShortcut(
  action: Action,
  overrides: Readonly<Record<string, string>> | undefined,
): Shortcut | null {
  const id =
    action in BOARD_SHORTCUT_IDS
      ? BOARD_SHORTCUT_IDS[action as keyof typeof BOARD_SHORTCUT_IDS]
      : undefined;
  const remapped = id === undefined ? undefined : overrides?.[id];
  return remapped?.trim() === ""
    ? null
    : ((remapped === undefined ? null : parse(remapped)) ?? parse(tools[action].shortcut));
}

export interface KeymapEntry {
  readonly id: string;
  readonly label: string;
  readonly key: string;
  readonly desktopOnly?: boolean;
  readonly matches?: (event: {
    readonly key: string;
    readonly code?: string;
    readonly ctrlKey: boolean;
    readonly metaKey: boolean;
    readonly altKey: boolean;
    readonly shiftKey: boolean;
  }) => boolean;
}

const noModifiers = (event: {
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}) => !event.ctrlKey && !event.metaKey && !event.altKey;

export const selectionKeys = [
  ["forward", "Bring forward", "]", false, "BracketRight"],
  ["backward", "Send backward", "[", false, "BracketLeft"],
  ["front", "Bring to front", "]", true, "BracketRight"],
  ["back", "Send to back", "[", true, "BracketLeft"],
  ["grow", "Grow selection", ".", true, "Period"],
  ["shrink", "Shrink selection", ",", true, "Comma"],
] as const;
/** Single source of truth for board-level keyboard shortcuts and the shortcut sheet. */
export const BOARD_KEYMAP: readonly KeymapEntry[] = [
  {
    id: "minimap",
    label: "Minimap",
    key: "Shift+M",
    desktopOnly: true,
    matches: (e) => noModifiers(e) && e.shiftKey && e.key.toLowerCase() === "m",
  },
  ...(["Group", "Ungroup"] as const).map((label): KeymapEntry => ({
    id: label === "Group" ? "core.group.create" : "core.group.dissolve",
    label,
    desktopOnly: true,
    key: label === "Group" ? "Ctrl/Cmd+G" : "Ctrl/Cmd+Shift+G",
    matches: (e) =>
      e.ctrlKey !== e.metaKey &&
      !e.altKey &&
      e.shiftKey === (label === "Ungroup") &&
      e.key.toLowerCase() === "g",
  })),
  ...selectionKeys.map(([id, label, symbol, shift, code]): KeymapEntry => ({
    id,
    label,
    key: "Ctrl/Cmd+" + (shift ? "Shift+" : "") + symbol,
    matches: (e) =>
      e.ctrlKey !== e.metaKey &&
      !e.altKey &&
      e.shiftKey === shift &&
      (e.key === symbol || e.code === code),
  })),

  {
    id: "object-link",
    label: "Link…",
    key: "Ctrl/Cmd+Alt+K",
    matches: (e) =>
      e.ctrlKey !== e.metaKey &&
      e.altKey &&
      !e.shiftKey &&
      (e.code === "KeyK" || e.key.toLowerCase() === "k"),
  },
  {
    id: "palette",
    label: "Command palette…",
    key: "Ctrl/Cmd+K",
    matches: (e) =>
      e.ctrlKey !== e.metaKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k",
  },
  { id: "spatial", label: "Select nearest object in direction", key: "Ctrl/Cmd+Arrow" },
  { id: "enter-group", label: "Enter group or frame", key: "Ctrl/Cmd+Shift+↓" },
  { id: "exit-group", label: "Leave group or frame", key: "Ctrl/Cmd+Shift+↑" },
  { id: "next-object", label: "Next object", key: "Tab / → / ↓" },
  { id: "prev-object", label: "Previous object", key: "Shift+Tab / ← / ↑" },
  { id: "next-sticky", label: "Next sticky while editing", key: "Ctrl/Cmd+Enter" },
  { id: "edit-object", label: "Edit focused object", key: "Enter" },
  { id: "select-all", label: "Select all objects", key: "Ctrl/Cmd+A" },
  { id: "delete", label: "Delete selection", key: "Delete / Backspace" },
  { id: "duplicate", label: "Duplicate selection", key: "Ctrl/Cmd+D" },
  { id: "copy", label: "Copy selection", key: "Ctrl/Cmd+C" },
  { id: "cut", label: "Cut selection", key: "Ctrl/Cmd+X" },
  { id: "paste", label: "Paste", key: "Ctrl/Cmd+V" },
  { id: "pan-temp", label: "Pan temporarily", key: "Space + Drag" },
  { id: "selection-bar", label: "Selection controls", key: "Alt+Enter" },
  { id: "nudge", label: "Nudge pointer selection", key: "Arrow keys" },
  {
    id: "nudge-10",
    label: "Nudge (Shift: larger step; one grid step with Snap)",
    key: "Shift+Arrow",
  },
  {
    id: "search",
    label: "Search board",
    key: "/",
    matches: (e) => noModifiers(e) && e.key === "/",
  },
  {
    id: "zoom",
    label: "Zoom in or out",
    key: "+ / −",
    desktopOnly: true,
    matches: (e) => noModifiers(e) && (e.key === "+" || e.key === "-"),
  },
  {
    id: "zoom-100",
    label: "Zoom to 100%",
    key: "0 / Ctrl/Cmd+0",
    desktopOnly: true,
    matches: (e) => e.key === "0" && !e.altKey && !e.shiftKey && !(e.ctrlKey && e.metaKey),
  },
  {
    id: "fit",
    label: "Fit",
    key: "Shift+1",
    desktopOnly: true,
    matches: (e) => noModifiers(e) && e.shiftKey && (e.key === "1" || e.key === "!"),
  },
  {
    id: "shortcuts",
    label: "Keyboard shortcuts",
    key: "?",
    matches: (e) => noModifiers(e) && e.key === "?",
  },
];

export function matchBoardKey(
  event: {
    readonly key: string;
    readonly code?: string;
    readonly ctrlKey: boolean;
    readonly metaKey: boolean;
    readonly altKey: boolean;
    readonly shiftKey: boolean;
  },
  phoneLayout: boolean,
): KeymapEntry | undefined {
  return BOARD_KEYMAP.find(
    (entry) => (!entry.desktopOnly || !phoneLayout) && entry.matches?.(event) === true,
  );
}

export function isTextInput(target: Element): boolean {
  const editable = target.closest("[contenteditable]");
  return (
    target.closest("input, textarea, select, [role='textbox']") !== null ||
    (editable !== null && editable.getAttribute("contenteditable")?.toLowerCase() !== "false")
  );
}
