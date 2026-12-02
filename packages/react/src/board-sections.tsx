import { Dialog, DialogTitle } from "./ui/dialog";
import { sectionGroups, type Editor, type ViewState } from "@blanco/editor";
import type { Id } from "@blanco/model";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { boardElements, useHeaderClearance } from "./board-dom";
import { usePhoneLayout, useVisualArea } from "./phone-layout";
import { useSearchState } from "./board-search";
import { useFocusTargets } from "./focus-targets";
import { SectionList, sectionName, useSectionScene } from "./section-list";

interface SectionsController {
  readonly mode: "closed" | "list" | "focused" | "present";
  readonly panel: "outline" | "sections";
  readonly target: Id | null;
  readonly open: (trigger?: HTMLElement) => void;
  readonly openObjectList: (trigger?: HTMLElement) => void;
  readonly focus: (id: Id) => void;
  readonly list: () => void;
  readonly close: () => void;
  readonly present: () => void;
}

export const SectionsContext = createContext<SectionsController | null>(null);

export function useSections(): SectionsController {
  const sections = useContext(SectionsContext);
  if (!sections) throw new Error("BoardProvider is missing");
  return sections;
}

/** Canvas navigation target for a host with an alternate diagram view. */
export function useBoardSectionTarget(): Id | null {
  return useSections().target;
}

function usePresentation(editor: Editor) {
  return useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    () => editor.view().presentation,
  );
}

export function useSectionsController(
  editor: Editor,
  root: RefObject<HTMLDivElement | null>,
  stopFollowing: (() => boolean) | undefined,
): SectionsController {
  const [location, setLocation] = useState<{ readonly target: Id | null } | null>(null);
  const [panel, setPanel] = useState<SectionsController["panel"]>("outline");
  const cursor = usePresentation(editor);
  const saved = useRef<Pick<ViewState, "camera" | "selection"> | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const returningFocus = useRef(false);
  useEffect(() => {
    if (location || cursor || !returningFocus.current) return;
    returningFocus.current = false;
    const active = opener.current;
    opener.current = null;
    if (active?.isConnected && active.getClientRects().length) {
      active.focus({ preventScroll: true });
    } else {
      boardElements(root.current, "[data-blanco-sections-trigger], [data-blanco-phone-more]")
        .find((button) => button.getClientRects().length)
        ?.focus({ preventScroll: true });
    }
  }, [cursor, location, root]);
  const restore = () => {
    if (!saved.current) return;
    const { camera, selection } = saved.current;
    editor.execute("core.view.set", { camera: { ...camera }, selection: [...selection] }, "menu");
    saved.current = null;
  };
  const openPanel = (next: SectionsController["panel"], trigger?: HTMLElement): void => {
    if (location || cursor) return;
    const active = document.activeElement;
    opener.current = trigger ?? (active instanceof HTMLElement ? active : null);
    setPanel(next);
    setLocation({ target: null });
  };
  return {
    mode: cursor ? "present" : location === null ? "closed" : location.target ? "focused" : "list",
    panel,
    target: cursor?.id ?? location?.target ?? null,
    open(trigger) {
      openPanel("outline", trigger);
    },
    openObjectList(trigger) {
      openPanel("sections", trigger);
    },
    focus(id) {
      stopFollowing?.();
      const { camera, selection } = editor.view();
      saved.current = { camera, selection };
      setLocation({ target: id });
    },
    list() {
      restore();
      setLocation({ target: null });
    },
    close() {
      if (cursor) {
        editor.execute("core.sections.present", { action: "exit" }, "menu");
      }
      restore();
      returningFocus.current = true;
      setLocation(null);
    },
    present() {
      stopFollowing?.();
      editor.execute("core.sections.present", { action: "start" }, "menu");
    },
  };
}

export function SectionsTrigger(): ReactNode {
  const sections = useSections();
  const search = useSearchState();
  return (
    <button
      type="button"
      className="blanco-sections-trigger"
      data-blanco-sections-trigger=""
      aria-haspopup="dialog"
      aria-expanded={sections.mode !== "closed"}
      disabled={search.state !== null}
      onClick={(event) => {
        sections.openObjectList(event.currentTarget);
      }}
    >
      Sections
    </button>
  );
}

