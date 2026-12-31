import { flushSync } from "react-dom";
import { useLayoutEffect, useRef, useState, type RefObject, type CSSProperties } from "react";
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
  ".blanco-pen-panel",
  ".blanco-history-tools",
  ".blanco-zoom-tools,.blanco-minimap",
  ".blanco-desktop-inspector",
  ".blanco-notification",
  ".blanco-positioned-menu,.blanco-phone-menu",
  ".blanco-sections-panel",
  ".blanco-sections-focused",
  ".blanco-search-panel",
  ".blanco-search-result",
  ".blanco-selection-bar",
  ".blanco-selected-link",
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
export const inset = size.space["3"];

export function freePlace(
  bounds: Area,
  object: Area,
  occupied: readonly Area[],
  allowOverlap = false,
): { readonly x: number; readonly y: number } | undefined {
  const maxX = bounds.x + bounds.width - object.width - inset;
  const maxY = bounds.y + bounds.height - object.height - inset;
  if (maxX < bounds.x + inset || maxY < bounds.y + inset) return undefined;
  const xs = new Set([
    object.x,
    ...occupied.flatMap((p) => [p.x - object.width - gap, p.x + p.width + gap]),
  ]);
  let best: { readonly x: number; readonly y: number } | undefined;
  let distance = Infinity;
  const minY = bounds.y + inset;
  const sorted = [...occupied].sort((a, b) => a.y - b.y);
  // The nearest clear position is either the preferred point or flush with an obstacle.
  // Sweep free vertical intervals at each candidate x, instead of testing every x/y
  // pair against every nearby object on a crowded canvas.
  if (!allowOverlap) {
    for (const left of xs) {
      const x = Math.max(bounds.x + inset, Math.min(maxX, left));
      if (Math.abs(x - object.x) >= distance) continue;
      const consider = (lo: number, hi: number): void => {
        if (hi < lo) return;
        const y = Math.max(lo, Math.min(object.y, hi));
        const score = Math.hypot(x - object.x, y - object.y);
        if (score < distance) {
          distance = score;
          best = { x, y };
        }
      };
      let lo = minY;
      for (const wall of sorted) {
        if (x + object.width + gap <= wall.x || x >= wall.x + wall.width + gap) continue;
        consider(lo, Math.min(maxY, wall.y - gap - object.height));
        lo = Math.max(lo, wall.y + wall.height + gap);
        if (lo > maxY) break;
      }
      consider(lo, maxY);
    }
    return best;
  }

  // Only the fixed controls remain when no fully clear position exists.
  const ys = new Set([
    object.y,
    ...occupied.flatMap((p) => [p.y - object.height - gap, p.y + p.height + gap]),
  ]);
  let leastOverlap = Infinity;
  for (const left of xs) {
    const x = Math.max(bounds.x + inset, Math.min(maxX, left));
    for (const top of ys) {
      const y = Math.max(minY, Math.min(maxY, top));
      const score = Math.hypot(x - object.x, y - object.y);
      const overlap = occupied.reduce(
        (total, wall) =>
          total +
          Math.max(
            0,
            Math.min(x + object.width, wall.x + wall.width + gap) - Math.max(x, wall.x - gap),
          ) *
            Math.max(
              0,
              Math.min(y + object.height, wall.y + wall.height + gap) - Math.max(y, wall.y - gap),
            ),
        0,
      );
      if (overlap > leastOverlap || (overlap === leastOverlap && score >= distance)) continue;
      leastOverlap = overlap;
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

interface SelectionPlacement {
  left: number;
  top: number;
  flipped: boolean;
  sheet: boolean;
  zIndex: number | undefined;
}

/** Only the board child's stacking level competes with the selection bar. */
export function selectionLayerAbove(board: HTMLElement, surface: HTMLElement): number | undefined {
  let child = surface;
  while (child.parentElement && child.parentElement !== board) child = child.parentElement;
  if (child.parentElement !== board) return undefined;
  const level = Number.parseInt(getComputedStyle(child).zIndex, 10);
  // Keep the bar at or above its normal layer (4) but below menus (8) and dialogs.
  return Number.isFinite(level) ? Math.min(7, Math.max(4, level + 1)) : undefined;
}

export function useSelectionPlacement(
  bar: RefObject<HTMLDivElement | null>,
  visible: boolean,
  anchor: Area | null,
  obstacles: readonly Area[],
): SelectionPlacement | undefined {
  const [placement, setPlacement] = useState<SelectionPlacement>();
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
        const object = translate(anchor, v.x, v.y);
        const targets = boardElements(board, "[data-blanco-quick-clearance]").map((el) =>
          el.getBoundingClientRect(),
        );
        // anchoredPlace adds its own gap. Clear each hit box without counting the gap twice.
        const top = Math.min(object.y, ...targets.map((r) => r.top + gap));
        const bottom = Math.max(object.y + object.height, ...targets.map((r) => r.bottom - gap));
        const a = { ...object, y: top, height: bottom - top };
        const surfaces = floatingElements(board, element).filter(
          (i) => !i.matches(".blanco-positioned-menu"),
        );
        const surfaceBounds = surfaces.map((el) => el.getBoundingClientRect());
        const walls = [...surfaceBounds, ...obstacles.map((o) => translate(o, v.x, v.y))];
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
        // All four anchored positions can be blocked while there is still room for a sheet.
        // Keep its preferred bottom-centre position only when the controls leave it clear.
        const preferred = {
          x: v.x + (v.width - b.width) / 2,
          y: v.bottom - b.height - inset,
          width: b.width,
          height: b.height,
        };
        const clear = result ?? freePlace(v, preferred, [...walls, a]);
        const controls = clear
          ? []
          : surfaceBounds.filter((_, i) =>
              surfaces[i]?.matches(
                ".blanco-dock,.blanco-history-tools,.blanco-zoom-tools,.blanco-minimap",
              ),
            );
        const position =
          clear ??
          freePlace(v, preferred, surfaceBounds) ??
          freePlace(v, preferred, controls, true) ??
          preferred;
        let zIndex: number | undefined;
        if (!clear) {
          for (const [i, wall] of surfaceBounds.entries()) {
            if (
              position.x >= wall.right ||
              position.x + b.width <= wall.left ||
              position.y >= wall.bottom ||
              position.y + b.height <= wall.top
            )
              continue;
            const surface = surfaces[i];
            const level = surface && selectionLayerAbove(board, surface);
            if (level !== undefined) zIndex = Math.max(zIndex ?? level, level);
          }
        }
        const parent = element.offsetParent instanceof HTMLElement ? element.offsetParent : board;
        const origin = parent.getBoundingClientRect();
        const next = {
          left: position.x - origin.x + b.width / 2 - parent.clientLeft + parent.scrollLeft,
          top: position.y - origin.y - parent.clientTop + parent.scrollTop,
          flipped: result ? result.y >= a.y + a.height : true,
          sheet: !result,
          zIndex,
        };
        setPlacement((old) =>
          old?.left === next.left &&
          old.top === next.top &&
          old.flipped === next.flipped &&
          old.sheet === next.sheet &&
          old.zIndex === next.zIndex
            ? old
            : next,
        );
      },
      [stage],
    );
  }, [bar, visible, anchor, obstacles]);
  return placement;
}

