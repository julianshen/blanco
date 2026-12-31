import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { breakpoint, size } from "@blanco/theme";

const query = `(width < ${String(breakpoint.tablet.min)}px), (width < ${String(breakpoint.desktop.min)}px) and (height < 500px) and (orientation: landscape)`;
const matches = (): boolean =>
  typeof globalThis.matchMedia === "function" && matchMedia(query).matches;
function subscribe(listener: () => void): () => void {
  if (typeof globalThis.matchMedia !== "function") return () => undefined;
  const media = matchMedia(query);
  media.addEventListener("change", listener);
  return () => {
    media.removeEventListener("change", listener);
  };
}

export function usePhoneLayout(): boolean {
  return useSyncExternalStore(subscribe, matches, () => false);
}

interface VisualArea {
  readonly top: number;
  readonly height: number;
  readonly bottom: number;
}

function measureViewport(): VisualArea {
  const view = window.visualViewport;
  return {
    top: view?.offsetTop ?? 0,
    height: view?.height ?? window.innerHeight,
    bottom: view ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0,
  };
}

export function phoneKeyboardVisible(area = measureViewport()): boolean {
  return area.bottom > 0 && area.height < window.innerHeight;
}

export function useVisualArea(): VisualArea {
  const [area, setArea] = useState(measureViewport);
  useEffect(() => {
    const viewport = window.visualViewport;
    const onChange = (): void => {
      setArea(measureViewport());
    };
    viewport?.addEventListener("resize", onChange);
    viewport?.addEventListener("scroll", onChange);
    window.addEventListener("resize", onChange);
    return () => {
      viewport?.removeEventListener("resize", onChange);
      viewport?.removeEventListener("scroll", onChange);
      window.removeEventListener("resize", onChange);
    };
  }, []);
  return area;
}

export function useKeyboardDialog(
  linkError?: { message: string } | null,
): (element: HTMLElement | null) => void {
  const [dialog, setDialog] = useState<HTMLElement | null>(null);
  const area = useVisualArea();
  const phone = usePhoneLayout();
  usePhoneDialogLayout(dialog, phone && phoneKeyboardVisible(area) ? area : null);
  useLayoutEffect(() => {
    // With the keyboard already up, Radix can autofocus after the first layout.
    if (
      !dialog?.matches(".blanco-object-link[data-keyboard-dialog]") ||
      dialog.contains(dialog.ownerDocument.activeElement)
    )
      return;
    const revealInitial = (event: FocusEvent): void => {
      if (event.target instanceof HTMLInputElement) revealFocus(dialog, event.target);
    };
    dialog.addEventListener("focusin", revealInitial, { once: true });
    return () => {
      dialog.removeEventListener("focusin", revealInitial);
    };
  }, [dialog]);
  const hadError = useRef(false);
  useLayoutEffect(() => {
    if (!dialog) return;
    if (linkError || hadError.current)
      revealLinkFeedback(dialog, dialog.querySelector('[role="alert"]'));
    hadError.current = !!linkError;
  }, [dialog, linkError]);
  return setDialog;
}

// Scroll only this dialog. Keep the field and reason together when possible.
// In a shorter pane the reason's bottom takes priority over the field's top.
function revealLinkFeedback(dialog: HTMLElement, alert: Element | null): void {
  const input = dialog.querySelector("input");
  if (!input) return;
  const field = input.getBoundingClientRect();
  const frame = dialog.getBoundingClientRect();
  const bottom = alert?.getBoundingClientRect().bottom ?? field.bottom;
  const minimum = Math.ceil(bottom - frame.bottom + dialog.clientTop);
  const maximum = Math.floor(field.top - frame.top - dialog.clientTop);
  dialog.scrollTop += Math.max(minimum, Math.min(0, maximum));
}

function visibleIn(element: Element, container: Element): boolean {
  const box = element.getBoundingClientRect();
  const frame = container.getBoundingClientRect();
  return box.bottom > frame.top && box.top < frame.bottom;
}

