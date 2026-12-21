import { isShapeType } from "./shape-choices";
import { ObjectLinkIcons } from "./object-link-icons";
import { DimensionsOverlay } from "./dimensions-overlay";
import { SearchTrigger } from "./board-search";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import type { ComponentProps, CSSProperties, ReactNode, RefObject } from "react";
import { groupTarget, type Editor } from "@blanco/editor";
import { clientToWorld, worldTransformOf, isOutlineShape, shapeLabelBox } from "@blanco/geometry";
import {
  closedFill,
  createSceneIndex,
  createStage,
  hitTest,
  stickyFill,
  readableInk,
} from "@blanco/konva";
import { textKey } from "@blanco/model";
import type { NodeTextAddress, Pose, Problem, Scene, SceneNode } from "@blanco/model";
import { color, font, size, type as typography } from "@blanco/theme";
import { canWriteWithRole, useBoardContext } from "./board-provider";
import { CopyDraftText, draftReason, rejectedOutline, useDrafts } from "./drafts";
import { Header, Toolbar, useBoardPanel } from "./board-chrome";
import { boardElements } from "./board-dom";
import { editableNode, EDIT_TEXT_ID, nextSticky } from "./canvas-editing";
import { placeTypeForTool } from "./place-tool";
import { EmptyBoard } from "./empty-board";
import { Inspector } from "./panels";
import { ObjectList } from "./section-list";
import { SectionsTrigger } from "./board-sections";
import { bindTextInput } from "./text-input";
import type { BoardComponents } from "./contracts";
import { usePhoneLayout } from "./phone-layout";
import { usePhoneWorkspace } from "./phone-workspace";
import { bindPhoneTouches } from "./phone-touch";
import { FollowingFrame } from "./presence-ui";
import { PhoneToolbar } from "./phone-toolbar";
import { TidyHandles } from "./tidy-handles";
import { PhoneResizeHandles } from "./phone-resize-handles";
import { QuickAddHandles } from "./quick-add";
import { SelectionBar } from "./selection-bar";

function hideText(node: SceneNode, focus: NodeTextAddress): SceneNode {
  return node.id === focus.nodeId
    ? { ...node, texts: { ...node.texts, [textKey(focus)]: "" } }
    : node;
}

/** The stage sees the editable label blanked while the session and text binding keep the real data. */
function displayEditor(editor: Editor): Editor {
  const session = editor.session;
  return {
    ...editor,
    session: {
      boardId: session.boardId,
      get role() {
        return session.role;
      },
      capabilities: session.capabilities,
      assets: session.assets,
      ...(session.exportPolicy ? { exportPolicy: session.exportPolicy } : {}),
      ...(session.history ? { history: session.history } : {}),
      ...(session.presence ? { presence: session.presence } : {}),
      ...(session.resources ? { resources: session.resources } : {}),
      ...(session.drafts ? { drafts: session.drafts } : {}),
      subscribe: (listener) => session.subscribe(listener),
      subscribeStatus: (listener) => session.subscribeStatus(listener),
      status: () => session.status(),
      submit: (ops, options) => session.submit(ops, options),
      text: (address) => session.text(address),
      close: () => session.close(),
      snapshot() {
        const snapshot = session.snapshot();
        const focus = editor.view().focus;
        return focus && "nodeId" in focus
          ? {
              ...snapshot,
              scene: {
                ...snapshot.scene,
                nodes: snapshot.scene.nodes.map((node) => hideText(node, focus)),
              },
            }
          : snapshot;
      },
    },
    preview() {
      const preview = editor.preview(),
        focus = editor.view().focus;
      return preview && focus && "nodeId" in focus
        ? { ...preview, nodes: preview.nodes.map((node) => hideText(node, focus)) }
        : preview;
    },
  };
}

