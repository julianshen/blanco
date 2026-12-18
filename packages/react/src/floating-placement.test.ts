// @vitest-environment jsdom
import { createElement, useRef } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSceneIndex } from "@blanco/konva";
import { collectRuleSet, type Editor } from "@blanco/editor";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";
import {
  freePlace,
  placeClearChip,
  selectionLayerAbove,
  useClearChipPlacement,
} from "./floating-placement";

afterEach(cleanup);

const rules = collectRuleSet([]);
if (!rules.ok) throw new Error(rules.problem.message);
const shape = (type: string) => rules.value.shape(type);

describe("TASK-139 fix4 (2 & 3): placeClearChip", () => {
  it("places a chip among 2,000 objects using bounded spatial queries and candidate hits", () => {
    const nodes = Array.from({ length: 2000 }, (_, i) =>
      makeNode(`n-${String(i)}`, {
        type: "core.rect",
        pose: { x: (i % 50) * 200, y: Math.floor(i / 50) * 200, w: 120, h: 80, r: 0 },
      }),
    );
    const index = createSceneIndex(shape);
    index.update(makeScene(nodes));
    const querySpy = vi.spyOn(index, "query");

    const boardBox = { x: 0, y: 0, width: 1440, height: 900 };
    const getSpy = vi.spyOn(index, "get");
    const targets = new Set(["n-0"]);
    const hitSpy = vi.spyOn(targets, "has");
    const placed = placeClearChip(
      boardBox,
      { width: 220, height: 48 },
      60,
      [],
      index,
      { zoom: 1, offsetX: 0, offsetY: 0 },
      boardBox,
      targets,
    );

    expect(placed).toBeDefined();
    expect(getSpy.mock.calls.length).toBeLessThanOrEqual(targets.size);
    expect(querySpy).toHaveBeenCalled();
    expect(querySpy.mock.calls.length).toBeLessThanOrEqual(12);
    // On this 200-unit grid the padded chip spans at most two columns and one row.
    for (const result of querySpy.mock.results) {
      if (result.type !== "return") throw new Error("Expected a completed spatial query");
      expect(result.value.length).toBeLessThanOrEqual(2);
    }
    expect(hitSpy.mock.calls.length).toBeLessThanOrEqual(2 * querySpy.mock.calls.length);
    index.dispose();
  });

  it("when a frame covers the viewport, falls back to a spot clear of the current match", () => {
    const frame = makeNode("frame", {
      type: "core.section",
      pose: { x: -200, y: -200, w: 2000, h: 1400, r: 0 },
    });
    const match = makeNode("match", {
      type: "core.sticky",
      pose: { x: 640, y: 80, w: 160, h: 160, r: 0 },
    });
    const index = createSceneIndex(shape);
    index.update(makeScene([frame, match]));

    const boardBox = { x: 0, y: 0, width: 1440, height: 900 };
    const chipSize = { width: 240, height: 48 };
    const placed = placeClearChip(
      boardBox,
      chipSize,
      60,
      [],
      index,
      { zoom: 1, offsetX: 0, offsetY: 0 },
      boardBox,
      new Set(["match"]),
    );

    expect(placed).toBeDefined();
    if (placed) {
      const overlapsMatch =
        placed.x < match.pose.x + match.pose.w &&
        placed.x + chipSize.width > match.pose.x &&
        placed.y < match.pose.y + match.pose.h &&
        placed.y + chipSize.height > match.pose.y;
      expect(overlapsMatch).toBe(false);
    }
    index.dispose();
  });
});

