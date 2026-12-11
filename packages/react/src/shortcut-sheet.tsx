import { color, shadow, size } from "@blanco/theme";
import { useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { activeShortcut, BOARD_KEYMAP, commentKey } from "./board-shortcuts";
import { tools, type Action } from "./chrome-actions";
import { Button } from "./ui/button";
import { Dialog, DialogTitle } from "./ui/dialog";

export { BOARD_KEYMAP };

export function boardShortcutRows(
  shortcuts: Readonly<Record<string, string>> | undefined,
  comments: boolean,
): readonly (readonly [string, string])[] {
  const actions = (Object.keys(tools) as Action[]).flatMap((action) => {
    if (action === "fit") return [];
    const shortcut = activeShortcut(action, shortcuts);
    const label = action === "section" ? "Frame" : tools[action].name;
    return shortcut ? [[label, shortcut.text] as const] : [];
  });
  return [
    ...BOARD_KEYMAP.map((entry) => [entry.label, entry.key] as const),
    ...actions,
    ...(comments ? ([["Comment", commentKey]] as const) : []),
  ];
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
  const [scroll, setScroll] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!scroll) return;
    const update = (): void => {
      const above = scroll.scrollTop > 1;
      const below = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop > 1;
      const ink = color["text.primary"];
      const fade = String(size.space["4"]) + "px";
      scroll.style.maskImage =
        above || below
          ? `linear-gradient(to bottom, ${above ? "transparent" : ink}, ${ink} ${fade}, ${ink} calc(100% - ${fade}), ${below ? "transparent" : ink})`
          : "none";
    };
    update();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    observer?.observe(scroll);
    const list = scroll.querySelector("dl");
    if (list) observer?.observe(list);
    scroll.addEventListener("scroll", update, { passive: true });
    return () => {
      observer?.disconnect();
      scroll.removeEventListener("scroll", update);
    };
  }, [scroll]);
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
        ref={setScroll}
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