function worldStyle(
  scene: Scene,
  node: SceneNode,
  camera: ReturnType<Editor["view"]>["camera"],
  stickyHeight?: number,
): CSSProperties {
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  const chain: Pose[] = [];
  let current: SceneNode | undefined = node;
  // The caller admits a node only after checking its ancestor chain.
  while (current) {
    chain.push(current.pose);
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }
  const [a, b, c, d, x, y] = worldTransformOf(chain.reverse());
  const { zoom, offsetX, offsetY } = camera;
  if (node.type === "core.section") {
    const title = typography.frameTitle;
    const height = title.size * title.lineHeight;
    const rise = size["frame.titleGap"] + height;
    return {
      position: "absolute",
      left: 0,
      top: 0,
      transformOrigin: "0 0",
      transform: `matrix(${[a, b, c, d, x * zoom + offsetX - c * rise, y * zoom + offsetY - d * rise].join(",")})`,
      width: node.pose.w * zoom,
      height,
      boxSizing: "border-box",
      resize: "none",
      overflow: "hidden",
      padding: 0,
      margin: 0,
      border: 0,
      fontFamily: font.ui,
      fontWeight: title.weight,
      fontSize: title.size,
      lineHeight: title.lineHeight,
      color: color["action.primary"],
      background: color["surface.canvas"],
      outline: `${String(size["selection.outline"])}px solid ${color["focus.ring"]}`,
      outlineOffset: size["selection.outline"],
    };
  }
  const inscribed = isOutlineShape(node.type);
  const box = inscribed
    ? shapeLabelBox(node.type, node.pose.w, node.pose.h)
    : { x: 0, y: 0, w: node.pose.w, h: node.pose.h };
  const left = (x + a * box.x + c * box.y) * zoom + offsetX;
  const top = (y + b * box.x + d * box.y) * zoom + offsetY;
  const stickyColor = node.props["color"];
  const footer =
    node.createdBy === undefined ? 0 : typography.metadata.size * typography.metadata.lineHeight;
  return {
    position: "absolute",
    left: 0,
    top: 0,
    transformOrigin: "0 0",
    transform: `matrix(${[a * zoom, b * zoom, c * zoom, d * zoom, left, top].join(",")})`,
    width: box.w,
    height: box.h,
    boxSizing: "border-box",
    resize: "none",
    fontFamily: font.ui,
    fontSize: typography["canvas.m"].size,
    lineHeight: typography["canvas.m"].lineHeight,
    color: color["text.primary"],
    background: color["surface.panel"],
    border: `1px solid ${color["focus.ring"]}`,
    padding: size.space["3"],
    ...(isShapeType(node.type)
      ? {
          textAlign: "center" as const,
          color: closedFill(node.props).ink,
          background: "transparent",
          padding: inscribed ? 0 : size["shape.labelInset"],
          border: 0,
          outline: `1px solid ${color["focus.ring"]}`,
        }
      : {}),
    ...(stickyHeight === undefined
      ? {}
      : {
          height: stickyHeight,
          padding: size["sticky.padding"],
          paddingBottom: size["sticky.padding"] + footer,
          fontSize: typography.note.size,
          lineHeight: typography.note.lineHeight,
          background: stickyFill(stickyColor),
          color: readableInk(stickyFill(stickyColor)),
          backgroundClip: "content-box",
          border: 0,
          outline: `1px solid ${color["focus.ring"]}`,
        }),
  };
}

