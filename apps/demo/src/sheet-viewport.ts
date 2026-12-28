import { useLayoutEffect, useState, type RefObject } from "react";
import { breakpoint } from "@blanco/theme";

interface SheetViewport {
  readonly height: number;
  readonly bottom: number;
  readonly top: number;
}

export function useSheetViewport(): SheetViewport | undefined {
  const [bounds, setBounds] = useState<SheetViewport>();
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const measure = (): void => {
      const height = viewport?.height ?? window.innerHeight;
      const bottom = viewport ? Math.max(0, window.innerHeight - height - viewport.offsetTop) : 0;
      setBounds({ height, bottom, top: viewport?.offsetTop ?? 0 });
    };
    measure();
    viewport?.addEventListener("resize", measure);
    viewport?.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    return () => {
      viewport?.removeEventListener("resize", measure);
      viewport?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, []);
  return bounds;
}

const phone = `(width < ${String(breakpoint.tablet.min)}px), (width < ${String(breakpoint.desktop.min)}px) and (height < 500px) and (orientation: landscape)`;

function visibleInput(dialog: HTMLElement): Element | null {
  const field = dialog.ownerDocument.activeElement;
  if (!field?.matches("input") || !dialog.contains(field)) return null;
  const frame = dialog.getBoundingClientRect();
  const input = field.getBoundingClientRect();
  return input.bottom > frame.top && input.top < frame.bottom ? field : null;
}

// Rename and Versions use fixed positioning in window coordinates.
export function useKeyboardDialog(ref: RefObject<HTMLElement | null> | null): void {
  const view = useSheetViewport();
  useLayoutEffect(() => {
    const dialog = ref?.current;
    if (!dialog || !view) return;
    if (!view.bottom || !window.matchMedia(phone).matches) {
      if (!dialog.hasAttribute("data-keyboard-dialog")) return;
      const field = visibleInput(dialog);
      dialog.removeAttribute("data-keyboard-dialog");
      field?.scrollIntoView({ block: "nearest" });
      return;
    }
    const board = dialog.closest("[data-blanco-board]");
    const measure = () => {
      const rect = board?.getBoundingClientRect();
      const style = getComputedStyle(dialog);
      const safeTop = Number.parseFloat(style.getPropertyValue("--safe-top")) || 0;
      const safeBottom = Number.parseFloat(style.getPropertyValue("--safe-bottom")) || 0;
      const top = Math.max(rect?.top ?? 0, view.top + safeTop);
      const bottom = Math.min(
        rect?.bottom ?? window.innerHeight,
        view.top + view.height - safeBottom,
      );
      const height = `${String(Math.max(0, bottom - top))}px`;
      // Sample before setting either inset. The native dialog can resize immediately.
      const changed =
        !dialog.hasAttribute("data-keyboard-dialog") ||
        dialog.style.getPropertyValue("--visible-height") !== height;
      const field = changed ? visibleInput(dialog) : null;
      dialog.style.setProperty("--visible-top", `${String(top)}px`);
      dialog.style.setProperty("--visible-bottom", `${String(window.innerHeight - bottom)}px`);
      if (rect) {
        dialog.style.setProperty("--board-left", `${String(rect.left)}px`);
        dialog.style.setProperty("--board-width", `${String(rect.width)}px`);
      }
      if (!changed) return;
      dialog.style.setProperty("--visible-height", height);
      dialog.setAttribute("data-keyboard-dialog", "");
      field?.scrollIntoView({ block: "nearest" });
    };
    measure();
    if (!board) return;
    const observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    observer?.observe(board);
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && event.target.contains(board)) measure();
    };
    window.addEventListener("scroll", onScroll, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [ref, view]);
}
