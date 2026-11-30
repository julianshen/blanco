import { useLayoutEffect, useState, type RefObject } from "react";

export function boardElements(root: HTMLElement | null, selector: string): HTMLElement[] {
  if (!root) return [];
  return [...root.querySelectorAll<HTMLElement>(selector)].filter(
    (element) => element.closest("[data-blanco-board]") === root,
  );
}

/** The lower edge of the header and any adjoining host tools, in board coordinates. */
export function useHeaderClearance(root: RefObject<HTMLDivElement | null>): number {
  const [bottom, setBottom] = useState(0);
  useLayoutEffect(() => {
    const board = root.current;
    if (!board) return;
    const items = boardElements(board, ".blanco-header, [data-blanco-header-tools]");
    const measure = () => {
      const top = board.getBoundingClientRect().top;
      setBottom(
        Math.max(
          0,
          ...items
            .filter((item) => item.getClientRects().length > 0)
            .map((item) => item.getBoundingClientRect().bottom - top),
        ),
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(board);
    for (const item of items) observer.observe(item);
    return () => {
      observer.disconnect();
    };
  }, [root]);
  return bottom;
}