export function SectionsOverlay({
  editor,
  root,
}: {
  readonly editor: Editor;
  readonly root: RefObject<HTMLDivElement | null>;
}): ReactNode {
  const sections = useSections();
  const scene = useSectionScene(editor);
  const groups = useMemo(() => sectionGroups(scene), [scene]);
  const phone = usePhoneLayout();
  const visualArea = useVisualArea();
  const clearance = useHeaderClearance(root);
  const cursor = usePresentation(editor);
  const focusTargets = useFocusTargets();
  const heading = useRef<HTMLHeadingElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const isOutline = sections.panel === "outline";
  const focused = sections.mode === "focused" ? sections.target : null;

  useLayoutEffect(() => {
    if (sections.mode === "present") {
      heading.current?.focus({ preventScroll: true });
    }
  }, [sections.mode]);

  useEffect(() => {
    if (!focused) return;
    const stage = boardElements(root.current, "[data-blanco-stage]")[0];
    if (editor.execute("core.view.frame", { id: focused }, "menu").ok && stage) {
      stage.focus({ preventScroll: true });
    } else {
      editor.execute("core.select.set", { ids: [focused] }, "menu");
      if (!focusTargets?.focus(editor, focused)) back.current?.focus();
    }
  }, [editor, focusTargets, focused, root]);

  if (sections.mode === "focused") {
    return (
      <div className="blanco-sections-focused">
        <button type="button" ref={back} onClick={sections.list}>
          {isOutline ? "Back to outline" : "Back to sections"}
        </button>
      </div>
    );
  }
  if (cursor) {
    const index = cursor.order.indexOf(cursor.id);
    const current = groups.find(({ section }) => section?.id === cursor.id)?.section;
    const step = (action: "next" | "previous") => {
      editor.execute("core.sections.present", { action }, "menu");
    };
    return (
      <section className="blanco-sections-present" aria-label="Present sections">
        <h2 role="status" tabIndex={-1} ref={heading}>
          <span>
            Section {index + 1} of {cursor.order.length}
          </span>
          {current && <strong>{sectionName(current)}</strong>}
        </h2>
        <div role="group" aria-label="Presentation controls">
          <button
            type="button"
            aria-disabled={index === 0}
            onClick={() => {
              step("previous");
            }}
          >
            Previous
          </button>
          <button
            type="button"
            aria-disabled={index + 1 === cursor.order.length}
            onClick={() => {
              step("next");
            }}
          >
            Next
          </button>
          <button type="button" onClick={sections.close}>
            Exit
          </button>
        </div>
      </section>
    );
  }
  return (
    <Dialog
      container={root}
      open
      modal={phone}
      onOpenChange={(open) => {
        if (!open) sections.close();
      }}
      onEscapeKeyDown={(event) => {
        if (event.isComposing || !phone) event.preventDefault();
      }}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        (isOutline && !phone ? input.current : heading.current)?.focus({ preventScroll: true });
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
      }}
    >
      <section
        className={
          isOutline ? "blanco-sections-panel blanco-board-outline" : "blanco-sections-panel"
        }
        style={
          isOutline
            ? ({
                "--blanco-outline-clearance": `${String(clearance)}px`,
                "--blanco-outline-viewport-height": `${String(visualArea.height)}px`,
                "--blanco-outline-keyboard": `${String(visualArea.bottom)}px`,
              } as CSSProperties)
            : undefined
        }
        onKeyDown={(event) => {
          if (
            !phone &&
            event.key === "Escape" &&
            !event.nativeEvent.isComposing &&
            !event.defaultPrevented
          ) {
            event.preventDefault();
            sections.close();
          }
        }}
      >
        <header>
          <DialogTitle>
            <h2 ref={heading} tabIndex={-1}>
              {isOutline ? "Board outline" : "Sections"}
            </h2>
          </DialogTitle>
          <button
            type="button"
            disabled={!groups.some(({ section }) => section)}
            onClick={sections.present}
          >
            Present
          </button>
          <button
            type="button"
            aria-label={isOutline ? "Close board outline" : "Close sections"}
            onClick={sections.close}
          >
            Close
          </button>
        </header>
        <SectionList
          onFocusObject={sections.focus}
          {...(isOutline ? { outline: { input, query, setQuery } } : {})}
        />
      </section>
    </Dialog>
  );
}