describe("TASK-139 fix5 (1 & 2): match-adjacent candidates and persistent scene index", () => {
  it("places a chip in the clear strip below a full-width match and above the dock on 390x844", () => {
    const match = makeNode("match", {
      type: "core.sticky",
      pose: { x: 0, y: 70, w: 390, h: 430, r: 0 },
    });
    const index = createSceneIndex(shape);
    index.update(makeScene([match]));

    const boardBox = { x: 0, y: 0, width: 390, height: 844 };
    const chipSize = { width: 240, height: 48 };
    const dock = { x: 0, y: 772, width: 390, height: 72 };
    const placed = placeClearChip(
      boardBox,
      chipSize,
      60,
      [dock],
      index,
      { zoom: 1, offsetX: 0, offsetY: 0 },
      boardBox,
      new Set(["match"]),
    );

    expect(placed).toBeDefined();
    if (placed) {
      expect(placed.y).toBeGreaterThanOrEqual(500);
      expect(placed.y + chipSize.height).toBeLessThanOrEqual(772);
    }
    index.dispose();
  });

  it("reuses the scene index across targetIds changes without rebuilding", () => {
    const a = makeNode("a", { type: "core.sticky", pose: { x: 40, y: 80, w: 120, h: 120, r: 0 } });
    const b = makeNode("b", { type: "core.sticky", pose: { x: 40, y: 300, w: 120, h: 120, r: 0 } });
    const fake = createFakeSession({ scene: makeScene([a, b]) });
    const shapeSpy = vi.fn(shape);
    const editor = {
      shape: shapeSpy,
      session: fake.session,
      view: () => ({ camera: { zoom: 1, offsetX: 0, offsetY: 0 } }),
      subscribeView: () => vi.fn(),
    } as unknown as Editor;

    function Harness({ targetIds }: { readonly targetIds: ReadonlySet<string> }) {
      const rootRef = useRef<HTMLDivElement | null>(null);
      const chipRef = useRef<HTMLDivElement | null>(null);
      useClearChipPlacement(chipRef, rootRef, editor, true, 60, targetIds);
      return createElement(
        "div",
        { ref: rootRef },
        createElement("div", { "data-blanco-stage": "" }),
        createElement("div", { ref: chipRef }),
      );
    }

    const { rerender } = render(createElement(Harness, { targetIds: new Set(["a"]) }));
    const initialCalls = shapeSpy.mock.calls.length;
    expect(initialCalls).toBeGreaterThan(0);

    rerender(createElement(Harness, { targetIds: new Set(["b"]) }));
    expect(shapeSpy.mock.calls.length).toBe(initialCalls);
  });

  it("stops repositioning on camera updates once canReposition returns false", () => {
    vi.useFakeTimers();
    try {
      const a = makeNode("a", {
        type: "core.sticky",
        pose: { x: 340, y: 60, w: 120, h: 120, r: 0 },
      });
      const fake = createFakeSession({ scene: makeScene([a]) });
      let camera = { zoom: 1, offsetX: 0, offsetY: 0 };
      const viewListeners = new Set<() => void>();
      const editor = {
        shape,
        session: fake.session,
        view: () => ({ camera }),
        subscribeView: (listener: () => void) => {
          viewListeners.add(listener);
          return () => {
            viewListeners.delete(listener);
          };
        },
      } as unknown as Editor;

      let allowed = true;
      let latestStyle: { left?: number; top?: number } | undefined;
      function Harness() {
        const rootRef = useRef<HTMLDivElement | null>(null);
        const chipRef = useRef<HTMLDivElement | null>(null);
        latestStyle = useClearChipPlacement(
          chipRef,
          rootRef,
          editor,
          true,
          60,
          new Set(["a"]),
          () => allowed,
        ) as { left?: number; top?: number } | undefined;
        return createElement(
          "div",
          {
            ref: (el: HTMLDivElement | null) => {
              rootRef.current = el;
              if (el) {
                Object.defineProperty(el, "getBoundingClientRect", {
                  configurable: true,
                  value: () => ({
                    x: 0,
                    y: 0,
                    left: 0,
                    top: 0,
                    width: 800,
                    height: 600,
                    right: 800,
                    bottom: 600,
                  }),
                });
              }
            },
          },
          createElement("div", {
            "data-blanco-stage": "",
            ref: (el: HTMLDivElement | null) => {
              if (el) {
                Object.defineProperty(el, "getBoundingClientRect", {
                  configurable: true,
                  value: () => ({
                    x: 0,
                    y: 0,
                    left: 0,
                    top: 0,
                    width: 800,
                    height: 600,
                    right: 800,
                    bottom: 600,
                  }),
                });
              }
            },
          }),
          createElement("div", {
            ref: (el: HTMLDivElement | null) => {
              chipRef.current = el;
              if (el) {
                Object.defineProperty(el, "offsetWidth", { configurable: true, value: 100 });
                Object.defineProperty(el, "offsetHeight", { configurable: true, value: 36 });
              }
            },
          }),
        );
      }

      render(createElement(Harness));

      // Trigger initial placement with camera at (0, 0) where node `a` covers top-center (350, 60)
      act(() => {
        for (const listener of viewListeners) listener();
        vi.advanceTimersByTime(100);
      });
      const settledStyle = latestStyle;
      expect(settledStyle).toBeDefined();

      // Now lock repositioning and pan so `a` moves away from top-center
      allowed = false;
      camera = { zoom: 1, offsetX: 0, offsetY: 200 };
      act(() => {
        for (const listener of viewListeners) listener();
        vi.advanceTimersByTime(100);
      });
      expect(latestStyle).toEqual(settledStyle);
    } finally {
      vi.useRealTimers();
    }
  });
});

