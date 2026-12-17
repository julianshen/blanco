import { Input } from "./ui/fields";
import { objectTypeLabel } from "./object-type-label";
import { frameWorkspace } from "./workspace-camera";
import { Button, Icon } from "./ui/button";
import { Popover } from "./ui/popover";
import { searchScene, type Camera, type Editor, type SearchMatch } from "@blanco/editor";
import type { Id } from "@blanco/model";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { X, ChevronLeft, ChevronRight } from "lucide-react";
import { boardElements, useHeaderClearance } from "./board-dom";
import { isTextInput } from "./board-shortcuts";
import { useClearChipPlacement } from "./floating-placement";
import { useFocusTargets } from "./focus-targets";
import { useVisualArea } from "./phone-layout";

export const searchKey = "/";

type SearchState =
  | { readonly kind: "query"; readonly query: string }
  | { readonly kind: "result"; readonly match: SearchMatch; readonly query: string };
interface SearchController {
  readonly state: SearchState | null;
  readonly open: (query?: string) => void;
  readonly finish: () => void;
  readonly choose: (match: SearchMatch, query: string) => void;
  readonly step?: (by: 1 | -1) => void;
  readonly back: () => void;
  readonly dismiss?: () => void;
}

export const SearchContext = createContext<SearchController | null>(null);

export function useSearchState(): SearchController {
  const search = useContext(SearchContext);
  if (!search) throw new Error("BoardProvider is missing");
  return search;
}

/** The target a host may reveal in its canvas while search is focused on one result. */
export function useBoardSearchTarget(): Id | null {
  const { state } = useSearchState();
  return state?.kind === "result" ? state.match.id : null;
}

export function useSearchController(
  editor: Editor,
  root: RefObject<HTMLDivElement | null>,
): SearchController {
  const [state, setState] = useState<SearchState | null>(null);
  const previous = useRef<{
    readonly camera: Camera;
    readonly selection: readonly Id[];
    readonly opener: HTMLElement | null;
  }>(null);
  const close = (focus: boolean): void => {
    const saved = previous.current;
    previous.current = null;
    if (saved) {
      editor.execute(
        "core.view.set",
        { camera: { ...saved.camera }, selection: [...saved.selection] },
        "menu",
      );
    }
    setState(null);
    if (!focus) return;
    const opener =
      saved?.opener?.isConnected && saved.opener.getClientRects().length
        ? saved.opener
        : boardElements(root.current, ".blanco-search-trigger")[0];
    opener?.focus({ preventScroll: true });
  };
  return {
    state,
    open(initial) {
      if (state?.kind === "result") {
        setState({ kind: "query", query: initial ?? state.query });
        return;
      }
      if (state) return;
      const { camera, selection } = editor.view();
      const active = document.activeElement;
      previous.current = {
        camera,
        selection,
        opener: active instanceof HTMLElement ? active : null,
      };
      setState({ kind: "query", query: initial ?? "" });
    },
    finish() {
      previous.current = null;
      setState(null);
    },
    choose(match, query) {
      setState({ kind: "result", match, query });
    },
    step(by) {
      if (state?.kind !== "result") return;
      const matches = searchScene(editor.session.snapshot().scene, state.query, (type) =>
        editor.shape(type),
      );
      if (!matches.length) return;
      const index = matches.findIndex((item) => item.id === state.match.id);
      const next = matches[(index + by + matches.length) % matches.length];
      if (next) setState({ kind: "result", match: next, query: state.query });
    },
    back: () => {
      close(true);
    },
    dismiss: () => {
      close(false);
    },
  };
}

export function SearchTrigger({ disabled }: { readonly disabled?: boolean } = {}): ReactNode {
  const search = useSearchState();
  return (
    <button
      type="button"
      className="blanco-search-trigger"
      aria-haspopup="dialog"
      aria-expanded={search.state !== null}
      aria-keyshortcuts={searchKey}
      disabled={disabled}
      title="Search board (/)"
      onClick={() => {
        search.open();
      }}
    >
      Search
    </button>
  );
}

function sectionLabel(section: string | null): string {
  return section === null ? "No section" : `Section: ${section}`;
}

export function isOverlayBlockingSearch(target: Element): boolean {
  if (target.closest("[role='dialog'], [role='menu'], [role='listbox']")) return true;
  const doc = target.ownerDocument;
  const trigger = target.closest("[aria-haspopup='dialog'][aria-expanded='true']");
  const controlsId = trigger?.getAttribute("aria-controls");
  if (controlsId) {
    const controlled = doc.getElementById(controlsId);
    if (
      controlled &&
      controlled.getAttribute("role") === "dialog" &&
      !controlled.classList.contains("blanco-search-panel") &&
      !controlled.hasAttribute("hidden") &&
      controlled.getAttribute("aria-hidden") !== "true" &&
      !controlled.closest("[hidden], [aria-hidden='true']")
    ) {
      const style = doc.defaultView?.getComputedStyle(controlled);
      if (!style || (style.display !== "none" && style.visibility !== "hidden")) return true;
    }
  }
  for (const modal of doc.querySelectorAll("[role='dialog'][aria-modal='true']")) {
    if (modal.hasAttribute("hidden") || modal.getAttribute("aria-hidden") === "true") continue;
    const style = doc.defaultView?.getComputedStyle(modal);
    if (style && (style.display === "none" || style.visibility === "hidden")) continue;
    if (modal.contains(doc.activeElement) || !modal.closest("[hidden], [aria-hidden='true']")) {
      return true;
    }
  }
  return false;
}

