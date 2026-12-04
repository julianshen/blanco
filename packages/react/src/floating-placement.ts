import { useLayoutEffect, useState, type RefObject } from "react";
import { size } from "@blanco/theme";
import { boardElements } from "./board-dom";

const groups = [
  ".blanco-header-identity",
  ".blanco-header-actions",
  "[data-blanco-header-tools]",
  ".blanco-dock",
  ".blanco-history-tools",
  ".blanco-zoom-tools",
  ".blanco-desktop-inspector",
  ".demo-canvas-inspector:has(.blanco-desktop-inspector)",
  ".blanco-notification",
  ".blanco-sections-panel",
  ".blanco-sections-focused",
  ".blanco-search-panel",
  ".blanco-search-result",
  ".blanco-selection-bar",
  ".demo-header-file-panel",
  ".demo-board-links",
  ".demo-comment-panel",
  ".demo-activity-panel",
  ".demo-versions-panel",
  ".blanco-access-notice",
].join(",");

function floatingElements(board: HTMLElement, exclude: HTMLElement | null): HTMLElement[] {
  return boardElements(board, groups).filter(
    (element) =>
      element !== exclude && !element.contains(exclude) && element.getClientRects().length > 0,
  );
}

interface Area {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const gap = size.space["2"];
const inset = size.space["3"];

export function freePlace(
  bounds: Area,
  object: Area,
  occupied: readonly Area[],
): { readonly x: number; readonly y: number } | undefined {
  const maxX = bounds.x + bounds.width - object.width - inset;
  const maxY = bounds.y + bounds.height - object.height - inset;
  if (maxX < bounds.x + inset || maxY < bounds.y + inset) return undefined;
  const xs = new Set([
    object.x,
    ...occupied.flatMap((p) => [p.x - object.width - gap, p.x + p.width + gap]),
  ]);
  const ys = new Set([
    object.y,
    ...occupied.flatMap((p) => [p.y - object.height - gap, p.y + p.height + gap]),
  ]);
  let best: { readonly x: number; readonly y: number } | undefined;
  let distance = Infinity;
  for (const left of xs) {
    const x = Math.max(bounds.x + inset, Math.min(maxX, left));
    for (const top of ys) {
      const y = Math.max(bounds.y + inset, Math.min(maxY, top));
      const score = Math.hypot(x - object.x, y - object.y);
      if (
        score >= distance ||
        occupied.some(
          (p) =>
            x + object.width + gap > p.x &&
            x < p.x + p.width + gap &&
            y + object.height + gap > p.y &&
            y < p.y + p.height + gap,
        )
      )
        continue;
      distance = score;
      best = { x, y };
    }
  }
  return best;
}

export function revealPoint(
  stage: HTMLElement,
  x: number,
  y: number,
  half: number,
): { readonly x: number; readonly y: number } {
  const board = stage.closest<HTMLElement>("[data-blanco-board]");
  const viewport = stage.getBoundingClientRect();
  const safe =
    board &&
    freePlace(
      viewport,
      { x: viewport.x + x - half, y: viewport.y + y - half, width: half * 2, height: half * 2 },
      floatingElements(board, stage).map((element) => element.getBoundingClientRect()),
    );
  return safe ? { x: safe.x - viewport.x + half, y: safe.y - viewport.y + half } : { x, y };
}

export function useSelectionPlacement(
  bar: RefObject<HTMLDivElement | null>,
  visible: boolean,
  centre: number,
  top: number,
  bottom: number,
): { readonly left: number; readonly top: number; readonly flipped: boolean } | undefined {
  const [placement, setPlacement] = useState<{
    readonly left: number;
    readonly top: number;
    readonly flipped: boolean;
  }>();
  useLayoutEffect(() => {
    const element = bar.current;
    const board = element?.closest<HTMLElement>("[data-blanco-board]");
    const stage = board && boardElements(board, "[data-blanco-stage]")[0];
    if (!visible || !element || !board || !stage) return;
    const measure = () => {
      const viewport = stage.getBoundingClientRect();
      const barBounds = element.getBoundingClientRect();
      const occupied = floatingElements(board, element).map((item) => item.getBoundingClientRect());
      const above = top - barBounds.height - gap;
      const flipped = above < size["header.height"];
      const target = {
        x: viewport.x + centre - barBounds.width / 2,
        y: viewport.y + (flipped ? bottom + gap : above),
        width: barBounds.width,
        height: barBounds.height,
      };
      const placement = freePlace(viewport, target, occupied);
      if (!placement) return;
      const next = {
        left: placement.x - viewport.x + barBounds.width / 2,
        top: placement.y - viewport.y,
        flipped: placement.y >= viewport.y + top,
      };
      setPlacement((previous) =>
        previous?.left === next.left &&
        previous.top === next.top &&
        previous.flipped === next.flipped
          ? previous
          : next,
      );
    };
    const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    const observe = () => {
      resize?.disconnect();
      for (const item of [stage, element, ...floatingElements(board, element)])
        resize?.observe(item);
      measure();
    };
    const mutations = new MutationObserver((records) => {
      if (
        records.some(({ addedNodes, removedNodes }) =>
          [...addedNodes, ...removedNodes].some(
            (node) =>
              node instanceof Element && (node.matches(groups) || node.querySelector(groups)),
          ),
        )
      )
        observe();
    });
    observe();
    mutations.observe(board, { childList: true, subtree: true });
    return () => {
      mutations.disconnect();
      resize?.disconnect();
    };
  }, [bar, visible, centre, top, bottom]);
  return placement;
}
