// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ToolPointer } from "@blanco/editor";
import { Board } from "./board";
import { BoardProvider, useBoardContext } from "./board-provider";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function phoneLayout(): void {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal("PointerEvent", MouseEvent);
}

it("R-27, Q-02, product p8: phone bar entries keep their visible labels", () => {
  phoneLayout();
  const { session } = createFakeSession({ scene: makeScene([makeNode("sticky")]) });
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Toolbar />
    </BoardProvider>,
  );
  const toolbar = screen.getByRole("toolbar", { name: "Phone tools" });
  for (const label of ["Select", "Sticky", "More"])
    expect(within(toolbar).getByRole("button", { name: label }).textContent).toContain(label);
});

it("R-27, product p8: the phone sheet uses the same field order and collapsed pose", () => {
  phoneLayout();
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
      <Board.Toolbar />
      <Observe />
    </BoardProvider>,
  );
  act(() => tap?.());
  fireEvent.click(screen.getByRole("button", { name: "More selection actions" }));
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  const sheet = screen.getByRole("dialog", { name: /Walk to station/ });
  const body = within(sheet).getByLabelText("body");
  const disclosure = within(sheet).getByRole("button", { name: "Position and size" });
  expect(body.compareDocumentPosition(disclosure) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(sheet).queryByLabelText("X")).toBeNull();
  fireEvent.click(disclosure);
  expect(within(sheet).getByLabelText("X")).toBeTruthy();
  expect(within(sheet).getByRole("button", { name: "Done" })).toBeTruthy();
});