function FieldEditor({
  editor,
  address,
  style,
  deleted,
  stage,
  mobile,
  close,
  onProblem,
}: {
  readonly editor: Editor;
  readonly address: NodeTextAddress;
  readonly style: CSSProperties;
  readonly deleted: boolean;
  readonly mobile: boolean;
  readonly stage: RefObject<HTMLElement | null>;
  readonly close: (restoreFocus: boolean) => void;
  readonly onProblem: ((problem: Problem) => void) | undefined;
}): ReactNode {
  const input = useRef<HTMLTextAreaElement>(null);
  const deletedLabel = useId();
  const { presence } = useBoardContext();
  const callbacks = useRef({ close, onProblem });
  useLayoutEffect(() => {
    callbacks.current = { close, onProblem };
  }, [close, onProblem]);
  const { nodeId, partId, field } = address;
  useLayoutEffect(() => {
    const element = input.current;
    if (!element || deleted) return;
    const binding = editor.session.text({
      nodeId,
      field,
      ...(partId === undefined ? {} : { partId }),
    });
    return bindTextInput(
      element,
      binding,
      (restore) => {
        callbacks.current.close(restore);
      },
      (problem) => {
        callbacks.current.onProblem?.(problem);
      },
      {
        ...(presence ? { presence, decoratePresence: false } : {}),
        ...(field === "body" &&
        editor.session
          .snapshot()
          .scene.nodes.some((n) => n.id === nodeId && n.type === "core.sticky")
          ? {
              nextSticky: () => {
                nextSticky(
                  editor,
                  nodeId,
                  (id) => {
                    editor.execute(EDIT_TEXT_ID, id, "keyboard");
                  },
                  callbacks.current.onProblem,
                );
              },
            }
          : {}),
        selectAll: field === "title",
        enterCommits: field === "title",
        isDeleted: () =>
          !!editor.session.drafts &&
          !editor.session.snapshot().scene.nodes.some((node) => node.id === nodeId),
      },
    );
  }, [editor, nodeId, partId, field, presence, deleted]);
  const area = usePhoneWorkspace(stage, mobile);
  useLayoutEffect(() => {
    const field = input.current;
    if (!field || !area || !stage.current || !area.height || !area.width) return;
    const rect = field.getBoundingClientRect(),
      origin = stage.current.getBoundingClientRect();
    const gap = size.space["2"];
    const left = origin.x + area.x + gap,
      top = origin.y + area.y + gap;
    const right = left + area.width - 2 * gap,
      bottom = top + area.height - 2 * gap;
    const dx =
      rect.left < left
        ? left - rect.left
        : Math.max(Math.min(0, right - rect.right), left - rect.left);
    const dy =
      rect.top < top ? top - rect.top : Math.max(Math.min(0, bottom - rect.bottom), top - rect.top);
    if (dx || dy) editor.execute("core.view.pan", { dx, dy }, "touch");
  }, [editor, stage, area]);
  const centred = style.textAlign === "center";
  const fieldElement = (
    <textarea
      ref={input}
      aria-label="Edit text"
      style={
        centred
          ? {
              width: "100%",
              maxHeight: "100%",
              fieldSizing: "content",
              padding: 0,
              border: 0,
              margin: 0,
              outline: 0,
              resize: "none",
              font: "inherit",
              textAlign: "inherit",
              color: "inherit",
              background: "transparent",
            }
          : style
      }
      readOnly={deleted}
      aria-describedby={deleted ? deletedLabel : undefined}
    />
  );
  return (
    <>
      {centred ? (
        <div
          style={{
            ...style,
            display: "grid",
            alignItems: "center",
            gridTemplateRows: "minmax(0, 1fr)",
          }}
        >
          {fieldElement}
        </div>
      ) : (
        fieldElement
      )}
      {deleted && (
        <div
          style={{
            position: "absolute",
            insetBlockEnd: size.space["2"],
            insetInlineEnd: size.space["2"],
            background: color["surface.panel"],
            outline: rejectedOutline,
            padding: size.space["2"],
          }}
        >
          <strong id={deletedLabel}>Deleted</strong>
          <CopyDraftText
            read={() => input.current?.value ?? ""}
            select={() => input.current?.select()}
          />
          <button
            type="button"
            onClick={() => {
              close(true);
            }}
          >
            Done
          </button>
        </div>
      )}
    </>
  );
}

function DraftMarks({
  editor,
  scene,
  camera,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly camera: ReturnType<Editor["view"]>["camera"];
}): ReactNode {
  const drafts = useDrafts(editor.session.drafts);
  const reasons = useMemo(() => {
    const affected = new Map<string, string>();
    for (const draft of drafts)
      for (const id of draft.affected) affected.set(id, draftReason(draft));
    return affected;
  }, [drafts]);

  const edgeBounds = useMemo(() => {
    const edges = scene.edges.filter(({ id }) => reasons.has(id));
    if (!edges.length) return [];
    const index = createSceneIndex((type) => editor.shape(type));
    try {
      index.update(scene);
      return edges.flatMap(({ id }) => {
        const record = index.get(id);
        return record ? [{ id, bounds: record.worldBounds }] : [];
      });
    } finally {
      index.dispose();
    }
  }, [editor, reasons, scene]);

  if (!reasons.size) return null;
  const props = { pointerEvents: "none", outline: rejectedOutline, position: "absolute" } as const;
  const tag = (reason: string | undefined): ReactNode => (
    <span style={{ background: color["surface.panel"], color: color["text.danger"] }}>
      {reason}
    </span>
  );
  return (
    <>
      {scene.nodes
        .filter(({ id }) => reasons.has(id))
        .map((node) => {
          const { transform, width, height } = worldStyle(scene, node, camera);
          return (
            <div
              key={node.id}
              data-blanco-rejected={node.id}
              style={{
                ...props,
                left: 0,
                top: 0,
                transformOrigin: "0 0",
                transform,
                width,
                height,
              }}
            >
              {tag(reasons.get(node.id))}
            </div>
          );
        })}
      {edgeBounds.map(({ id, bounds }) => (
        <div
          key={id}
          data-blanco-rejected={id}
          style={{
            ...props,
            left: bounds.minX * camera.zoom + camera.offsetX,
            top: bounds.minY * camera.zoom + camera.offsetY,
            width: (bounds.maxX - bounds.minX) * camera.zoom,
            height: (bounds.maxY - bounds.minY) * camera.zoom,
          }}
        >
          {tag(reasons.get(id))}
        </div>
      ))}
    </>
  );
}

