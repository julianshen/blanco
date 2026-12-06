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

/** Track explicitly opened host panels in this board, including hosts that hide and reuse a panel. */
export function useHostPanelVisible(root: RefObject<HTMLElement | null>): boolean {
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const board = root.current;
    if (!board) return;
    const selector = '[data-blanco-occupied="panel"], .blanco-ui-menu[aria-label="People"]';
    const measure = () => {
      setOpen(
        boardElements(board, selector).some(
          (panel) => !panel.closest("[hidden]") && panel.getClientRects().length > 0,
        ),
      );
    };
    const observer = new MutationObserver((records) => {
      if (
        records.some((r) => {
          if (r.type === "attributes")
            return (
              r.target instanceof Element &&
              (r.target.matches(selector) || !!r.target.querySelector(selector))
            );
          return [...r.addedNodes, ...r.removedNodes].some(
            (node) =>
              node instanceof Element && (node.matches(selector) || !!node.querySelector(selector)),
          );
        })
      )
        measure();
    });
    observer.observe(board, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["hidden", "open", "data-blanco-occupied"],
    });
    window.addEventListener("resize", measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [root]);
  return open;
}