export function SearchOverlay({
  editor,
  root,
  stopFollowing,
}: {
  readonly editor: Editor;
  readonly root: RefObject<HTMLDivElement | null>;
  readonly stopFollowing: (() => boolean) | undefined;
}): ReactNode {
  const search = useSearchState();
  const match = search.state?.kind === "result" ? search.state.match : null;
  const focusTargets = useFocusTargets();
  const back = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLElement>(null);
  const clear = useHeaderClearance(root);
  const targetIds = useMemo(() => (match ? new Set([match.id]) : undefined), [match]);
  const chipStyle = useClearChipPlacement(
    resultRef,
    root,
    editor,
    Boolean(match),
    clear,
    targetIds,
  );
  const position = { "--search-header-bottom": `${String(clear)}px` } as CSSProperties;

  useEffect(() => {
    const board = root.current;
    if (!board) return;
    const markActive = () => {
      for (const item of board.ownerDocument.querySelectorAll("[data-blanco-board]")) {
        if (item !== board) item.removeAttribute("data-blanco-active");
      }
      board.setAttribute("data-blanco-active", "");
    };
    if (match) markActive();
    board.addEventListener("focusin", markActive, true);
    board.addEventListener("pointerdown", markActive, true);
    return () => {
      board.removeEventListener("focusin", markActive, true);
      board.removeEventListener("pointerdown", markActive, true);
    };
  }, [match, root]);

  useEffect(() => {
    if (!match) return;
    const board = root.current;
    const startSeq = editor.session.snapshot().seq;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-blanco-stage]")) {
        search.finish();
      }
    };
    const interactiveSelector =
      "button, a, input, textarea, select, [role='button'], [role='menuitem'], [role='option'], [role='switch'], [role='dialog']";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (isTextInput(target)) return;
      const doc = board?.ownerDocument;
      const isBody = target === doc?.body || target === doc?.documentElement;
      const inBoard = board?.contains(target) ?? false;
      if (isBody) {
        if (!board?.hasAttribute("data-blanco-active")) return;
      } else if (!inBoard) {
        return;
      }
      if (event.key === "Escape") {
        if (isOverlayBlockingSearch(target)) return;
        event.preventDefault();
        event.stopPropagation();
        search.finish();
        board?.querySelector<HTMLElement>("[data-blanco-stage]")?.focus({ preventScroll: true });
        return;
      }
      if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (isOverlayBlockingSearch(target)) return;
        if (!isBody && target !== board && !target.matches("[data-blanco-stage]")) return;
        if (!isBody && target.closest(interactiveSelector)) return;
        event.preventDefault();
        event.stopPropagation();
        search.step?.(event.shiftKey ? -1 : 1);
      }
    };
    board?.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    const stopScene = editor.session.subscribe(() => {
      if (editor.session.snapshot().seq !== startSeq) search.finish();
    });
    return () => {
      board?.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      stopScene();
    };
  }, [editor, match, root, search]);

  const reframes = useRef(0);
  useLayoutEffect(() => {
    reframes.current = 0;
    if (!match) return;
    stopFollowing?.();
    const canvas = boardElements(root.current, "[data-blanco-stage]")[0];
    // The host may expose its own focus target instead of mounting Board.Canvas.
    if (!canvas) {
      editor.execute("core.select.set", { ids: [match.id] }, "menu");
      if (!focusTargets?.focus(editor, match.id)) back.current?.focus();
      return;
    }
    return frameWorkspace(editor, canvas, match.id);
  }, [editor, focusTargets, match, root, stopFollowing]);

  useLayoutEffect(() => {
    if (!match || !chipStyle || reframes.current >= 4) return;
    reframes.current += 1;
    const canvas = boardElements(root.current, "[data-blanco-stage]")[0];
    if (!canvas) return;
    return frameWorkspace(editor, canvas, match.id);
  }, [chipStyle, editor, match, root]);

  const scene = useSyncExternalStore(
    useCallback((listener) => editor.session.subscribe(listener), [editor]),
    () => editor.session.snapshot().scene,
  );
  if (match && search.state?.kind === "result") {
    const query = search.state.query;
    const matches = searchScene(scene, query, (type) => editor.shape(type));
    const index = matches.findIndex((item) => item.id === match.id);
    const step = (by: number): void => {
      const next = matches[(index + by + matches.length) % matches.length];
      if (next) search.choose(next, query);
    };
    return (
      <section
        ref={resultRef}
        className="blanco-search-result"
        style={chipStyle ? { ...position, ...chipStyle } : position}
        aria-label="Search result"
      >
        <button type="button" ref={back} onClick={search.back}>
          Back
        </button>
        {matches.length > 1 && (
          <>
            <Button
              variant="ghost"
              aria-label="Previous result"
              onClick={() => {
                step(-1);
              }}
            >
              <Icon icon={ChevronLeft} />
            </Button>
            <Button
              variant="ghost"
              aria-label="Next result"
              onClick={() => {
                step(1);
              }}
            >
              <Icon icon={ChevronRight} />
            </Button>
          </>
        )}
        <div role="status">
          <span>
            {index >= 0
              ? `${String(index + 1)} of ${String(matches.length)}`
              : `0 of ${String(matches.length)}`}
          </span>
          <Button
            variant="ghost"
            aria-label="Show search results"
            onClick={() => {
              search.open();
            }}
          >
            {match.name}
          </Button>
          <span>{sectionLabel(match.section)}</span>
        </div>
        <Button
          variant="ghost"
          aria-label="Dismiss search result"
          onClick={() => {
            search.finish();
            boardElements(root.current, "[data-blanco-stage]")[0]?.focus({ preventScroll: true });
          }}
        >
          <Icon icon={X} />
        </Button>
      </section>
    );
  }
  return <SearchPanel editor={editor} search={search} position={position} root={root} />;
}

