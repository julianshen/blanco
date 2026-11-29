// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { ToolPointer } from "@blanco/editor";
import { Board } from "./board";
import { BoardProvider, useBoardContext } from "./board-provider";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("product p8: phone toggle, object sheet, one-level swipe and Back", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal("PointerEvent", MouseEvent);
  const node = makeNode("sticky", {
    type: "core.sticky",
    props: { color: "yellow" },
    texts: { body: "Walk to station" },
  });
  const { session } = createFakeSession({ scene: makeScene([node]) });
  let tap: (() => void) | undefined;
  function Observe() {
    const { editor } = useBoardContext();
    tap = () => {
      const pointer: ToolPointer = {
        world: { x: 20, y: 20 },
        pointerType: "touch",
        buttons: 1,
        modifiers: { alt: false, meta: false, shift: false },
        targets: [node.id],
      };
      editor.pointer("down", pointer);
      editor.pointer("up", pointer);
    };
    return null;
  }
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Header />
      <Board.Toolbar />
      <Observe />
    </BoardProvider>,
  );
  const mode = screen.getByRole("button", { name: "Select" });
  fireEvent.click(mode);
  expect(mode.textContent).toContain("Pan");
  act(() => tap?.());
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(mode);
  act(() => tap?.());
  const sheet = screen.getByRole("dialog", { name: /Walk to station/ });
  expect(sheet.getAttribute("data-height")).toBe("half");
  const handle = screen.getByRole("button", { name: "Expand sheet" });
  fireEvent.pointerDown(handle, { clientY: 100 });
  fireEvent.pointerUp(handle, { clientY: 190 });
  expect(sheet.getAttribute("data-height")).toBe("peek");
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(screen.getByRole("button", { name: "Select multiple" }));
  expect(screen.getByRole("toolbar", { name: "Selection tools" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.getByRole("toolbar", { name: "Phone tools" })).toBeTruthy();
});

it("TASK-43: phone toolbar does not re-render on pan, and viewer/lease-loss disable write tools", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const node = makeNode("sticky", { type: "core.sticky", texts: { body: "Hi" } });
  const fake = createFakeSession({ scene: makeScene([node]) });
  let currentStatus: ReturnType<typeof fake.session.status> = { kind: "local", durable: true };
  const statusListeners = new Set<(status: typeof currentStatus) => void>();
  const session: typeof fake.session = {
    ...fake.session,
    status: () => currentStatus,
    subscribeStatus: (listener) => {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
  };
  let panEditor!: ReturnType<typeof useBoardContext>["editor"];
  function Capture() {
    panEditor = useBoardContext().editor;
    return null;
  }
  let renders = 0;
  render(
    <BoardProvider session={session} plugins={[]}>
      <Profiler
        id="phone-toolbar"
        onRender={() => {
          renders += 1;
        }}
      >
        <Board.Toolbar />
      </Profiler>
      <Capture />
    </BoardProvider>,
  );
  expect(screen.getByRole("button", { name: "Sticky" })).toBeTruthy();
  const initialRenders = renders;

  await act(async () => {
    panEditor.execute("core.view.pan", { dx: 50, dy: 40 }, "touch");
    panEditor.execute("core.view.pan", { dx: 50, dy: 40 }, "touch");
    await Promise.resolve();
  });
  expect(renders).toBe(initialRenders);

  // Lease loss disables write tools
  await act(async () => {
    currentStatus = { kind: "read-only", reason: "lease" };
    for (const listener of [...statusListeners]) listener(currentStatus);
    await Promise.resolve();
  });
  expect(screen.queryByRole("button", { name: "Sticky" })).toBeNull();

  // Viewer role also disables write tools
  cleanup();
  const viewer = createFakeSession({ scene: makeScene([node]), role: "viewer" });
  render(
    <BoardProvider session={viewer.session} plugins={[]}>
      <Board.Toolbar />
    </BoardProvider>,
  );
  expect(screen.queryByRole("button", { name: "Sticky" })).toBeNull();
});
