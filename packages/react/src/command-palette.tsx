import {
  createContext,
  useContext,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { color, size, shadow } from "@blanco/theme";
import { useKeyboardDialog } from "./phone-layout";
import { Dialog, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/fields";
import { paletteResults, type PaletteEntry } from "./palette-ranking";

export const PaletteContext = createContext<(() => void) | null>(null);
/** Each mounted control contributes its own labels, availability and activation to its board. */
export const PaletteSources = createContext<Map<symbol, readonly PaletteEntry[]> | null>(null);
export function PaletteCommands({ entries }: { readonly entries: readonly PaletteEntry[] }): null {
  const sources = useContext(PaletteSources);
  useLayoutEffect(() => {
    if (!sources) return;
    const id = Symbol();
    sources.set(id, entries);
    return () => {
      sources.delete(id);
    };
  }, [sources, entries]);
  return null;
}
export function CommandPalette({
  root,
  entries,
  menuChanges,
  phone,
  close,
  search,
  opener,
}: {
  readonly root: RefObject<HTMLDivElement | null>;
  readonly opener: HTMLElement | null;
  readonly entries: () => readonly PaletteEntry[];
  readonly menuChanges: {
    subscribe: (notify: () => void) => () => void;
    read: () => readonly unknown[];
  };
  readonly phone: boolean;
  readonly close: () => void;
  readonly search: (query: string) => void;
}): ReactNode {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const id = useId();
  const dialog = useKeyboardDialog();
  const input = useRef<HTMLInputElement>(null);
  const next = useRef<(() => void) | null>(null);
  useSyncExternalStore(menuChanges.subscribe, menuChanges.read);
  const rows = paletteResults(entries(), query);
  const active = Math.min(index, rows.length - 1);
  useLayoutEffect(() => {
    // Filtering resets the active index, but the list may still be scrolled to the end.
    if (input.current?.closest("[data-keyboard-dialog]")) {
      document.getElementById(id)?.scrollTo({ top: 0 });
    }
  }, [id, query]);
  const choose = (row: PaletteEntry): void => {
    next.current =
      row.run ??
      (() => {
        search(query);
      });
    close();
  };
  return (
    <Dialog
      open
      container={root}
      scrim
      outsideDismiss
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onOpenAutoFocus={(e) => {
        e.preventDefault();
        input.current?.focus();
      }}
      onCloseAutoFocus={(e) => {
        e.preventDefault();
        const target = opener?.isConnected
          ? opener
          : root.current?.querySelector<HTMLElement>("[data-blanco-stage]");
        target?.focus({ preventScroll: true });
        next.current?.();
      }}
    >
      <section
        ref={dialog}
        className="blanco-command-palette"
        style={{
          position: "absolute",
          zIndex: size["palette.layer"],
          left: "50%",
          top: phone ? undefined : size["palette.desktopTop"],
          bottom: phone
            ? "calc(100% - var(--dialog-top, 0px) - var(--dialog-height, 100%))"
            : undefined,
          translate: "-50% 0",
          width: phone ? "100%" : size["shortcut.width"],
          maxWidth: "100%",
          maxHeight: phone
            ? `var(--dialog-height, ${size["palette.maxHeight"]})`
            : size["palette.maxHeight"],
          display: "flex",
          flexDirection: "column",
          boxSizing: "border-box",
          padding: phone ? `var(--palette-padding, ${String(size.space["4"])}px)` : size.space["4"],
          gap: phone ? `var(--palette-gap, ${String(size.space["2"])}px)` : size.space["2"],
          borderRadius: size.radius.xl,
          background: color["surface.panel"],
          color: color["text.primary"],
          boxShadow: shadow.overlay,
        }}
      >
        <DialogTitle>
          <h2>Command palette</h2>
        </DialogTitle>
        <Input
          ref={input}
          aria-label="Command palette"
          role="combobox"
          style={{
            minHeight: phone ? size["target.min"] : size["target.desktop"],
            paddingInline: size.space["3"],
            boxSizing: "border-box",
          }}
          value={query}
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={id}
          aria-activedescendant={id + "-" + String(active)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              const row = rows[active];
              if (row) choose(row);
            }
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              const i = (active + (e.key === "ArrowUp" ? -1 : 1) + rows.length) % rows.length;
              setIndex(i);
              document.getElementById(id + "-" + String(i))?.scrollIntoView({ block: "nearest" });
            }
          }}
        />
        <span role="status">
          {rows.length - 1} {rows.length === 2 ? "command" : "commands"}
        </span>
        <div role="listbox" id={id} aria-label="Commands" style={{ overflow: "auto" }}>
          {rows.map((row, i) => (
            <div
              role="option"
              key={row.id}
              data-command-id={row.id}
              id={id + "-" + String(i)}
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onClick={() => {
                choose(row);
              }}
              style={{
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                paddingInline: size.space["2"],
                minHeight: phone ? size["target.min"] : size["target.desktop"],
                background: i === active ? color["surface.primarySubtle"] : undefined,
              }}
            >
              {row.label}
              {row.shortcut && <kbd>{row.shortcut}</kbd>}
            </div>
          ))}
        </div>
      </section>
    </Dialog>
  );
}
