import { clampCamera, type Camera } from "@blanco/editor";
import { useEditor, revealWorkspace } from "@blanco/react";
import { useLayoutEffect, useRef, type ReactNode } from "react";

function storedCamera(value: unknown): Camera | null {
  if (!value || typeof value !== "object") return null;
  const { zoom, offsetX, offsetY } = value as Record<string, unknown>;
  return typeof zoom === "number" &&
    Number.isFinite(zoom) &&
    typeof offsetX === "number" &&
    Number.isFinite(offsetX) &&
    typeof offsetY === "number" &&
    Number.isFinite(offsetY)
    ? { zoom, offsetX, offsetY }
    : null;
}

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
    const board = marker.current?.closest<HTMLElement>("[data-blanco-board]") ?? null;
    let initialized = false;
    let userSet = false;
    let previous = "";
    function save(): void {
      if (!userSet) return;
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
      const viewport = editor.viewport();
      let restored = false;
      try {
        const saved = localStorage.getItem(key);
        if (saved && viewport) {
          const camera = storedCamera(JSON.parse(saved));
          if (camera) {
            const clamped = clampCamera(camera, viewport);
            restored = editor.execute(
              "core.view.set",
              {
                camera: { zoom: clamped.zoom, offsetX: clamped.offsetX, offsetY: clamped.offsetY },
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
    }
    // The K7 fallback computes a camera the user did not choose; only a later user action
    // makes the camera durable.
    const markUserSet = (): void => {
      userSet = true;
    };
    board?.addEventListener("wheel", markUserSet, { capture: true, passive: true });
    board?.addEventListener("pointerdown", markUserSet, true);
    board?.addEventListener("touchstart", markUserSet, { capture: true, passive: true });
    board?.addEventListener("keydown", markUserSet, true);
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
      board?.removeEventListener("wheel", markUserSet, { capture: true });
      board?.removeEventListener("pointerdown", markUserSet, true);
      board?.removeEventListener("touchstart", markUserSet, { capture: true });
      board?.removeEventListener("keydown", markUserSet, true);
    };
  }, [editor, storageKey, shared]);
  return <span hidden ref={marker} />;
}
