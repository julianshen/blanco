import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { Editor } from "@blanco/editor";
import { defaultGrid, unionBounds, type Bounds } from "@blanco/geometry";
import { createSceneIndex, stickyFill, closedFill } from "@blanco/konva";
import { color, size, shadow } from "@blanco/theme";
import { useBoardContext } from "./board-provider";
import { usePhoneLayout } from "./phone-layout";
import { Button } from "./ui/button";
import {
  centreDelta,
  mapTransform,
  mapToWorld,
  mapPanStep,
  visibleWorld,
} from "./minimap-geometry";
function useVisible(editor: Editor) {
  return useSyncExternalStore(
    useCallback((f) => editor.subscribeView(f), [editor]),
    () => editor.view().grid?.minimap === true,
  );
}
export function MinimapSwitch(): ReactNode {
  const { editor, setGrid } = useBoardContext();
  const visible = useVisible(editor);
  const phone = usePhoneLayout();
  return phone ? null : (
    <Menu.CheckboxItem
      checked={visible}
      onCheckedChange={(minimap) => {
        setGrid({ ...(editor.view().grid ?? defaultGrid), minimap });
      }}
      asChild
    >
      <Button variant="ghost">
        Minimap<Menu.ItemIndicator aria-hidden="true"> ✓</Menu.ItemIndicator>
      </Button>
    </Menu.CheckboxItem>
  );
}
export function MinimapControls({ returnFocus }: { returnFocus: () => void }): ReactNode {
  const { editor } = useBoardContext();
  const visible = useVisible(editor),
    phone = usePhoneLayout();
  const viewport = useSyncExternalStore(
    useCallback((f) => editor.subscribeViewport(f), [editor]),
    () => editor.viewport(),
  );
  return visible && !phone && viewport ? (
    <Overview editor={editor} returnFocus={returnFocus} viewport={viewport} />
  ) : null;
}
const width = size["minimap.width"],
  height = size["minimap.height"];
