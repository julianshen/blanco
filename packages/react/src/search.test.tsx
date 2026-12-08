// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

afterEach(cleanup);

it("TASK-84 hard rules 3 and 7: a remote scene update keeps search input and view instance scoped", () => {
  const node = makeNode("sticky-search", {
    type: "core.sticky",
    texts: { body: "Earlier content" },
  });
  const original = makeScene([node]);
  const first = createFakeSession({ scene: original });
  const second = createFakeSession({ scene: original });
  render(
    <>
      <section aria-label="First view">
        <BoardProvider session={first.session} plugins={[]}>
          <Board.Header />
        </BoardProvider>
      </section>
      <section aria-label="Second view">
        <BoardProvider session={second.session} plugins={[]}>
          <Board.Header />
        </BoardProvider>
      </section>
    </>,
  );
  const left = within(screen.getByRole("region", { name: "First view" }));
  const right = within(screen.getByRole("region", { name: "Second view" }));
  fireEvent.click(left.getByRole("button", { name: "Search" }));
  const input = left.getByRole("combobox", { name: "Search board" });
  fireEvent.change(input, { target: { value: "updated content" } });
  fireEvent.compositionStart(input);
  act(() => {
    first.emitScene(
      { ...original, nodes: [{ ...node, texts: { body: "Updated content" } }] },
      { source: "remote", affected: [node.id] },
    );
  });
  expect(left.getByRole("combobox", { name: "Search board" })).toBe(input);
  expect(document.activeElement).toBe(input);
  expect(left.getByRole("option", { name: /Updated content/u })).toBeTruthy();
  expect(right.queryByRole("dialog")).toBeNull();
});

it("P5: result bar shows n of N, Enter/Shift+Enter steps without editing, Escape and canvas actions close", () => {
  const n1 = makeNode("n1", { type: "core.sticky", texts: { body: "Item alpha" } });
  const n2 = makeNode("n2", { type: "core.sticky", texts: { body: "Item beta" } });
  const fake = createFakeSession({ scene: makeScene([n1, n2]) });
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Board.Header />
      <div data-blanco-stage="" tabIndex={0} />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  const input = screen.getByRole("combobox", { name: "Search board" });
  fireEvent.change(input, { target: { value: "Item" } });
  fireEvent.keyDown(input, { key: "Enter" });

  const resultBar = screen.getByRole("region", { name: "Search result" });
  expect(resultBar.textContent).toContain("1 of 2");

  const stage = document.querySelector("[data-blanco-stage]")!;
  fireEvent.keyDown(stage, { key: "Enter" });
  expect(resultBar.textContent).toContain("2 of 2");
  expect(document.querySelector("textarea")).toBeNull();

  fireEvent.keyDown(stage, { key: "Enter", shiftKey: true });
  expect(resultBar.textContent).toContain("1 of 2");
  expect(document.querySelector("textarea")).toBeNull();

  fireEvent.keyDown(stage, { key: "Escape" });
  expect(screen.queryByRole("region", { name: "Search result" })).toBeNull();

  // Re-open, pick match, then a canvas action dismisses the result bar
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  const input2 = screen.getByRole("combobox", { name: "Search board" });
  fireEvent.change(input2, { target: { value: "Item" } });
  fireEvent.keyDown(input2, { key: "Enter" });
  expect(screen.getByRole("region", { name: "Search result" })).toBeTruthy();
  fireEvent.pointerDown(stage);
  expect(screen.queryByRole("region", { name: "Search result" })).toBeNull();
});
