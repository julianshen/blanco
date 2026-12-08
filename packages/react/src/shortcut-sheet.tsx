import { color, shadow, size } from "@blanco/theme";
import type { ReactNode, RefObject } from "react";
import { activeShortcut } from "./board-shortcuts";
import { tools, type Action } from "./chrome-actions";
import { Button } from "./ui/button";
import { Dialog, DialogTitle } from "./ui/dialog";

export const BOARD_KEYMAP = [
  ["Next object", "Tab / → / ↓"],
  ["Previous object", "Shift+Tab / ← / ↑"],
  ["Edit focused object", "Enter"],
  ["Select all objects", "Ctrl/Cmd+A"],
  ["Delete selection", "Delete / Backspace"],
  ["Duplicate selection", "Ctrl/Cmd+D"],
  ["Copy selection", "Ctrl/Cmd+C"],
  ["Cut selection", "Ctrl/Cmd+X"],
  ["Paste", "Ctrl/Cmd+V"],
  ["Pan temporarily", "Space + Drag"],
  ["Selection controls", "Alt+Enter"],
  ["Nudge pointer selection", "Arrow keys"],
  ["Nudge by 10", "Shift+Arrow"],
  ["Search board", "/"],
  ["Zoom in or out", "+ / −"],
  ["Zoom to 100%", "0"],
  ["Keyboard shortcuts", "?"],
] as const;

export function boardShortcutRows(
  shortcuts: Readonly<Record<string, string>> | undefined,
  comments: boolean,
): readonly (readonly [string, string])[] {
  const actions = (Object.keys(tools) as Action[]).flatMap((action) => {
    const shortcut = activeShortcut(action, shortcuts);
    const label = action === "section" ? "Frame" : tools[action].name;
    return shortcut ? [[label, shortcut.text] as const] : [];
  });
  return [...BOARD_KEYMAP, ...actions, ...(comments ? ([["Comment", "M"]] as const) : [])];
}

export function ShortcutSheet({
  root,
  open,
  close,
  opener,
  shortcuts,
  comments,
}: {
  readonly root: RefObject<HTMLDivElement | null>;
  readonly open: boolean;
  readonly close: () => void;
  readonly opener: RefObject<HTMLElement | null>;
  readonly shortcuts: Readonly<Record<string, string>> | undefined;
  readonly comments: boolean;
}): ReactNode {
  const rows = boardShortcutRows(shortcuts, comments);
  return (
    <Dialog
      scrim
      container={root}
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        const target = opener.current?.isConnected
          ? opener.current
          : root.current?.querySelector<HTMLElement>("[data-blanco-stage]");
        target?.focus({ preventScroll: true });
      }}
    >
      <section
        style={{
          position: "absolute",
          zIndex: 15,
          insetInlineStart: "50%",
          insetBlockStart: "50%",
          translate: "-50% -50%",
          boxSizing: "border-box",
          width: size["shortcut.width"],
          maxWidth: `calc(100% - ${String(2 * size["chrome.inset"])}px)`,
          maxHeight: "80%",
          overflow: "auto",
          padding: size.space["4"],
          background: color["surface.panel"],
          color: color["text.primary"],
          boxShadow: shadow.overlay,
          borderRadius: size.radius.xl,
        }}
      >
        <DialogTitle>
          <h2 style={{ marginBlockStart: 0 }}>Keyboard shortcuts</h2>
        </DialogTitle>
        <dl
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) auto",
            gap: size.space["2"],
          }}
        >
          {rows.map(([label, key]) => (
            <div key={label} style={{ display: "contents" }}>
              <dt>{label}</dt>
              <dd style={{ margin: 0 }}>
                <kbd
                  style={{
                    background: color["surface.inverse"],
                    color: color["text.onInverse"],
                    borderRadius: size.radius.sm,
                    padding: size.space["1"],
                    display: "inline-block",
                  }}
                >
                  {key}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
        <Button variant="ghost" onClick={close}>
          Close
        </Button>
      </section>
    </Dialog>
  );
}
