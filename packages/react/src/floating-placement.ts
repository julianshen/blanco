import { useLayoutEffect, useState, type RefObject, type CSSProperties } from "react";
import type { Editor } from "@blanco/editor";
import { createSceneIndex } from "@blanco/konva";
import { size } from "@blanco/theme";
import { boardElements } from "./board-dom";

// Embedders mark their own floating surfaces with data-blanco-occupied.
// The board measures those elements in the same coordinate space as its built-in controls.
const groups = [
  ".blanco-header-identity",
  ".blanco-header-actions",
  "[data-blanco-header-tools]",
  ".blanco-dock",
  ".blanco-history-tools",
  ".blanco-zoom-tools",
  ".blanco-desktop-inspector",
  ".blanco-notification",
  ".blanco-positioned-menu,.blanco-phone-menu",
  ".blanco-sections-panel",
  ".blanco-sections-focused",
  ".blanco-search-panel",
  ".blanco-search-result",
  ".blanco-selection-bar",
  "[data-blanco-occupied]",
  ".blanco-phone-bar,.blanco-phone-selection,.blanco-phone-fit,.blanco-phone-sheet",
  ".blanco-access-notice",
].join(",");

function floatingElements(board: HTMLElement, exclude: HTMLElement | null): HTMLElement[] {
  return boardElements(board, groups).filter(
    (element) =>
      element !== exclude &&
      !exclude?.contains(element) &&
      !element.contains(exclude) &&
      element.getClientRects().length > 0,
  );
}

export function occupiedBounds(board: HTMLElement, exclude: HTMLElement): DOMRect[] {
  return floatingElements(board, exclude)
    .map((i) => i.getBoundingClientRect())
    .filter((r) => r.width && r.height);
}

export interface Area {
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

const noAreas: readonly Area[] = [];

function translate(area: Area, x: number, y: number): Area {
  return { ...area, x: area.x + x, y: area.y + y };
}
function collides(a: Area, b: Area): boolean {
  return (
    a.x + a.width + gap > b.x &&
    a.x < b.x + b.width + gap &&
    a.y + a.height + gap > b.y &&
    a.y < b.y + b.height + gap
  );
}

type Side = "top" | "bottom" | "left" | "right";
const orders = {
  top: ["top", "bottom", "right", "left"],
  bottom: ["bottom", "top", "left", "right"],
  right: ["right", "left", "bottom", "top"],
} as const;

function anchoredPlace(
  viewport: Area,
  anchor: Area,
  width: number,
  height: number,
  occupied: readonly Area[],
  order: readonly Side[],
  scrollable = false,
  horizontalAnchor: Area = anchor,
) {
  const left = viewport.x + inset,
    right = viewport.x + viewport.width - inset;
  const top = viewport.y + inset,
    bottom = viewport.y + viewport.height - inset;
  if (right - left < width || bottom <= top) return;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  for (const constrain of scrollable ? [false, true] : [false]) {
    for (const side of order) {
      const x =
        side === "left"
          ? horizontalAnchor.x - width - gap
          : side === "right"
            ? horizontalAnchor.x + horizontalAnchor.width + gap
            : clamp(anchor.x + (anchor.width - width) / 2, left, right - width);
      if (x < left || x + width > right) continue;
      let lo = side === "bottom" ? anchor.y + anchor.height + gap : top;
      let hi = side === "top" ? anchor.y - gap : bottom;
      lo = Math.max(lo, top);
      hi = Math.min(hi, bottom);
      if (constrain && (side === "top" || side === "bottom")) {
        for (const wall of occupied) {
          if (x + width + gap <= wall.x || x >= wall.x + wall.width + gap) continue;
          if (side === "top" && wall.y < hi && wall.y + wall.height > lo)
            lo = Math.max(lo, wall.y + wall.height + gap);
          if (side === "bottom" && wall.y + wall.height > lo && wall.y < hi)
            hi = Math.min(hi, wall.y - gap);
        }
      }
      const h = constrain ? Math.min(height, hi - lo) : height;
      if (h <= 0 || (constrain && h < Math.min(height, size["target.min"] * 2)) || h > hi - lo)
        continue;
      const y =
        side === "top"
          ? hi - h
          : side === "bottom"
            ? lo
            : clamp(anchor.y + (anchor.height - h) / 2, lo, hi - h);
      const area = { x, y, width, height: h };
      if (!occupied.some((wall) => collides(area, wall))) return area;
    }
  }
}

/** Re-measure when an occupied surface appears, moves, resizes or is hidden. */
export function observePlacement(
  board: HTMLElement,
  element: HTMLElement,
  measure: () => void,
  extra: HTMLElement[] = [],
): () => void {
  let frame = 0;
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measure);
  };
  const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(schedule);
  const observe = () => {
    resize?.disconnect();
    for (const item of [
      board,
      element,
      ...extra,
      ...floatingElements(board, element === board ? null : element),
    ])
      resize?.observe(item);
    schedule();
  };
  const mutations = new MutationObserver((records) => {
    if (
      records.some((record) => {
        if (record.type === "attributes")
          return (
            record.target instanceof Element &&
            record.target !== element &&
            (record.target.matches(groups) || extra.includes(record.target as HTMLElement))
          );
        if (element !== board && element.contains(record.target)) return true;
        return [...record.addedNodes, ...record.removedNodes].some(
          (node) => node instanceof Element && (node.matches(groups) || node.querySelector(groups)),
        );
      })
    )
      observe();
  });
  observe();
  mutations.observe(board, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["hidden", "class", "style", "data-blanco-occupied"],
  });
  board.addEventListener("scroll", schedule, true);
  window.addEventListener("resize", schedule);
  measure();
  return () => {
    cancelAnimationFrame(frame);
    resize?.disconnect();
    mutations.disconnect();
    board.removeEventListener("scroll", schedule, true);
    window.removeEventListener("resize", schedule);
  };
}

