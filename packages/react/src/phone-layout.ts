import { useEffect, useState, useSyncExternalStore } from "react";
import { breakpoint } from "@blanco/theme";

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
  readonly height: number;
  readonly bottom: number;
}

function measureViewport(): VisualArea {
  const view = window.visualViewport;
  return {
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