const visuallyHidden: CSSProperties = {
  position: "absolute",
  clipPath: "inset(50%)",
  width: 1,
  height: 1,
  overflow: "hidden",
};
function describe(view: Bounds): string {
  return `Visible area from ${String(Math.round(view.minX))}, ${String(Math.round(view.minY))} to ${String(Math.round(view.maxX))}, ${String(Math.round(view.maxY))}`;
}
function subscribePixelRatio(listener: () => void): () => void {
  const current = () => window.matchMedia(`(resolution: ${String(window.devicePixelRatio)}dppx)`);
  let media = current();
  function changed(): void {
    media.removeEventListener("change", changed);
    media = current();
    media.addEventListener("change", changed);
    listener();
  }
  media.addEventListener("change", changed);
  return () => {
    media.removeEventListener("change", changed);
  };
}
function Overview({
  editor,
  returnFocus,
  viewport,
}: {
  editor: Editor;
  returnFocus: () => void;
  viewport: { width: number; height: number };
}): ReactNode {
  const ratio = useSyncExternalStore(subscribePixelRatio, () => window.devicePixelRatio);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [content, setContent] = useState<Bounds | null>(null);
  useEffect(() => {
    const index = createSceneIndex((type) => editor.shape(type));
    function paint() {
      const target = canvas.current,
        ctx = target?.getContext("2d");
      if (!target || !ctx) return;
      const scene = editor.session.snapshot().scene;
      if (scene === index.scene()) return;
      index.update(scene);
      const bounds = unionBounds(
        [...scene.nodes, ...scene.edges].flatMap(({ id }) => index.get(id)?.worldBounds ?? []),
      );
      ctx.setTransform(target.width / width, 0, 0, target.height / height, 0, 0);
      ctx.clearRect(0, 0, width, height);
      setContent(bounds);
      if (!bounds) return;
      const sx = width / Math.max(1, bounds.maxX - bounds.minX),
        sy = height / Math.max(1, bounds.maxY - bounds.minY);
      for (const node of scene.nodes) {
        if (node.parentId !== null) continue;
        const b = index.get(node.id)?.worldBounds;
        if (!b) continue;
        const fill = closedFill(node.props);
        ctx.fillStyle =
          node.type === "core.sticky"
            ? stickyFill(node.props["color"])
            : node.props["fill"]
              ? fill.effective
              : color["border.strong"];
        ctx.fillRect(
          (b.minX - bounds.minX) * sx,
          (b.minY - bounds.minY) * sy,
          Math.max(1, (b.maxX - b.minX) * sx),
          Math.max(1, (b.maxY - b.minY) * sy),
        );
      }
    }
    paint();
    let frame = 0;
    const off = editor.session.subscribe(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    });
    return () => {
      off();
      cancelAnimationFrame(frame);
      index.dispose();
    };
  }, [editor, ratio]);
  const camera = useSyncExternalStore(
    useCallback((f) => editor.subscribeView(f), [editor]),
    () => editor.view().camera,
  );
  const drag = useRef<{
    x: number;
    y: number;
    scale: number;
    ox: number;
    oy: number;
    id: number;
    click: { dx: number; dy: number } | null;
    moved: boolean;
  } | null>(null);
  const desc = useId();
  const [announcement, setAnnouncement] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  function pan(delta: { dx: number; dy: number }, source: "keyboard" | "toolbar"): void {
    if (!editor.execute("core.view.pan", delta, source).ok) return;
    clearTimeout(timer.current);
    const message = describe(visibleWorld(editor.view().camera, viewport));
    timer.current = setTimeout(() => {
      setAnnouncement(message);
    }, 250);
  }

  const view = visibleWorld(camera, viewport),
    map = mapTransform(content, view);
  const box = (b: Bounds): CSSProperties => ({
    position: "absolute",
    left: b.minX * map.scale + map.x,
    top: b.minY * map.scale + map.y,
    width: (b.maxX - b.minX) * map.scale,
    height: (b.maxY - b.minY) * map.scale,
    pointerEvents: "none",
  });
  return (
    <div
      className="blanco-minimap"
      role="application"
      aria-label="Minimap"
      aria-describedby={desc}
      tabIndex={0}
      style={{
        position: "absolute",
        bottom: "calc(100% + " + String(size.space["2"]) + "px)",
        right: 0,
        width,
        height,
        background: color["surface.panel"],
        borderRadius: size.radius.md,
        boxShadow: shadow.float,
        overflow: "hidden",
        touchAction: "none",
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          returnFocus();
          return;
        }
        const delta = mapPanStep(e.key, e.shiftKey);
        if (delta) {
          e.preventDefault();
          e.stopPropagation();
          pan(delta, "keyboard");
        }
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.focus();
        const r = e.currentTarget.getBoundingClientRect();
        const p = mapToWorld(map, e.clientX - r.left, e.clientY - r.top);
        const click = centreDelta(camera, viewport, p);
        const outside = p.x < view.minX || p.x > view.maxX || p.y < view.minY || p.y > view.maxY;
        if (outside) pan(click, "toolbar");
        const current = editor.view().camera;
        drag.current = {
          x: e.clientX,
          y: e.clientY,
          scale: current.zoom / map.scale,
          ox: current.offsetX,
          oy: current.offsetY,
          id: e.pointerId,
          click: outside ? null : click,
          moved: false,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d?.id !== e.pointerId) return;
        if (e.clientX === d.x && e.clientY === d.y && !d.moved) return;
        d.moved = true;
        const c = editor.view().camera;
        pan(
          {
            dx: d.ox - (e.clientX - d.x) * d.scale - c.offsetX,
            dy: d.oy - (e.clientY - d.y) * d.scale - c.offsetY,
          },
          "toolbar",
        );
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (d?.id === e.pointerId && !d.moved && d.click) pan(d.click, "toolbar");
        drag.current = null;
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
    >
      <canvas
        ref={canvas}
        width={Math.round(width * ratio)}
        height={Math.round(height * ratio)}
        style={content ? box(content) : { display: "none" }}
        aria-hidden="true"
      />
      <span
        data-minimap-view=""
        aria-hidden="true"
        style={{
          ...box(view),
          boxSizing: "border-box",
          border: String(size["selection.outline"]) + "px solid " + color["action.primary"],
        }}
      />
      <span id={desc} style={visuallyHidden}>
        {describe(view)}
      </span>
      <span aria-live="polite" aria-atomic="true" style={visuallyHidden}>
        {announcement}
      </span>
    </div>
  );
}
