import { Button, Icon } from "./ui/button";
import { Popover } from "./ui/popover";
import {
  searchScene,
  searchTargetCenter,
  type Camera,
  type Editor,
  type SearchMatch,
} from "@blanco/editor";
import type { Id } from "@blanco/model";
import {
  createContext,
  useCallback,
  useContext,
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
import { X } from "lucide-react";
import { boardElements, useHeaderClearance } from "./board-dom";
import { useFocusTargets } from "./focus-targets";
import { useVisualArea } from "./phone-layout";

export const searchKey = "/";

type SearchState =
  { readonly kind: "query" } | { readonly kind: "result"; readonly match: SearchMatch };
interface SearchController {
  readonly state: SearchState | null;
  readonly open: () => void;
  readonly choose: (match: SearchMatch) => void;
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
    if (state?.kind === "result" && saved) {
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
    open() {
      if (state) return;
      const { camera, selection } = editor.view();
      const active = document.activeElement;
      previous.current = {
        camera,
        selection,
        opener: active instanceof HTMLElement ? active : null,
      };
      setState({ kind: "query" });
    },
    choose(match) {
      setState({ kind: "result", match });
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
      onClick={search.open}
    >
      Search
    </button>
  );
}

function typeLabel(type: string): string {
  const label = type.replace(/^(?:core|blanco)\./u, "").replace(/[._-]/gu, " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function sectionLabel(section: string | null): string {
  return section === null ? "No section" : `Section: ${section}`;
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
  const clear = useHeaderClearance(root);
  const position = { "--search-header-bottom": `${String(clear)}px` } as CSSProperties;

  useLayoutEffect(() => {
    if (!match) return;
    stopFollowing?.();
    const canvas = boardElements(root.current, "[data-blanco-stage]")[0];
    // The host may expose its own focus target instead of mounting Board.Canvas.
    if (!canvas) {
      editor.execute("core.select.set", { ids: [match.id] }, "menu");
      if (!focusTargets?.focus(editor, match.id)) back.current?.focus();
      return;
    }
    const center = searchTargetCenter(editor.session.snapshot().scene, match.id, (type) =>
      editor.shape(type),
    );
    if (!center) {
      back.current?.focus();
      return;
    }
    const { zoom } = editor.view().camera;
    const { width, height } = canvas.getBoundingClientRect();
    const result = editor.execute(
      "core.view.set",
      {
        camera: {
          zoom,
          offsetX: width / 2 - center.x * zoom,
          offsetY: height / 2 - center.y * zoom,
        },
        selection: [match.id],
      },
      "menu",
    );
    if (!result.ok) {
      editor.execute("core.select.set", { ids: [match.id] }, "menu");
      editor.execute("core.view.fit", { target: "selection" }, "menu");
    }
    canvas.focus({ preventScroll: true });
  }, [editor, focusTargets, match, root, stopFollowing]);

  if (match) {
    return (
      <section className="blanco-search-result" style={position} aria-label="Search result">
        <button type="button" ref={back} onClick={search.back}>
          Back
        </button>
        <div role="status">
          <strong>{match.name}</strong>
          <span>{sectionLabel(match.section)}</span>
        </div>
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
  const [query, setQuery] = useState("");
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
        <label htmlFor={inputId}>Search board</label>
        <input
          ref={input}
          id={inputId}
          type="search"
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
                search.choose(match);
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
                  search.choose(match);
                }}
              >
                <strong>{match.name}</strong>
                <span>
                  {typeLabel(match.type)} · {match.section ?? "No section"}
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
