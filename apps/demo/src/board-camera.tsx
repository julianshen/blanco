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
    let initComplete = false;
    let userSet = false;
    let userInteracted = false;
    let fallbackCamera = "";
    let previous = "";
    let pending = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    function flush(): void {
      clearTimeout(timer);
      if (!pending) return;
      const value = pending;
      pending = "";
      try {
        localStorage.setItem(key, value);
      } catch {
        /* Session-only camera. */
      }
    }
    function onVisibilityChange(): void {
      if (document.visibilityState === "hidden") flush();
    }
    function save(): void {
      if (!userSet) return;
      const next = JSON.stringify(editor.view().camera);
      if (next === previous) return;
      previous = next;
      pending = next;
      clearTimeout(timer);
      timer = setTimeout(flush, 150);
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
      fallbackCamera = JSON.stringify(editor.view().camera);
      initComplete = true;
    }
    // The K7 fallback computes a camera the user did not choose; only a user-driven camera change
    // (not mere selection changes) makes the camera durable.
    const markUserInteracted = (): void => {
      if (!initComplete) return;
      userInteracted = true;
    };
    board?.addEventListener("wheel", markUserInteracted, { capture: true, passive: true });
    board?.addEventListener("pointerdown", markUserInteracted, true);
    board?.addEventListener("touchstart", markUserInteracted, { capture: true, passive: true });
    board?.addEventListener("keydown", markUserInteracted, true);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibilityChange);
    const frame = requestAnimationFrame(initialize);
    const stopScene = editor.session.subscribe(initialize);
    const stopAvailability = editor.subscribeAvailability(initialize);
    const stopView = editor.subscribeView(() => {
      if (!initComplete) {
        if (!initialized && (editor.view().selection.length || editor.view().presentation)) {
          initialized = true;
          fallbackCamera = JSON.stringify(editor.view().camera);
          initComplete = true;
        }
        return;
      }
      if (!userSet && userInteracted && JSON.stringify(editor.view().camera) !== fallbackCamera) {
        userSet = true;
      }
      save();
    });
    return () => {
      flush();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      cancelAnimationFrame(frame);
      stopView();
      stopScene();
      stopAvailability();
      board?.removeEventListener("wheel", markUserInteracted, { capture: true });
      board?.removeEventListener("pointerdown", markUserInteracted, true);
      board?.removeEventListener("touchstart", markUserInteracted, { capture: true });
      board?.removeEventListener("keydown", markUserInteracted, true);
    };
  }, [editor, storageKey, shared]);
  return <span hidden ref={marker} />;
}
