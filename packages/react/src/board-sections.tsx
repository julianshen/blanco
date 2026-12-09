import { Dialog, DialogTitle } from "./ui/dialog";
import { sectionGroups, type Editor, type ViewState } from "@blanco/editor";
import {
  applyTransform,
  pointsBounds,
  poseCorners,
  unionBounds,
  worldTransformOf,
  type Bounds,
} from "@blanco/geometry";
import type { Id, Pose, Scene, SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";
import { X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { frameWorkspace } from "./workspace-camera";
import { boardElements, useHeaderClearance } from "./board-dom";
import { useClearChipPlacement } from "./floating-placement";
import { usePhoneLayout, useVisualArea } from "./phone-layout";
import { useFocusTargets } from "./focus-targets";
import { SectionList, sectionName, useSectionScene } from "./section-list";
import { Button, Icon } from "./ui/button";

interface SectionsController {
  readonly mode: "closed" | "list" | "focused" | "present";
  readonly panel: "outline" | "sections";
  readonly target: Id | null;
  readonly open: (trigger?: HTMLElement) => void;
  readonly openObjectList: (trigger?: HTMLElement) => void;
  readonly focus: (id: Id) => void;
  readonly list: () => void;
  readonly close: () => void;
  readonly dismiss?: () => void;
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

const OUTLINE_INSET = size.space["4"];
const OUTLINE_WIDTH = size["inspector.width"] + size.space["6"];
const OUTLINE_GAP = size.space["3"];

function outlineBounds(editor: Editor, scene: Scene, ids: readonly Id[]): Bounds | null {
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  const boxes: Bounds[] = [];
  for (const id of ids) {
    const node: SceneNode | undefined = byId.get(id);
    if (!node) continue;
    const chain: Pose[] = [];
    const seen = new Set<Id>();
    let current: SceneNode | undefined = node;
    while (current) {
      if (seen.has(current.id)) break;
      seen.add(current.id);
      chain.unshift(current.pose);
      current = current.parentId === null ? undefined : byId.get(current.parentId);
    }
    const shape = editor.shape(node.type);
    const local =
      shape?.v === node.v
        ? shape.geometry.bounds(node)
        : { x: 0, y: 0, w: node.pose.w, h: node.pose.h, r: 0 };
    const transform = worldTransformOf(chain);
    const box = pointsBounds(poseCorners(local).map((point) => applyTransform(transform, point)));
    if (box) boxes.push(box);
  }
  return unionBounds(boxes);
}

function revealOutline(editor: Editor, root: RefObject<HTMLDivElement | null>): void {
  const stage = boardElements(root.current, "[data-blanco-stage]")[0];
  if (!stage || stage.clientWidth <= 0) return;
  const scene = editor.session.snapshot().scene;
  const view = editor.view();
  const ids = scene.nodes.map(({ id }) => id);
  const bounds = outlineBounds(editor, scene, ids);
  if (!bounds) return;
  const camera = view.camera;
  const panelRight = OUTLINE_INSET + OUTLINE_WIDTH + OUTLINE_GAP;
  const margin = size.space["3"];
  const left = bounds.minX * camera.zoom + camera.offsetX;
  const shift = panelRight + margin - left;
  if (shift <= 0) return;
  editor.execute(
    "core.view.set",
    {
      camera: { ...camera, offsetX: camera.offsetX + shift },
      selection: [...view.selection],
    },
    "menu",
  );
}

export function useSectionsController(
  editor: Editor,
  root: RefObject<HTMLDivElement | null>,
  stopFollowing: (() => boolean) | undefined,
): SectionsController {
  const phone = usePhoneLayout();
  const [location, setLocation] = useState<{ readonly target: Id | null } | null>(null);
  const [panel, setPanel] = useState<SectionsController["panel"]>("outline");
  const cursor = usePresentation(editor);
  const saved = useRef<Pick<ViewState, "camera" | "selection"> | null>(null);
  const outlineCamera = useRef<ViewState["camera"] | null>(null);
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
    outlineCamera.current = next === "outline" ? { ...editor.view().camera } : null;
    setPanel(next);
    setLocation({ target: null });
    // Without a selected object, retain the board overview. Selected objects use the measured panel bounds.
    if (next === "outline" && !phone && !editor.view().selection.length)
      revealOutline(editor, root);
  };
  const close = (focus: boolean): void => {
    if (cursor) {
      editor.execute("core.sections.present", { action: "exit" }, "menu");
    }
    restore();
    const camera = outlineCamera.current;
    outlineCamera.current = null;
    returningFocus.current = focus;
    if (!focus) opener.current = null;
    setLocation(null);
    if (camera) {
      editor.execute(
        "core.view.set",
        { camera: { ...camera }, selection: [...editor.view().selection] },
        "menu",
      );
    }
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
    close: () => {
      close(true);
    },
    dismiss: () => {
      close(false);
    },
    present() {
      stopFollowing?.();
      editor.execute("core.sections.present", { action: "start" }, "menu");
    },
  };
}

export function SectionsTrigger(): ReactNode {
  const sections = useSections();
  return (
    <button
      type="button"
      className="blanco-sections-trigger"
      data-blanco-sections-trigger=""
      aria-haspopup="dialog"
      aria-expanded={sections.mode !== "closed"}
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
  const focusedRef = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const panelTitle = useId();
  const isOutline = sections.panel === "outline";
  const reframes = useRef(0);
  const framed = useRef(false);
  const focused = sections.mode === "focused" ? sections.target : null;
  const focusedIds = useMemo(() => (focused ? new Set([focused]) : undefined), [focused]);
  const focusedStyle = useClearChipPlacement(
    focusedRef,
    root,
    editor,
    sections.mode === "focused",
    clearance,
    focusedIds,
    () => !framed.current && reframes.current < 4,
  );

  useLayoutEffect(() => {
    if (sections.mode === "present") {
      heading.current?.focus({ preventScroll: true });
    }
  }, [sections.mode]);

  useEffect(() => {
    reframes.current = 0;
    framed.current = false;
    if (!focused) return;
    const stage = boardElements(root.current, "[data-blanco-stage]")[0];
    if (stage)
      return frameWorkspace(editor, stage, focused, () => {
        framed.current = true;
      });
    editor.execute("core.select.set", { ids: [focused] }, "menu");
    if (!focusTargets?.focus(editor, focused)) back.current?.focus();
  }, [editor, focusTargets, focused, root]);

  useEffect(() => {
    if (!focused || !focusedStyle || reframes.current >= 4) return;
    reframes.current += 1;
    const stage = boardElements(root.current, "[data-blanco-stage]")[0];
    if (!stage) return;
    return frameWorkspace(editor, stage, focused, () => {
      framed.current = true;
    });
  }, [editor, focused, focusedStyle, root]);

  useLayoutEffect(() => {
    if (!phone && sections.mode === "list")
      (isOutline ? input.current : heading.current)?.focus({ preventScroll: true });
  }, [isOutline, phone, sections.mode]);

  if (sections.mode === "focused") {
    return (
      <div
        ref={focusedRef}
        className="blanco-sections-focused"
        style={
          {
            "--blanco-outline-clearance": `${String(clearance)}px`,
            ...focusedStyle,
          } as CSSProperties
        }
      >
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
  const title = (
    <h2 {...(!phone ? { id: panelTitle } : {})} ref={heading} tabIndex={-1}>
      {isOutline ? "Board outline" : "Sections"}
    </h2>
  );
  const panel = (
    <section
      {...(!phone ? { role: "dialog", "aria-labelledby": panelTitle } : {})}
      className={isOutline ? "blanco-sections-panel blanco-board-outline" : "blanco-sections-panel"}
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
        {phone ? <DialogTitle>{title}</DialogTitle> : title}
        <Button
          variant="secondary"
          disabled={!groups.some(({ section }) => section)}
          onClick={sections.present}
        >
          Present
        </Button>
        <Button
          variant="ghost"
          className="blanco-ui-icon-button"
          aria-label="Close"
          onClick={sections.close}
        >
          <Icon icon={X} />
        </Button>
      </header>
      <SectionList
        onFocusObject={sections.focus}
        {...(isOutline ? { outline: { input, query, setQuery } } : {})}
      />
    </section>
  );
  if (!phone) return panel;
  return (
    <Dialog
      container={root}
      open
      onOpenChange={(open) => {
        if (!open) sections.close();
      }}
      onEscapeKeyDown={(event) => {
        if (event.isComposing) event.preventDefault();
      }}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        heading.current?.focus({ preventScroll: true });
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
      }}
    >
      {panel}
    </Dialog>
  );
}
