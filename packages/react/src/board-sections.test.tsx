// @vitest-environment jsdom
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { BoardProvider, useBoardContext } from "./board-provider";
import { SectionsContext, SectionsOverlay, useSectionsController } from "./board-sections";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("TASK-140: single reframe for outline jump", () => {
  it("frames target 'Review' in one core.view.set call without chip-camera oscillation (centreY 265 vs 499)", () => {
    vi.useFakeTimers();
    const review = makeNode("review", {
      type: "core.section",
      pose: { x: 900, y: 660, w: 280, h: 180, r: 0 },
      texts: { title: "Review" },
    });
    // Background sticky positioned so top-center chip at y=60..96 hits it when Review is centred,
    // which previously triggered chip repositioning and multiple reframes.
    const blockerTop = makeNode("blocker-top", {
      type: "core.sticky",
      pose: { x: 400, y: 360, w: 1300, h: 80, r: 0 },
      texts: { body: "Top" },
    });
    const blockerBottom = makeNode("blocker-bottom", {
      type: "core.sticky",
      pose: { x: 400, y: 1060, w: 1300, h: 80, r: 0 },
      texts: { body: "Bottom" },
    });
    const fake = createFakeSession({ scene: makeScene([review, blockerTop, blockerBottom]) });
    let sections!: ReturnType<typeof useSectionsController>;
    let cameraChanges = 0;
    const origOffsetW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
    const origOffsetH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    const origClientRects = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "getClientRects",
    );
    const origBounding = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "getBoundingClientRect",
    );
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains("blanco-sections-focused") ? 140 : 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains("blanco-sections-focused") ? 36 : 0;
      },
    });
    const chipRect = (el: HTMLElement) => {
      const left = Number.parseFloat(el.style.left) || 480;
      const top = Number.parseFloat(el.style.top) || 8;
      return {
        left,
        top,
        right: left + 140,
        bottom: top + 36,
        width: 140,
        height: 36,
        x: left,
        y: top,
        toJSON: () => ({}),
      };
    };
    const origRectsFn = origClientRects?.value as ((this: HTMLElement) => DOMRectList) | undefined;
    const origBoundingFn = origBounding?.value as ((this: HTMLElement) => DOMRect) | undefined;
    Object.defineProperty(HTMLElement.prototype, "getClientRects", {
      configurable: true,
      value(this: HTMLElement) {
        if (this.classList.contains("blanco-sections-focused")) return [chipRect(this)];
        return origRectsFn ? origRectsFn.call(this) : [];
      },
    });
    Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
      configurable: true,
      value(this: HTMLElement) {
        if (this.classList.contains("blanco-sections-focused")) return chipRect(this);
        return origBoundingFn
          ? origBoundingFn.call(this)
          : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
      },
    });

    function Harness() {
      const { editor } = useBoardContext();
      const rootRef = useRef<HTMLDivElement | null>(null);
      sections = useSectionsController(editor, rootRef, undefined);
      if (!(editor as { __counted?: boolean }).__counted) {
        (editor as { __counted?: boolean }).__counted = true;
        const origExecute = editor.execute.bind(editor);
        vi.spyOn(editor, "execute").mockImplementation((id, input, source) => {
          if (id === "core.view.set") cameraChanges += 1;
          return origExecute(id, input, source);
        });
      }
      editor.setViewport({ width: 1100, height: 760 });
      return (
        <SectionsContext.Provider value={sections}>
          <div
            data-blanco-board=""
            ref={(el) => {
              rootRef.current = el;
              if (el) {
                Object.defineProperty(el, "clientWidth", { configurable: true, value: 1100 });
                Object.defineProperty(el, "clientHeight", { configurable: true, value: 760 });
                Object.defineProperty(el, "getBoundingClientRect", {
                  configurable: true,
                  value: () => ({
                    x: 0,
                    y: 0,
                    left: 0,
                    top: 0,
                    width: 1100,
                    height: 760,
                    right: 1100,
                    bottom: 760,
                  }),
                });
              }
            }}
          >
            <div
              data-blanco-stage=""
              tabIndex={0}
              ref={(el) => {
                if (el) {
                  Object.defineProperty(el, "clientWidth", { configurable: true, value: 1100 });
                  Object.defineProperty(el, "clientHeight", { configurable: true, value: 760 });
                  Object.defineProperty(el, "getBoundingClientRect", {
                    configurable: true,
                    value: () => ({
                      x: 0,
                      y: 0,
                      left: 0,
                      top: 0,
                      width: 1100,
                      height: 760,
                      right: 1100,
                      bottom: 760,
                    }),
                  });
                }
              }}
            />
            <SectionsOverlay editor={editor} root={rootRef} />
          </div>
        </SectionsContext.Provider>
      );
    }

    render(
      <BoardProvider session={fake.session} plugins={[]}>
        <Harness />
      </BoardProvider>,
    );

    try {
      act(() => {
        sections.focus("review");
      });
      for (let i = 0; i < 6; i++) {
        act(() => {
          vi.advanceTimersByTime(120);
        });
      }
      expect(cameraChanges).toBe(1);
    } finally {
      if (origOffsetW) Object.defineProperty(HTMLElement.prototype, "offsetWidth", origOffsetW);
      if (origOffsetH) Object.defineProperty(HTMLElement.prototype, "offsetHeight", origOffsetH);
      if (origClientRects)
        Object.defineProperty(HTMLElement.prototype, "getClientRects", origClientRects);
      if (origBounding)
        Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", origBounding);
    }
  });
});
