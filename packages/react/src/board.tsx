import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import { clientToWorld, worldTransformOf } from "@blanco/geometry";
import { createSceneIndex, createStage, hitTest } from "@blanco/konva";
import { textKey } from "@blanco/model";
import type { NodeTextAddress, Pose, Problem, Scene, SceneNode } from "@blanco/model";
import { color, size, type as typography } from "@blanco/theme";
import { canWriteWithRole, useBoardContext } from "./board-provider";
import { Header, Toolbar } from "./board-chrome";
import { editableNode, EDIT_TEXT_ID } from "./canvas-editing";
import { Inspector, ObjectList } from "./panels";
import { bindTextInput } from "./text-input";
import type { BoardComponents } from "./contracts";
import { usePhoneLayout } from "./phone-layout";
import { bindPhoneTouches } from "./phone-touch";
import { PhoneToolbar } from "./phone-toolbar";

function hideText(node: SceneNode, focus: NodeTextAddress): SceneNode {
  return node.id === focus.nodeId
    ? { ...node, texts: { ...node.texts, [textKey(focus)]: "" } }
    : node;
}

/** The stage sees the editable label blanked while the session and text binding keep the real data. */
function displayEditor(editor: Editor): Editor {
  return {
    ...editor,
    session: {
      ...editor.session,
      snapshot() {
        const snapshot = editor.session.snapshot();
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
  return {
    position: "absolute",
    left: 0,
    top: 0,
    transformOrigin: "0 0",
    transform: `matrix(${[a * zoom, b * zoom, c * zoom, d * zoom, x * zoom + offsetX, y * zoom + offsetY].join(",")})`,
    width: node.pose.w,
    height: node.type === "core.section" ? size["header.height"] : node.pose.h,
    boxSizing: "border-box",
    resize: "none",
    fontFamily: "system-ui, sans-serif",
    fontSize: typography.body.size,
    color: color["text.primary"],
    background: color["surface.panel"],
    border: `1px solid ${color["focus.ring"]}`,
    padding: size.space["3"],
  };
}

function FieldEditor({
  editor,
  address,
  style,
  close,
  onProblem,
}: {
  readonly editor: Editor;
  readonly address: NodeTextAddress;
  readonly style: CSSProperties;
  readonly close: (restoreFocus: boolean) => void;
  readonly onProblem: ((problem: Problem) => void) | undefined;
}): ReactNode {
  const input = useRef<HTMLTextAreaElement>(null);
  const callbacks = useRef({ close, onProblem });
  useLayoutEffect(() => {
    callbacks.current = { close, onProblem };
  }, [close, onProblem]);
  const { nodeId, partId, field } = address;
  useLayoutEffect(() => {
    const element = input.current;
    if (!element) return;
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
    );
  }, [editor, nodeId, partId, field]);
  return <textarea ref={input} aria-label="Edit text" style={style} />;
}

/** [draft] Canvas hosts one stage and a node's primary text field in a DOM overlay. */
function Canvas({ className }: { readonly className?: string }): ReactNode {
  const { editor, role, onProblem, clearTextFocus, phone } = useBoardContext();
  const phoneLayout = usePhoneLayout();
  const stage = useRef<HTMLDivElement>(null);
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
    canWriteWithRole(session.role, role) &&
    status !== "read-only" &&
    status !== "opening" &&
    status !== "closed";
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const unbind = phoneLayout ? bindPhoneTouches(element, editor, phone) : undefined;
    const binding = createStage(element, displayEditor(editor), {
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
      binding.dispose();
      clearTextFocus();
    };
  }, [editor, clearTextFocus, phoneLayout, phone]);

  const focus = view.focus && "nodeId" in view.focus ? view.focus : null;
  const node = focus && writable ? editableNode(scene.nodes, focus.nodeId) : undefined;
  useEffect(() => {
    if (focus && !node) clearTextFocus();
  }, [focus, node, clearTextFocus]);

  const close = useCallback(
    (restoreFocus: boolean): void => {
      clearTextFocus();
      if (restoreFocus) stage.current?.focus({ preventScroll: true });
    },
    [clearTextFocus],
  );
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
        style={{ position: "absolute", inset: 0 }}
        onPointerDownCapture={(event) => {
          event.currentTarget.focus({ preventScroll: true });
        }}
        onDoubleClick={(event) => {
          if (!writable || phoneLayout) return;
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
            if (id !== undefined) open(id);
          } finally {
            index.dispose();
          }
        }}
        onKeyDown={(event) => {
          if (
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
      {!phoneLayout && focus && node && (
        <FieldEditor
          key={JSON.stringify([focus.nodeId, textKey(focus)])}
          editor={editor}
          address={focus}
          style={worldStyle(scene, node, view.camera)}
          close={close}
          onProblem={onProblem}
        />
      )}
    </div>
  );
}

export const Board: Omit<BoardComponents, "Toolbar"> & {
  readonly Header: typeof Header;
  readonly Toolbar: typeof Toolbar;
  readonly Phone: typeof PhoneToolbar;
} = { Canvas, Header, Toolbar, Inspector, ObjectList, Phone: PhoneToolbar };