function SearchPanel({
  editor,
  search,
  position,
  root,
}: {
  readonly editor: Editor;
  readonly search: SearchController;
  readonly position: CSSProperties;
  readonly root: RefObject<HTMLDivElement | null>;
}): ReactNode {
  const [query, setQuery] = useState(search.state?.query ?? "");
  const [current, setCurrent] = useState<Id | null>(null);
  const scene = useSyncExternalStore(
    useCallback((listener) => editor.session.subscribe(listener), [editor]),
    () => editor.session.snapshot().scene,
  );
  const matches = useMemo(
    () => searchScene(scene, query, (type) => editor.shape(type)),
    [editor, query, scene],
  );
  const area = useVisualArea();
  const style = {
    ...position,
    "--search-visible-height": `${String(area.height)}px`,
    "--search-keyboard": `${String(area.bottom)}px`,
  } as CSSProperties;
  const heading = useId();
  const inputId = useId();
  const listId = useId();
  const optionId = (id: Id): string =>
    `${listId}-${id.replace(/[^a-z0-9]/giu, (char) => `_${(char.codePointAt(0) ?? 0).toString(16)}_`)}`;
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const composing = useRef(false);
  const active = matches.findIndex(({ id }) => id === current);
  const highlighted = matches[active];

  return (
    <Popover
      container={root}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        input.current?.focus({ preventScroll: true });
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
      }}
    >
      <section
        role="dialog"
        aria-labelledby={heading}
        className="blanco-search-panel"
        style={style}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape" && !composing.current && !event.nativeEvent.isComposing) {
            event.preventDefault();
            search.back();
          }
        }}
      >
        <header className="blanco-search-heading">
          <h2 id={heading}>Search board</h2>
          <Button
            variant="ghost"
            className="blanco-ui-icon-button"
            aria-label="Close search"
            onClick={search.back}
          >
            <Icon icon={X} />
          </Button>
        </header>

        <Input
          ref={input}
          id={inputId}
          type="search"
          aria-labelledby={heading}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={matches.length > 0}
          aria-controls={matches.length ? listId : undefined}
          aria-activedescendant={highlighted ? optionId(highlighted.id) : undefined}
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            setCurrent(null);
          }}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          onKeyDown={(event) => {
            if (composing.current || event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              const match = highlighted ?? matches[0];
              if (match) {
                event.preventDefault();
                search.choose(match, query);
              }
            } else if (matches.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
              event.preventDefault();
              const index =
                event.key === "ArrowDown"
                  ? Math.min(active + 1, matches.length - 1)
                  : active < 0
                    ? matches.length - 1
                    : Math.max(active - 1, 0);
              const next = matches[index];
              if (next) {
                setCurrent(next.id);
                list.current?.children.item(index)?.scrollIntoView({ block: "nearest" });
              }
            }
          }}
        />
        <p role="status" aria-live="polite">
          {query.trim() &&
            (matches.length === 1 ? "1 result" : `${String(matches.length)} results`)}
        </p>
        {matches.length > 0 ? (
          <ul ref={list} id={listId} role="listbox" aria-label="Search results">
            {matches.map((match) => (
              <li
                id={optionId(match.id)}
                key={match.id}
                role="option"
                aria-selected={match.id === highlighted?.id}
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  search.choose(match, query);
                }}
              >
                <strong>{match.name}</strong>
                <span>
                  {objectTypeLabel(match.type)} · {match.section ?? "No section"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          query.trim() && <p>Nothing on this board matches.</p>
        )}
      </section>
    </Popover>
  );
}
