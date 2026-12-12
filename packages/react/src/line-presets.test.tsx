// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import type { ToolPointer } from "@blanco/editor";
import { BoardProvider } from "./board-provider";
import { useEditor } from "./hooks";
import { CONNECTOR, lineToolId } from "./connector-gesture";
import { createFakeSession, makeScene } from "./test-fake-session";

afterEach(cleanup);

function setup() {
  const fake = createFakeSession({ scene: makeScene([]) });
  const { result } = renderHook(() => useEditor(), {
    wrapper: ({ children }: PropsWithChildren) => (
      <BoardProvider session={fake.session} plugins={[]}>
        {children}
      </BoardProvider>
    ),
  });
  return { fake, editor: result.current };
}

function point(x: number, y: number): ToolPointer {
  return {
    world: { x, y },
    pointerType: "mouse",
    buttons: 1,
    targets: [],
    modifiers: { shift: false, alt: false, meta: false },
  };
}

it.each([
  ["line", "straight", "none"],
  ["arrow", "straight", "arrow"],
  ["elbowArrow", "elbow", "arrow"],
] as const)(
  "%s creates consecutive free lines with its route and arrowheads",
  (preset, route, endArrow) => {
    const { fake, editor } = setup();
    const tool = lineToolId(preset);
    expect(editor.execute("core.tool.set", { tool }, "toolbar").ok).toBe(true);
    for (const x of [100, 200]) {
      const start = point(x, 100);
      const end = point(x + 50, 150);
      editor.pointer("down", start);
      editor.pointer("move", end);
      expect(editor.preview()?.connector).toMatchObject({ kind: "path", route, endArrow });
      editor.pointer("up", end);
      expect(fake.submitted.at(-1)?.ops).toMatchObject([
        {
          op: "edge.put",
          type: "core.connector",
          a: { kind: "point", ...start.world },
          b: { kind: "point", ...end.world },
          props: { route, startArrow: "none", endArrow },
        },
      ]);
      expect(editor.view().tool).toBe(tool);
      expect(editor.preview()).toBeNull();
    }
    expect(fake.submitted).toHaveLength(2);
  },
);

it("switching from an armed line to the plain connector resets the first endpoint and uses its original defaults", () => {
  const { fake, editor } = setup();
  editor.execute("core.tool.set", { tool: lineToolId("line") }, "toolbar");
  editor.pointer("down", point(10, 10));
  editor.pointer("up", point(10, 10));
  editor.execute("core.tool.set", { tool: CONNECTOR }, "keyboard");
  editor.pointer("down", point(20, 20));
  editor.pointer("up", point(90, 60));
  expect(fake.submitted.at(-1)?.ops).toMatchObject([
    {
      op: "edge.put",
      a: { kind: "point", x: 20, y: 20 },
      b: { kind: "point", x: 90, y: 60 },
      props: { route: "straight", endArrow: "arrow" },
    },
  ]);
  expect(editor.view().tool).toBe("core.select");
});
