import type { Editor, Plugin, ViewState } from "@blanco/editor";
import type { Scene } from "@blanco/model";
import { BOARD_SHORTCUT_IDS, Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, size, type as typography } from "@blanco/theme";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { OfflineStatus } from "./offline-status";
import { splitNotePlugin, splitNoteTool } from "./split-note-tool";
import "./board-views.css";

type Side = "left" | "right";
type Layout = Side | "split";
type ViewProbe = () => {
  readonly view: ViewState;
  readonly scene: Scene;
  readonly selectAvailable: boolean;
};

declare global {
  interface Window {
    __blancoSplitViews?: Map<Side, ViewProbe>;
  }
}

function Probe({ side }: { readonly side: Side }): null {
  const editor = useEditor();
  useEffect(() => {
    if (import.meta.env.MODE !== "e2e") return;
    const read: ViewProbe = () => ({
      view: editor.view(),
      scene: editor.session.snapshot().scene,
      selectAvailable: editor.availability("core.tool.set", { tool: "core.select" }).available,
    });
    const probes = (window.__blancoSplitViews ??= new Map());
    probes.set(side, read);
    return () => {
      if (probes.get(side) === read) probes.delete(side);
    };
  }, [editor, side]);
  return null;
}

const style = {
  "--split-panel": color["surface.panel"],
  "--split-text": color["text.primary"],
  "--split-border": color["border.default"],
  "--split-active": color["surface.primarySubtle"],
  "--split-focus": color["focus.ring"],
  "--split-gap": `${String(size.space["2"])}px`,
  "--split-pad": `${String(size.space["3"])}px`,
  "--split-radius": `${String(size.radius.sm)}px`,
  "--split-target": `${String(size["target.min"])}px`,
  "--split-font": `${String(typography.caption.size)}px`,
  "--split-header": `${String(size["header.height"])}px`,
} as CSSProperties;

const hostedShortcuts = { [BOARD_SHORTCUT_IDS.sticky]: "" };
const noteInput = { type: "core.sticky" };
const shortcut = "n";

interface RightCanvasProps {
  readonly solo: boolean;
  readonly control: ReactNode;
  readonly bind: (editor: Editor | null) => void;
}

function RightCanvas({ solo, control, bind }: RightCanvasProps): ReactNode {
  const editor = useEditor();
  useEffect(() => {
    bind(editor);
    return () => {
      bind(null);
    };
  }, [bind, editor]);
  const tool = useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    () => editor.view().tool,
  );
  const canPlace = useSyncExternalStore(
    useCallback((listener) => editor.subscribeAvailability(listener), [editor]),
    () => editor.availability("core.node.create", noteInput).available,
  );
  const onKeyDown = (event: KeyboardEvent): void => {
    if (
      event.defaultPrevented ||
      event.repeat ||
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.key.toLowerCase() !== shortcut ||
      !(event.target instanceof Element) ||
      event.target.closest("input, textarea, select, [contenteditable], [role='textbox']")
    )
      return;
    if (canPlace) {
      event.preventDefault();
      editor.execute("core.tool.set", { tool: splitNoteTool }, "keyboard");
    }
  };
  return (
    <div className="demo-host-view" onKeyDown={onKeyDown}>
      <div className="demo-host-chrome">
        {solo && (
          <div className="demo-board-header">
            <Board.Header />
            <OfflineStatus />
          </div>
        )}
        <div className="demo-host-actions">
          {solo && <a href="#">Your boards</a>}
          <div className="demo-host-tools" role="toolbar" aria-label="Right view tools">
            <button
              type="button"
              aria-pressed={tool === "core.select"}
              onClick={() => {
                editor.execute("core.tool.set", { tool: "core.select" }, "toolbar");
              }}
            >
              Select
            </button>
            <button
              type="button"
              disabled={!canPlace}
              aria-keyshortcuts="N"
              aria-pressed={tool === splitNoteTool}
              onClick={() => {
                editor.execute("core.tool.set", { tool: splitNoteTool }, "toolbar");
              }}
            >
              Sticky note tool
            </button>
          </div>
          {control}
        </div>
      </div>
      <div className="demo-host-canvas">
        <Board.Canvas />
      </div>
      <Board.Phone />
    </div>
  );
}

interface BoardViewsProps {
  readonly session: Session;
  readonly plugins: readonly Plugin[];
  readonly primary: (control: ReactNode) => ReactNode;
}

/** Each pane owns one editor. The route owns the shared session. */
export function BoardViews({ session, plugins, primary }: BoardViewsProps): ReactNode {
  const [layout, setLayout] = useState<Layout>("left");
  const left = useRef<HTMLElement>(null);
  const right = useRef<HTMLElement>(null);
  const rightEditor = useRef<Editor | null>(null);
  const bindRight = useCallback((editor: Editor | null): void => {
    rightEditor.current = editor;
  }, []);
  const rightPlugins = useMemo(
    () => [
      ...plugins,
      splitNotePlugin(({ x, y }) => {
        const editor = rightEditor.current;
        if (!editor) return;
        const created = editor.execute(
          "core.node.create",
          { ...noteInput, pose: { x, y } },
          "plugin",
        );
        if (created.ok) editor.execute("core.tool.set", { tool: "core.select" }, "host");
      }),
    ],
    [plugins],
  );
  const control = (side: Side): ReactNode => (
    <button
      className="demo-split-control"
      type="button"
      onClick={() => {
        if (layout !== "split") {
          setLayout("split");
          return;
        }
        const remaining = side === "left" ? "right" : "left";
        setLayout(remaining);
        const pane = remaining === "left" ? left.current : right.current;
        pane?.querySelector<HTMLElement>("[data-blanco-stage]")?.focus({ preventScroll: true });
      }}
    >
      {layout === "split" ? `Close ${side} view` : "Split view"}
    </button>
  );
  return (
    <div className="demo-views" data-layout={layout} style={style}>
      {layout !== "right" && (
        <section className="demo-view" aria-label="Left view" ref={left}>
          <BoardProvider session={session} plugins={plugins} selectTool="demo.drag">
            <Probe side="left" />
            {primary(control("left"))}
          </BoardProvider>
        </section>
      )}
      {layout !== "left" && (
        <section className="demo-view" aria-label="Right view" ref={right}>
          <BoardProvider session={session} plugins={rightPlugins} shortcuts={hostedShortcuts}>
            <Probe side="right" />
            <RightCanvas solo={layout === "right"} bind={bindRight} control={control("right")} />
          </BoardProvider>
        </section>
      )}
    </div>
  );
}
