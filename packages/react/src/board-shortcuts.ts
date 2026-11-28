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

export function isTextInput(target: Element): boolean {
  const editable = target.closest("[contenteditable]");
  return (
    target.closest("input, textarea, select, [role='textbox']") !== null ||
    (editable !== null && editable.getAttribute("contenteditable")?.toLowerCase() !== "false")
  );
}