it("B13: a sheet chooses the smaller intersection when every position touches a control", () => {
  const viewport = { x: 0, y: 0, width: 400, height: 200 };
  const preferred = { x: 132, y: 75, width: 160, height: 50 };
  const fullHeight = { y: 0, height: 200 };
  const controls = [
    { ...fullHeight, x: 0, width: 202 },
    { ...fullHeight, x: 274, width: 126 },
  ];
  expect(freePlace(viewport, preferred, controls)).toBeUndefined();
  const best = freePlace(viewport, preferred, controls, true);
  expect(best).toBeDefined();
  // The bar spans the entire free strip (202..274) and shares the minimum remaining width with controls.
  expect(best!.x).toBe(preferred.x);
  expect(best!.x).toBeLessThanOrEqual(202);
  expect(best!.x + preferred.width).toBeGreaterThanOrEqual(274);
  expect(best!.y).toBe(preferred.y);
});

it("merges overlapping horizontal walls and chooses the nearest clear vertical interval", () => {
  const viewport = { x: 0, y: 0, width: 400, height: 300 };
  const preferred = { x: 160, y: 120, width: 80, height: 40 };
  const walls = [
    { x: 0, y: 50, width: 400, height: 60 },
    { x: 0, y: 100, width: 400, height: 50 },
  ];
  for (const order of [walls, [...walls].reverse()]) {
    expect(freePlace(viewport, preferred, order)).toEqual({ x: 160, y: 158 });
  }
});
it("chooses the nearest horizontal opening beside overlapping full-height walls", () => {
  expect(
    freePlace({ x: 0, y: 0, width: 400, height: 300 }, { x: 165, y: 80, width: 80, height: 40 }, [
      { x: 60, y: 0, width: 100, height: 300 },
      { x: 140, y: 0, width: 60, height: 300 },
    ]),
  ).toEqual({ x: 208, y: 80 });
});

it.each([
  ["5", 6],
  ["99", 7],
  ["auto", undefined],
] as const)("B13: a board-level wall at %s sets the bounded fallback layer", (level, expected) => {
  const board = document.createElement("main");
  const child = document.createElement("aside");
  const nested = document.createElement("div");
  child.style.zIndex = level;
  nested.style.zIndex = "99";
  board.append(child);
  child.append(nested);
  expect(selectionLayerAbove(board, nested)).toBe(expected);
  expect(selectionLayerAbove(board, child)).toBe(expected);
});
