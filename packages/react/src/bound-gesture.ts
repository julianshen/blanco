import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import type { Editor } from "@blanco/editor";
import type { Scene } from "@blanco/model";
import { size } from "@blanco/theme";

interface Active<Source> {
  readonly source: Source;
  readonly pointerId: number;
  readonly handle: HTMLElement;
  readonly x: number;
  readonly y: number;
  dragging: boolean;
}

interface BoundGesture<Source, Preview> {
  readonly preview: Preview | null;
  cancel(): void;
  start(event: PointerEvent<HTMLElement>, source: Source): boolean;
  readonly handlers: {
    onPointerMove(event: PointerEvent<HTMLElement>): void;
    onPointerUp(event: PointerEvent<HTMLElement>): void;
    onPointerCancel(event: PointerEvent<HTMLElement>): void;
    onLostPointerCapture(event: PointerEvent<HTMLElement>): void;
  };
}

/** [draft] Track one pointer and consume its release before computing a commit from the live scene. */
export function useGesture<Source, Preview>(
  editor: Pick<Editor, "session">,
  options: {
    readonly preview: (source: Source, event: PointerEvent<HTMLElement>) => Preview | null;
    readonly commit: (source: Source, event: PointerEvent<HTMLElement>, scene: Scene) => void;
    readonly threshold?: number;
    readonly captureOnStart?: boolean;
  },
): BoundGesture<Source, Preview> {
  const active = useRef<Active<Source> | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const take = useCallback((): Active<Source> | null => {
    const previous = active.current;
    active.current = null;
    if (previous?.handle.hasPointerCapture(previous.pointerId)) {
      previous.handle.releasePointerCapture(previous.pointerId);
    }
    return previous;
  }, []);
  const cancel = useCallback((): void => {
    take();
    setPreview(null);
  }, [take]);
  useEffect(() => {
    const escape = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && active.current) {
        event.preventDefault();
        cancel();
      }
    };
    const endOutside = (event: globalThis.PointerEvent): void => {
      if (active.current?.pointerId === event.pointerId) cancel();
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("pointerup", endOutside);
    window.addEventListener("pointercancel", endOutside);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("pointerup", endOutside);
      window.removeEventListener("pointercancel", endOutside);
      window.removeEventListener("blur", cancel);
      take();
    };
  }, [editor, take, cancel]);

  const cancelPointer = (event: PointerEvent<HTMLElement>): void => {
    if (active.current?.pointerId === event.pointerId) cancel();
  };
  return {
    preview,
    cancel,
    start(event: PointerEvent<HTMLElement>, source: Source): boolean {
      if (active.current || event.button !== 0) return false;
      active.current = {
        source,
        handle: event.currentTarget,
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        dragging: false,
      };
      if (options.captureOnStart) event.currentTarget.setPointerCapture(event.pointerId);
      return true;
    },
    handlers: {
      onPointerMove(event: PointerEvent<HTMLElement>): void {
        const drag = active.current;
        if (drag?.pointerId !== event.pointerId) return;
        if (!drag.dragging) {
          if (
            Math.hypot(event.clientX - drag.x, event.clientY - drag.y) <
            (options.threshold ?? size["hitTolerance.mouse"])
          )
            return;
          drag.dragging = true;
          if (!options.captureOnStart) drag.handle.setPointerCapture(event.pointerId);
        }
        setPreview(options.preview(drag.source, event));
      },
      onPointerUp(event: PointerEvent<HTMLElement>): void {
        if (active.current?.pointerId !== event.pointerId) return;
        const drag = take();
        setPreview(null);
        if (drag?.dragging) options.commit(drag.source, event, editor.session.snapshot().scene);
      },
      onPointerCancel: cancelPointer,
      onLostPointerCapture: cancelPointer,
    },
  };
}