export function useSelectionPlacement(
  bar: RefObject<HTMLDivElement | null>,
  visible: boolean,
  anchor: Area | null,
  obstacles: readonly Area[],
): { left: number; top: number; flipped: boolean; sheet: boolean } | undefined {
  const [placement, setPlacement] = useState<{
    left: number;
    top: number;
    flipped: boolean;
    sheet: boolean;
  }>();
  useLayoutEffect(() => {
    const element = bar.current,
      board = element?.closest<HTMLElement>("[data-blanco-board]");
    const stage = board && boardElements(board, "[data-blanco-stage]")[0];
    if (!visible || !element || !board || !stage || !anchor || !stage.clientWidth) return;
    return observePlacement(
      board,
      element,
      () => {
        const v = stage.getBoundingClientRect(),
          b = element.getBoundingClientRect();
        if (!v.width || !b.width) return;
        const a = translate(anchor, v.x, v.y);
        const walls = [
          ...floatingElements(board, element)
            .filter((i) => !i.matches(".blanco-positioned-menu"))
            .map((i) => i.getBoundingClientRect()),
          ...obstacles.map((o) => translate(o, v.x, v.y)),
        ];
        // Prefer the workspace above the bottom controls. A few pixels of clearance can keep
        // the bar above a low selection instead of flipping beside it at dock height.
        const dockTop = Math.min(
          v.bottom,
          ...boardElements(board, ".blanco-dock,.blanco-history-tools,.blanco-zoom-tools")
            .filter((control) => control.getClientRects().length)
            .map((control) => control.getBoundingClientRect().top),
        );
        const workspace = {
          x: v.x,
          y: v.y,
          width: v.width,
          height: Math.min(v.height, dockTop - v.y - gap + inset),
        };
        const result =
          anchoredPlace(workspace, a, b.width, b.height, walls, orders.top) ??
          anchoredPlace(v, a, b.width, b.height, walls, orders.top);
        const next = {
          left: result ? result.x - v.x + b.width / 2 : v.width / 2,
          top: result ? result.y - v.y : v.height - b.height - inset,
          flipped: result ? result.y >= a.y + a.height : true,
          sheet: !result,
        };
        setPlacement((old) =>
          old?.left === next.left &&
          old.top === next.top &&
          old.flipped === next.flipped &&
          old.sheet === next.sheet
            ? old
            : next,
        );
      },
      [stage],
    );
  }, [bar, visible, anchor, obstacles]);
  return placement;
}

