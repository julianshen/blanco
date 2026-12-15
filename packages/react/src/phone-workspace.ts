import { useLayoutEffect, useState, type RefObject } from "react";
import { observePlacement, type Area } from "./floating-placement";
import { workspace } from "./workspace-camera";

/** Visible stage coordinates between the phone header and bottom controls, including pinch/IME scroll. */
export function usePhoneWorkspace(
  stage: RefObject<HTMLElement | null>,
  active: boolean,
): Area | null {
  const [area, setArea] = useState<Area | null>(null);
  useLayoutEffect(() => {
    const el = stage.current;
    const board = el?.closest<HTMLElement>("[data-blanco-board]");
    if (!active || !el || !board) return;
    const vp = window.visualViewport;
    const measure = (): void => {
      const available = workspace(el);
      if (!available) {
        setArea(null);
        return;
      }
      const bounds = el.getBoundingClientRect();
      const x = Math.max(0, (vp?.offsetLeft ?? 0) - bounds.left);
      const y = Math.max(available.top, (vp?.offsetTop ?? 0) - bounds.top);
      const right = Math.min(
        available.right,
        vp ? vp.offsetLeft + vp.width - bounds.left : el.clientWidth,
      );
      const bottom = Math.min(
        available.bottom,
        vp ? vp.offsetTop + vp.height - bounds.top : el.clientHeight,
      );
      const width = Math.max(0, right - x),
        height = Math.max(0, bottom - y);
      setArea((old) =>
        old?.x === x && old.y === y && old.width === width && old.height === height
          ? old
          : { x, y, width, height },
      );
    };
    const stop = observePlacement(board, el, measure);
    vp?.addEventListener("resize", measure);
    vp?.addEventListener("scroll", measure);
    return () => {
      stop();
      vp?.removeEventListener("resize", measure);
      vp?.removeEventListener("scroll", measure);
    };
  }, [stage, active]);
  return active ? area : null;
}