// Focus can remain on an input after the user scrolls to a button. Read the
// old clip before changing the height, which can itself clamp scrollTop.
function visibleFocus(dialog: HTMLElement): Element | null {
  const alert = dialog.querySelector('.blanco-object-link [role="alert"]');
  if (alert) {
    // A user may have scrolled away from the alert to reach Cancel.
    const message = alert.getBoundingClientRect();
    const frame = dialog.getBoundingClientRect();
    return message.top >= frame.top && message.bottom <= frame.bottom ? alert : null;
  }
  const field = dialog.ownerDocument.activeElement;
  if (!field || !dialog.contains(field)) return null;
  const list = field.closest(".blanco-link-targets");
  return visibleIn(field, list ?? dialog) ? field : null;
}

function revealFocus(dialog: HTMLElement, field: Element | null): void {
  if (field?.matches('[role="alert"]')) {
    revealLinkFeedback(dialog, field);
    return;
  }
  if (field?.matches(".blanco-link-targets button")) {
    field.scrollIntoView({ block: "nearest" });
    return;
  }
  if (!field?.matches("input")) return;
  const frame = dialog.getBoundingClientRect();
  const input = field.getBoundingClientRect();
  if (input.height > frame.height && dialog.matches(".blanco-object-link")) {
    // Center the input if the visible part of the pane is shorter than the input.
    dialog.scrollTop += Math.round((input.top + input.bottom - frame.top - frame.bottom) / 2);
  } else if (input.bottom > frame.bottom)
    dialog.scrollTop += Math.ceil(input.bottom - frame.bottom);
  else if (input.top < frame.top) dialog.scrollTop -= Math.ceil(frame.top - input.top);
}

// These overlays include the header and dock excluded by phoneWorkspace.
// Size also uses this placement with the keyboard closed.
export function usePhoneDialogLayout(dialog: HTMLElement | null, area: VisualArea | null): void {
  useLayoutEffect(() => {
    const host = dialog?.parentElement;
    if (!dialog || !host) return;
    if (!area) {
      if (!dialog.hasAttribute("data-keyboard-dialog")) return;
      const field = visibleFocus(dialog);
      dialog.style.removeProperty("--dialog-top");
      dialog.style.removeProperty("--dialog-height");
      dialog.removeAttribute("data-keyboard-dialog");
      revealFocus(dialog, field);
      return;
    }
    const measure = (): void => {
      const bounds = host.getBoundingClientRect();
      const viewportBottom = area.top + area.height;
      // Keep symmetric clearance on a full screen. A cropped pane may already
      // exclude one safe edge entirely, leaving more room for the focused field.
      const style = getComputedStyle(dialog);
      const safeTop = Number.parseFloat(style.getPropertyValue("--dialog-safe-top")) || 0;
      const safeBottom = Number.parseFloat(style.getPropertyValue("--dialog-safe-bottom")) || 0;
      const safe = Math.max(safeTop, safeBottom);
      const cropped =
        phoneKeyboardVisible(area) && (bounds.top > area.top || bounds.bottom < viewportBottom);
      const top = cropped
        ? Math.max(bounds.top, area.top + safeTop)
        : Math.max(bounds.top, area.top) + safe;
      const bottom = cropped
        ? Math.min(bounds.bottom, viewportBottom - safeBottom)
        : Math.min(bounds.bottom, viewportBottom) - safe;
      const available = Math.max(0, bottom - top);
      const height = `${String(available)}px`;
      const changed = dialog.style.getPropertyValue("--dialog-height") !== height;
      const field = changed ? visibleFocus(dialog) : null;
      const list = field ? dialog.querySelector('[role="listbox"]') : null;
      const selected = list?.querySelector('[role="option"][aria-selected="true"]');
      const revealOption = list && selected && visibleIn(selected, list);
      dialog.style.setProperty("--dialog-top", `${String(top - bounds.top)}px`);
      if (!changed) return;
      dialog.style.setProperty("--dialog-height", height);
      dialog.dataset["keyboardDialog"] = available < 5 * size["target.min"] ? "compact" : "normal";
      if (revealOption) selected.scrollIntoView({ block: "nearest" });
      revealFocus(dialog, field);
    };
    const onScroll = (event: Event): void => {
      if (event.target instanceof Node && event.target.contains(host)) measure();
    };
    measure();
    const observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    observer?.observe(host);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [dialog, area]);
}