export function useMenuPlacement(
  anchor: HTMLElement | null,
  element: HTMLElement | null,
  placement: "header" | "dock" | "rail",
  selection: readonly Area[] = noAreas,
): { style: CSSProperties; sheet: boolean } | undefined {
  const [layout, setLayout] = useState<{ style: CSSProperties; sheet: boolean }>();
  useLayoutEffect(() => {
    const board = anchor?.closest<HTMLElement>("[data-blanco-board]");
    if (!element || !board || !anchor || !board.clientWidth) return;
    return observePlacement(
      board,
      element,
      () => {
        const v = board.getBoundingClientRect();
        if (!v.width || !element.offsetWidth) return;
        const a = anchor.getBoundingClientRect();
        const parent = anchor.closest<HTMLElement>(
          ".blanco-header-identity,.blanco-header-actions,[data-blanco-header-tools],.blanco-dock,.blanco-history-tools,.blanco-zoom-tools,.blanco-selection-bar",
        );
        const anchorBounds = parent?.getBoundingClientRect();
        // Keep the trigger as the horizontal anchor, but clear the whole toolbar vertically.
        const around = anchorBounds
          ? { x: a.x, width: a.width, y: anchorBounds.y, height: anchorBounds.height }
          : a;
        const stage = boardElements(board, "[data-blanco-stage]")[0]?.getBoundingClientRect() ?? v;
        const active = selection.map((o) => translate(o, stage.x, stage.y));
        const walls = [...occupiedBounds(board, element), ...active];
        const x = Math.min(anchorBounds?.x ?? a.x, ...active.map((r) => r.x));
        const right = Math.max(anchorBounds?.right ?? a.right, ...active.map((r) => r.x + r.width));

        const width = Math.min(element.offsetWidth, v.width - inset * 2);
        const height = element.scrollHeight + element.offsetHeight - element.clientHeight;
        const result = anchoredPlace(
          v,
          around,
          width,
          height,
          walls,
          orders[placement === "header" ? "bottom" : placement === "dock" ? "top" : "right"],
          true,
          { x, y: around.y, width: right - x, height: around.height },
        );
        const parentBox = element.offsetParent?.getBoundingClientRect() ?? v;
        const style: CSSProperties = {
          position: "absolute",
          left: (result?.x ?? v.x + (v.width - width) / 2) - parentBox.x,
          top:
            (result?.y ?? v.y + v.height - Math.min(height, v.height - inset * 2) - inset) -
            parentBox.y,
          maxHeight: result?.height ?? v.height - inset * 2,
          maxWidth: v.width - inset * 2,
          overflowY: "auto",
          boxSizing: "border-box",
        };
        setLayout((old) =>
          old?.sheet === !result &&
          old.style.left === style.left &&
          old.style.top === style.top &&
          old.style.maxHeight === style.maxHeight &&
          old.style.maxWidth === style.maxWidth
            ? old
            : { style, sheet: !result },
        );
      },
      [anchor],
    );
  }, [anchor, element, placement, selection]);
  return element ? layout : undefined;
}

/** Places a floating navigation chip so it clears chrome and visible board objects. */
export function useClearChipPlacement(
  chip: RefObject<HTMLElement | null>,
  root: RefObject<HTMLDivElement | null>,
  editor: Editor,
  visible: boolean,
  clearance: number,
): CSSProperties | undefined {
  const [style, setStyle] = useState<CSSProperties>();
  useLayoutEffect(() => {
    const element = chip.current;
    const board = root.current;
    if (!visible || !element || !board) return;
    const index = createSceneIndex((type) => editor.shape(type));
    index.update(editor.session.snapshot().scene);
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    const measure = () => {
      const boardBox = board.getBoundingClientRect();
      if (!boardBox.width || !boardBox.height || !element.offsetWidth || !element.offsetHeight)
        return;
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      const preferred: Area = {
        x: boardBox.x + (boardBox.width - width) / 2,
        y: boardBox.y + clearance + inset,
        width,
        height,
      };
      const stage = boardElements(board, "[data-blanco-stage]")[0]?.getBoundingClientRect();
      const obstacles: Area[] = [...occupiedBounds(board, element)];
      if (stage) {
        const { zoom, offsetX, offsetY } = editor.view().camera;
        const viewportWorld = {
          minX: -offsetX / zoom,
          minY: -offsetY / zoom,
          maxX: (stage.width - offsetX) / zoom,
          maxY: (stage.height - offsetY) / zoom,
        };
        for (const { id } of index.query(viewportWorld)) {
          const bounds = index.get(id)?.worldBounds;
          if (!bounds) continue;
          const x = stage.x + bounds.minX * zoom + offsetX;
          const y = stage.y + bounds.minY * zoom + offsetY;
          const w = (bounds.maxX - bounds.minX) * zoom;
          const h = (bounds.maxY - bounds.minY) * zoom;
          if (w > 0 && h > 0) obstacles.push({ x, y, width: w, height: h });
        }
      }
      const placed = freePlace(boardBox, preferred, obstacles);
      if (!placed) return;
      const left = Math.round(placed.x - boardBox.x);
      const top = Math.round(placed.y - boardBox.y);
      setStyle((old) =>
        old?.left === left && old.top === top
          ? old
          : {
              insetInlineStart: left,
              insetBlockStart: top,
              insetBlockEnd: "auto",
              translate: "none",
              left,
              top,
            },
      );
    };
    const disconnect = observePlacement(board, element, measure);
    const stopScene = editor.session.subscribe(() => {
      index.update(editor.session.snapshot().scene);
      measure();
    });
    const stopView = editor.subscribeView(() => {
      if (settleTimer !== undefined) clearTimeout(settleTimer);
      settleTimer = setTimeout(measure, 80);
    });
    return () => {
      if (settleTimer !== undefined) clearTimeout(settleTimer);
      disconnect();
      stopScene();
      stopView();
      index.dispose();
    };
  }, [chip, clearance, editor, root, visible]);
  return visible ? style : undefined;
}
