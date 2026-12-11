import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import type { Editor } from "@blanco/editor";
import { unionBounds, type Bounds } from "@blanco/geometry";
import { size } from "@blanco/theme";

export function dimensionText(boxes: readonly Bounds[]): string {
  const b = unionBounds(boxes);
  return b ? String(Math.round(b.maxX - b.minX)) + " × " + String(Math.round(b.maxY - b.minY)) : "";
}
export function DimensionsOverlay({
  editor,
  stage,
}: {
  editor: Editor;
  stage: RefObject<HTMLDivElement | null>;
}): ReactNode {
  const current = useSyncExternalStore(
    useCallback((f) => editor.subscribePreview(f), [editor]),
    () => editor.preview()?.dimensions,
  );
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    let frame = 0;
    const clear = () => {
      cancelAnimationFrame(frame);
      setAnnouncement("");
    };
    const finish = () => {
      const d = editor.preview()?.dimensions;
      if (!d) return;
      const before = editor.session.snapshot().scene;
      frame = requestAnimationFrame(() => {
        const after = editor.session.snapshot().scene;
        if (before === after) return;
        if (d.action === "selection") {
          setAnnouncement("Selection size " + dimensionText(d.boxes));
          return;
        }
        // Release can land beyond the last painted preview. Announce the committed pose.
        const id = editor.view().selection[0];
        const target = after.nodes.find((node) => node.id === id);
        if (target)
          setAnnouncement(
            (d.action === "resize" ? "Resized to " : "Created at ") +
              dimensionText([{ minX: 0, minY: 0, maxX: target.pose.w, maxY: target.pose.h }]),
          );
      });
    };
    element.addEventListener("pointerdown", clear, true);
    element.addEventListener("pointerup", finish, true);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("pointerdown", clear, true);
      element.removeEventListener("pointerup", finish, true);
    };
  }, [editor, stage]);
  const camera = editor.view().camera,
    viewport = editor.viewport();
  const x = current ? current.anchor.x * camera.zoom + camera.offsetX : 0,
    y = current ? current.anchor.y * camera.zoom + camera.offsetY : 0;
  const gap = size.space["2"];
  return (
    <>
      {current && viewport && (
        <span
          className="blanco-ui-tooltip"
          data-blanco-dimensions=""
          aria-hidden="true"
          style={{
            position: "absolute",
            pointerEvents: "none",
            whiteSpace: "nowrap",
            ...(x < viewport.width / 2
              ? { left: Math.max(gap, x + gap) }
              : { right: Math.max(gap, viewport.width - x + gap) }),
            ...(y < viewport.height / 2
              ? { top: Math.max(gap, y + gap) }
              : { bottom: Math.max(gap, viewport.height - y + gap) }),
          }}
        >
          {dimensionText(current.boxes)}
        </span>
      )}
      <span
        role="status"
        aria-label="Object dimensions"
        style={{
          position: "absolute",
          width: 1,
          height: 1,
          clipPath: "inset(50%)",
          overflow: "hidden",
        }}
      >
        {announcement}
      </span>
    </>
  );
}
