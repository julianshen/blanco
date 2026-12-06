// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import { useEditor } from "./hooks";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

afterEach(cleanup);

let editor: ReturnType<typeof useEditor> | undefined;

function Capture() {
  editor = useEditor();
  return null;
}

function mount() {
  const node = makeNode("hidden", {
    type: "core.sticky",
    pose: { x: 0, y: 40, w: 100, h: 80, r: 0 },
    texts: { body: "Hidden note" },
  });
  const fake = createFakeSession({ scene: makeScene([node]) });
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Board.Header />
      <div data-blanco-stage="" tabIndex={0} />
      <Capture />
    </BoardProvider>,
  );
  const stage = document.querySelector<HTMLElement>("[data-blanco-stage]");
  if (!stage) throw new Error("Missing stage");
  Object.defineProperty(stage, "clientWidth", { configurable: true, value: 1100 });
  Object.defineProperty(stage, "clientHeight", { configurable: true, value: 760 });
  act(() => {
    editor?.execute("core.select.set", { ids: ["hidden"] }, "host");
  });
  return fake;
}

it("R-28 G-02 Q-03: outline rows show name and type without raw coordinates", async () => {
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Board outline" }));
  const dialog = await screen.findByRole("dialog", { name: "Board outline" });
  const row = within(dialog).getByRole("button", { name: "Sticky note: Hidden note" });
  expect(row.textContent).toContain("Sticky note");
  expect(row.textContent).not.toMatch(/X \d/u);
  expect(row.getAttribute("aria-description")).toMatch(/X 0, Y 40/u);
});

it("R-28 G-02 Q-03: Close is an icon button named Close", async () => {
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Board outline" }));
  await screen.findByRole("dialog", { name: "Board outline" });
  const close = screen.getByRole("button", { name: "Close" });
  expect(close.querySelector("svg")).not.toBeNull();
});

it("R-28 G-02: opening the outline moves the selection out from behind the panel", async () => {
  const boardWidth = vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1100);
  const boxes = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
    this: Element,
  ) {
    if (this.matches(".blanco-board-outline")) return new DOMRect(12, 68, 300, 450);
    if (this.matches("[data-blanco-stage],[data-blanco-board]"))
      return new DOMRect(0, 0, 1100, 760);
    return new DOMRect();
  });
  mount();
  const before = editor?.view().camera;
  if (!before) throw new Error("Missing camera");
  fireEvent.click(screen.getByRole("button", { name: "Board outline" }));
  await screen.findByRole("dialog", { name: "Board outline" });
  await waitFor(() => {
    expect(editor?.view().camera.offsetX).toBeGreaterThan(before.offsetX);
  });
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(editor?.view().camera).toEqual(before);
  boxes.mockRestore();
  boardWidth.mockRestore();
});