function observeMenuPlacement(
  board: HTMLElement,
  element: HTMLElement,
  measure: () => void,
  anchor: HTMLElement,
): () => void {
  const stop = observePlacement(board, element, measure, [anchor]);
  const identity =
    anchor.hasAttribute("data-blanco-board-actions") && anchor.closest(".blanco-header-identity");
  if (!identity) return stop;

  // Closing the title editor (or changing the save label) can move Board actions
  // without resizing either the button or its group. Place the open menu before
  // paint, including when the save finishes well after the menu took focus.
  const changes = new MutationObserver(() => {
    flushSync(measure);
  });
  changes.observe(identity, {
    subtree: true,
    childList: true,
    characterData: true,
    attributeFilter: ["readonly", "aria-invalid"],
  });
  return () => {
    changes.disconnect();
    stop();
  };
}

export function useMenuPlacement(
  anchor: HTMLElement | null,
  element: HTMLElement | null,
  placement: "header" | "dock" | "rail" | "pointer",
  selection: readonly Area[] = noAreas,
): { style: CSSProperties; sheet: boolean } | undefined {
  const [layout, setLayout] = useState<{ style: CSSProperties; sheet: boolean }>();
  useLayoutEffect(() => {
    const board = anchor?.closest<HTMLElement>("[data-blanco-board]");
    if (!element || !board || !anchor || !board.clientWidth) return;
    return observeMenuPlacement(
      board,
      element,
      () => {
        const v = board.getBoundingClientRect();
        if (!v.width || !element.offsetWidth) return;
        const a = anchor.getBoundingClientRect();
        const parent = anchor.closest<HTMLElement>(
          ".blanco-header-identity,.blanco-header-actions,[data-blanco-header-tools],.blanco-dock,.blanco-history-tools,.blanco-zoom-tools,.blanco-minimap,.blanco-selection-bar",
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
        const pointPlacement =
          placement === "pointer"
            ? freePlace(v, { x: a.x, y: a.y, width, height }, walls)
            : undefined;
        // A long selection menu can scroll above or below its trigger before falling
        // back beside the entire selection (which may span most of the canvas).
        const vertical =
          placement === "header" && active.length > 0
            ? anchoredPlace(v, around, width, height, walls, ["bottom", "top"], true)
            : undefined;
        const result = pointPlacement
          ? { ...pointPlacement, height }
          : (vertical ??
            anchoredPlace(
              v,
              around,
              width,
              height,
              walls,
              orders[placement === "header" ? "bottom" : placement === "dock" ? "top" : "right"],
              true,
              { x, y: around.y, width: right - x, height: around.height },
            ));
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
      anchor,
    );
  }, [anchor, element, placement, selection]);
  return element ? layout : undefined;
}

/** Places a floating navigation chip among bounded candidates using spatial index queries. */
export function placeClearChip(
  boardBox: Area,
  chipSize: { readonly width: number; readonly height: number },
  clearance: number,
  chromeObstacles: readonly Area[],
  index: Pick<ReturnType<typeof createSceneIndex>, "query" | "get">,
  camera: { readonly zoom: number; readonly offsetX: number; readonly offsetY: number },
  stageBox: Area | undefined,
  targetIds: ReadonlySet<string> = new Set(),
): { readonly x: number; readonly y: number } | undefined {
  const { width, height } = chipSize;
  if (boardBox.width < width + inset * 2 || boardBox.height < height + clearance + inset * 2)
    return undefined;
  const minX = boardBox.x + inset;
  const maxX = boardBox.x + boardBox.width - width - inset;
  const minY = boardBox.y + clearance + inset;
  const maxY = boardBox.y + boardBox.height - height - inset;
  const clampX = (x: number) => Math.max(minX, Math.min(maxX, x));
  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  const cx = clampX(boardBox.x + (boardBox.width - width) / 2);
  const midY = clampY(boardBox.y + (boardBox.height - height) / 2);
  const rawCandidates = [
    { x: cx, y: minY },
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: cx, y: maxY },
    { x: minX, y: maxY },
    { x: maxX, y: maxY },
    { x: minX, y: midY },
    { x: maxX, y: midY },
  ];
  if (stageBox && camera.zoom > 0 && targetIds.size > 0) {
    let minLeft = Number.POSITIVE_INFINITY;
    let minTop = Number.POSITIVE_INFINITY;
    let maxRight = Number.NEGATIVE_INFINITY;
    let maxBottom = Number.NEGATIVE_INFINITY;
    for (const id of targetIds) {
      const record = index.get(id);
      if (!record) continue;
      minLeft = Math.min(
        minLeft,
        record.worldBounds.minX * camera.zoom + camera.offsetX + stageBox.x,
      );
      minTop = Math.min(
        minTop,
        record.worldBounds.minY * camera.zoom + camera.offsetY + stageBox.y,
      );
      maxRight = Math.max(
        maxRight,
        record.worldBounds.maxX * camera.zoom + camera.offsetX + stageBox.x,
      );
      maxBottom = Math.max(
        maxBottom,
        record.worldBounds.maxY * camera.zoom + camera.offsetY + stageBox.y,
      );
    }
    if (Number.isFinite(minLeft)) {
      const matchMidY = clampY((minTop + maxBottom - height) / 2);
      rawCandidates.push(
        { x: cx, y: clampY(minTop - height - gap - 1) },
        { x: cx, y: clampY(maxBottom + gap + 1) },
        { x: clampX(minLeft - width - gap - 1), y: matchMidY },
        { x: clampX(maxRight + gap + 1), y: matchMidY },
      );
    }
  }
  const seen = new Set<string>();
  const candidates = rawCandidates.filter(({ x, y }) => {
    const key = `${String(Math.round(x))},${String(Math.round(y))}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const preferred = { x: cx, y: minY };
  let best:
    | {
        readonly x: number;
        readonly y: number;
        readonly chromeOverlap: number;
        readonly targetOverlap: number;
        readonly otherHits: number;
        readonly dist: number;
      }
    | undefined;

  for (const cand of candidates) {
    const rect: Area = { x: cand.x, y: cand.y, width, height };
    const chromeOverlap = chromeObstacles.some((wall) => collides(rect, wall)) ? 1 : 0;
    let targetOverlap = 0;
    let otherHits = 0;
    if (stageBox && camera.zoom > 0) {
      const hits = index.query({
        minX: (cand.x - gap - stageBox.x - camera.offsetX) / camera.zoom,
        minY: (cand.y - gap - stageBox.y - camera.offsetY) / camera.zoom,
        maxX: (cand.x + width + gap - stageBox.x - camera.offsetX) / camera.zoom,
        maxY: (cand.y + height + gap - stageBox.y - camera.offsetY) / camera.zoom,
      });
      for (const hit of hits) {
        if (targetIds.has(hit.id)) targetOverlap = 1;
        else otherHits++;
      }
    }
    const dist = Math.hypot(cand.x - preferred.x, cand.y - preferred.y);
    if (
      !best ||
      chromeOverlap < best.chromeOverlap ||
      (chromeOverlap === best.chromeOverlap &&
        (targetOverlap < best.targetOverlap ||
          (targetOverlap === best.targetOverlap &&
            (otherHits < best.otherHits || (otherHits === best.otherHits && dist < best.dist)))))
    ) {
      best = { x: cand.x, y: cand.y, chromeOverlap, targetOverlap, otherHits, dist };
    }
  }
  return best ? { x: best.x, y: best.y } : undefined;
}

/** Places a floating navigation chip so it clears chrome and visible board objects. */
export function useClearChipPlacement(
  chip: RefObject<HTMLElement | null>,
  root: RefObject<HTMLDivElement | null>,
  editor: Editor,
  visible: boolean,
  clearance: number,
  targetIds?: ReadonlySet<string>,
  canReposition?: () => boolean,
): CSSProperties | undefined {
  const [style, setStyle] = useState<CSSProperties>();
  const targetIdsRef = useRef(targetIds);
  targetIdsRef.current = targetIds;
  const canRepositionRef = useRef(canReposition);
  canRepositionRef.current = canReposition;
  const measureRef = useRef<(() => void) | undefined>(undefined);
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
      const stage = boardElements(board, "[data-blanco-stage]")[0]?.getBoundingClientRect();
      const placed = placeClearChip(
        boardBox,
        { width: element.offsetWidth, height: element.offsetHeight },
        clearance,
        occupiedBounds(board, element),
        index,
        editor.view().camera,
        stage,
        targetIdsRef.current,
      );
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
    measureRef.current = measure;
    const maybeMeasure = () => {
      if (canRepositionRef.current && !canRepositionRef.current()) return;
      measure();
    };
    const disconnect = observePlacement(board, element, maybeMeasure);
    const stopScene = editor.session.subscribe(() => {
      index.update(editor.session.snapshot().scene);
      maybeMeasure();
    });
    const stopView = editor.subscribeView(() => {
      if (canRepositionRef.current && !canRepositionRef.current()) return;
      if (settleTimer !== undefined) clearTimeout(settleTimer);
      settleTimer = setTimeout(maybeMeasure, 80);
    });
    return () => {
      measureRef.current = undefined;
      if (settleTimer !== undefined) clearTimeout(settleTimer);
      disconnect();
      stopScene();
      stopView();
      index.dispose();
    };
  }, [chip, clearance, editor, root, visible]);
  useLayoutEffect(() => {
    targetIdsRef.current = targetIds;
    if (visible) measureRef.current?.();
  }, [targetIds, visible]);
  return visible ? style : undefined;
}
