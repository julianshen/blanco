import { useEditor, revealWorkspace } from "@blanco/react";
import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Camera preferences belong to this browser, board, member and pane. */
export function BoardCamera({
  storageKey,
  shared = false,
}: {
  readonly storageKey: string;
  readonly shared?: boolean;
}): ReactNode {
  const marker = useRef<HTMLSpanElement>(null);
  const editor = useEditor();
  useLayoutEffect(() => {
    const key = "blanco.camera." + storageKey;
    let initialized = false;
    let previous = "";
    function save(): void {
      const next = JSON.stringify(editor.view().camera);
      if (next === previous) return;
      previous = next;
      try {
        localStorage.setItem(key, next);
      } catch {
        /* Session-only camera. */
      }
    }
    function initialize(): void {
      if (initialized || !editor.viewport() || (shared && !editor.session.snapshot().epoch)) return;
      initialized = true;
      let restored = false;
      try {
        const saved = localStorage.getItem(key);
        if (saved) {
          const camera: unknown = JSON.parse(saved);
          if (
            camera &&
            typeof camera === "object" &&
            "zoom" in camera &&
            typeof camera.zoom === "number" &&
            "offsetX" in camera &&
            typeof camera.offsetX === "number" &&
            "offsetY" in camera &&
            typeof camera.offsetY === "number"
          ) {
            restored = editor.execute(
              "core.view.set",
              {
                camera: { zoom: camera.zoom, offsetX: camera.offsetX, offsetY: camera.offsetY },
                selection: [...editor.view().selection],
              },
              "host",
            ).ok;
          }
        }
      } catch {
        /* Browser storage can be unavailable. */
      }
      if (!editor.view().selection.length && !editor.view().presentation)
        revealWorkspace(editor, marker.current, undefined, restored);
      save();
    }
    const frame = requestAnimationFrame(initialize);
    const stopScene = editor.session.subscribe(initialize);
    const stopAvailability = editor.subscribeAvailability(initialize);
    const stopView = editor.subscribeView(() => {
      if (!initialized && (editor.view().selection.length || editor.view().presentation))
        initialized = true;
      if (initialized) save();
    });
    return () => {
      cancelAnimationFrame(frame);
      stopView();
      stopScene();
      stopAvailability();
    };
  }, [editor, storageKey, shared]);
  return <span hidden ref={marker} />;
}