/** [draft] Canvas hosts one stage and a node's primary text field in a DOM overlay. */
function Canvas({
  className,
  autoFocus = false,
  selectionBar = true,
}: ComponentProps<BoardComponents["Canvas"]>): ReactNode {
  const { editor, role, onProblem, clearTextFocus, phone, presence, selectTool } =
    useBoardContext();
  const phoneLayout = usePhoneLayout();
  const stage = useRef<HTMLDivElement>(null);
  const openingFocus = useRef(false);
  useLayoutEffect(() => {
    const element = stage.current;
    if (
      !autoFocus ||
      !element ||
      element.ownerDocument.activeElement !== element.ownerDocument.body
    )
      return;
    element.focus({ preventScroll: true });
    openingFocus.current = element.ownerDocument.activeElement === element;
  }, [autoFocus, editor]);
  const canvasReporter = useRef(onProblem);
  useLayoutEffect(() => {
    canvasReporter.current = onProblem;
  }, [onProblem]);
  const session = editor.session;
  const view = useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    useCallback(() => editor.view(), [editor]),
  );
  const scene = useSyncExternalStore(
    useCallback((listener) => session.subscribe(listener), [session]),
    useCallback(() => session.snapshot().scene, [session]),
  );
  const status = useSyncExternalStore(
    useCallback((listener) => session.subscribeStatus(listener), [session]),
    useCallback(() => session.status().kind, [session]),
  );
  const writable =
    canWriteWithRole(role, undefined) &&
    status !== "read-only" &&
    status !== "opening" &&
    status !== "closed";
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    let dismissingPenPopover = false;
    const detectPenPopover = (event: PointerEvent): void => {
      const board = element.closest("[data-blanco-board]");
      dismissingPenPopover =
        event.target instanceof Node &&
        element.contains(event.target) &&
        Boolean(board?.querySelector(".blanco-dock .blanco-pen-panel"));
    };
    const stopForPenPopover = (event: PointerEvent): void => {
      if (!dismissingPenPopover) return;
      dismissingPenPopover = false;
      event.stopImmediatePropagation();
    };
    if (!phoneLayout) {
      window.addEventListener("pointerdown", detectPenPopover, true);
      element.addEventListener("pointerdown", stopForPenPopover, true);
    }
    const unbind = phoneLayout ? bindPhoneTouches(element, editor, phone) : undefined;
    const binding = createStage(element, displayEditor(editor), {
      ...(phoneLayout
        ? { connectorHandlesEnabled: () => phone.read().mode === "select" }
        : { connectorSelectTool: selectTool }),
      ...(editor.session.creatorName ? { creatorName: editor.session.creatorName } : {}),
      stickyBodyForLayout: (id) =>
        editor.session.snapshot().scene.nodes.find((node) => node.id === id)?.texts["body"],
      ...(presence
        ? {
            presence,
            ...(phoneLayout
              ? {
                  presenceTopInset: () => {
                    const board = element.closest<HTMLElement>("[data-blanco-board]");
                    const header = boardElements(board, ".blanco-header")[0];
                    return header
                      ? Math.max(
                          0,
                          header.getBoundingClientRect().bottom -
                            element.getBoundingClientRect().top,
                        )
                      : 0;
                  },
                }
              : {}),
            onViewport: (viewport) => {
              presence.viewport(viewport);
            },
          }
        : {}),
      onProblem(id, error) {
        const detail = error instanceof Error ? error.message : String(error);
        canvasReporter.current?.({
          code: "VALIDATION",
          message: `Painter failed for ${id}: ${detail}`,
          requestId: "canvas-painter",
          retryable: false,
          affected: [id],
        });
      },
    });
    return () => {
      unbind?.();
      if (!phoneLayout) {
        window.removeEventListener("pointerdown", detectPenPopover, true);
        element.removeEventListener("pointerdown", stopForPenPopover, true);
      }
      binding.dispose();
      presence?.cursor(undefined);
      presence?.viewport(undefined);
      clearTextFocus();
    };
  }, [editor, clearTextFocus, phoneLayout, phone, presence, selectTool]);

  const focus = view.focus && "nodeId" in view.focus ? view.focus : null;
  const node = focus && writable ? editableNode(scene.nodes, focus.nodeId) : undefined;
  const fieldKey = focus ? JSON.stringify([focus.nodeId, textKey(focus)]) : null;
  const stickyHeight =
    focus?.field === "body" && focus.partId === undefined && node?.type === "core.sticky"
      ? editor.shape(node.type)?.geometry.bounds(node).h
      : undefined;
  const liveStyle = node ? worldStyle(scene, node, view.camera, stickyHeight) : undefined;
  const lastStyle = useRef<{ readonly key: string; readonly style: CSSProperties } | undefined>(
    undefined,
  );
  useLayoutEffect(() => {
    if (fieldKey && liveStyle) lastStyle.current = { key: fieldKey, style: liveStyle };
    else if (!fieldKey) lastStyle.current = undefined;
  }, [fieldKey, liveStyle]);
  const gone =
    focus !== null && !!session.drafts && !scene.nodes.some(({ id }) => id === focus.nodeId);
  const previousStyle = lastStyle.current;
  const retainedStyle = gone && previousStyle?.key === fieldKey ? previousStyle.style : undefined;
  const fieldStyle = liveStyle ?? retainedStyle;
  useEffect(() => {
    if (focus && !node && !retainedStyle) clearTextFocus();
  }, [focus, node, retainedStyle, clearTextFocus]);

  const close = useCallback(
    (restoreFocus: boolean): void => {
      clearTextFocus();
      if (restoreFocus) stage.current?.focus({ preventScroll: true });
    },
    [clearTextFocus],
  );
  const previewActive = useSyncExternalStore(
    useCallback((listener) => editor.subscribePreview(listener), [editor]),
    useCallback(() => editor.preview() !== null, [editor]),
  );
  const quickSource =
    writable && !focus && view.selection.length === 1
      ? scene.nodes.find((n) => n.id === view.selection[0])
      : undefined;
  const open = (id: string): void => {
    if (writable) editor.execute(EDIT_TEXT_ID, id, "host");
  };
  return (
    <div
      className={className}
      style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }}
    >
      <div
        ref={stage}
        data-blanco-stage=""
        role="region"
        aria-label="Whiteboard"
        tabIndex={0}
        style={{
          position: "absolute",
          inset: 0,
          cursor: placeTypeForTool(view.tool) ? "crosshair" : undefined,
        }}
        onBlur={() => {
          openingFocus.current = false;
        }}
        onPointerDownCapture={(event) => {
          openingFocus.current = false;
          event.currentTarget.focus({ preventScroll: true });
        }}
        onPointerMove={(event) => {
          if (!presence) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const { clientX: x, clientY: y } = event;
          if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) {
            presence.cursor(undefined);
            return;
          }
          const world = clientToWorld(
            editor.view().camera,
            { x, y },
            { x: rect.left, y: rect.top },
          );
          presence.cursor(world.ok ? world.value : undefined);
        }}
        onPointerLeave={() => {
          presence?.cursor(undefined);
        }}
        onDoubleClick={(event) => {
          if (phoneLayout) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const camera = editor.view().camera;
          const world = clientToWorld(
            camera,
            { x: event.clientX, y: event.clientY },
            { x: rect.left, y: rect.top },
          );
          if (!world.ok) return;
          const lookup = (type: string) => editor.shape(type);
          const index = createSceneIndex(lookup);
          try {
            const scene = editor.session.snapshot().scene;
            index.update(scene);
            const id = hitTest({
              scene,
              index,
              lookup,
              world: world.value,
              toleranceCss: size["hitTolerance.mouse"],
              zoom: camera.zoom,
            })[0];
            if (id === undefined) return;
            const target = groupTarget(scene.nodes, id, editor.view().groupPath);
            if (target !== id) {
              if (editor.execute("core.group.enter", { id: target }, "host").ok) {
                const member = groupTarget(scene.nodes, id, editor.view().groupPath);
                editor.execute("core.select.set", { ids: [member] }, "host");
              }
              return;
            }
            if (!writable) return;
            if (scene.edges.some((edge) => edge.id === id)) {
              editor.execute("core.select.set", { ids: [id] }, "host");
            } else open(id);
          } finally {
            index.dispose();
          }
        }}
        onKeyDown={(event) => {
          if (openingFocus.current) {
            openingFocus.current = false;
            if (event.key === "Tab" && !event.shiftKey) {
              // Initial shortcuts belong to the canvas. Initial Tab starts at the board header.
              const board = event.currentTarget.closest<HTMLElement>("[data-blanco-board]");
              const first = boardElements(
                board,
                "a[href],button,input,select,textarea,[tabindex]",
              ).find(
                (el) =>
                  el.tabIndex >= 0 &&
                  !el.matches(":disabled") &&
                  !el.closest("[inert]") &&
                  el.getClientRects().length > 0,
              );
              if (first && first !== event.currentTarget) {
                event.preventDefault();
                first.focus({ preventScroll: true });
                return;
              }
            }
          }

          if (
            event.defaultPrevented ||
            placeTypeForTool(editor.view().tool) !== null ||
            phoneLayout ||
            !writable ||
            event.nativeEvent.isComposing ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey
          )
            return;
          if (event.key === "Enter") {
            const selection = editor.view().selection;
            const id = selection[0];
            if (selection.length === 1 && id !== undefined) {
              event.preventDefault();
              open(id);
            }
          }
        }}
      />
      {!phoneLayout && view.grid?.dimensions !== false && (
        <DimensionsOverlay editor={editor} stage={stage} />
      )}
      {!previewActive && !phoneLayout && writable && !focus && view.selection.length > 1 && (
        <TidyHandles
          key={JSON.stringify(view.selection)}
          nodes={scene.nodes}
          ids={view.selection}
          camera={view.camera}
        />
      )}
      {!previewActive && phoneLayout && quickSource && (
        <PhoneResizeHandles nodes={scene.nodes} node={quickSource} camera={view.camera} />
      )}
      {!previewActive && quickSource && (
        <QuickAddHandles
          key={quickSource.id}
          nodes={scene.nodes}
          source={quickSource}
          camera={view.camera}
          mobile={phoneLayout}
          stage={stage}
        />
      )}
      {!previewActive && (
        <ObjectLinkIcons
          selectedId={view.selection.length === 1 ? view.selection[0] : undefined}
          editor={editor}
          scene={scene}
          camera={view.camera}
          stage={stage}
          phone={phoneLayout}
        />
      )}
      {selectionBar && (
        <div data-blanco-selection-host="">
          <SelectionBar />
        </div>
      )}
      <FollowingFrame />
      {session.drafts && <DraftMarks editor={editor} scene={scene} camera={view.camera} />}
      {focus && fieldStyle && (
        <FieldEditor
          key={fieldKey}
          editor={editor}
          address={focus}
          style={fieldStyle}
          deleted={gone}
          mobile={phoneLayout}
          stage={stage}
          close={close}
          onProblem={onProblem}
        />
      )}
    </div>
  );
}

export const Board: Omit<BoardComponents, "Toolbar"> & {
  readonly Header: typeof Header;
  readonly Sections: typeof SectionsTrigger;
  readonly Search: typeof SearchTrigger;
  readonly Toolbar: typeof Toolbar;
  readonly Phone: typeof PhoneToolbar;
  readonly Empty: typeof EmptyBoard;
  readonly usePanel: typeof useBoardPanel;
} = {
  Canvas,
  Header,
  Toolbar,
  Inspector,
  ObjectList,
  Empty: EmptyBoard,
  Phone: PhoneToolbar,
  Search: SearchTrigger,
  Sections: SectionsTrigger,
  usePanel: useBoardPanel,
};
