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

it("TASK-139 fix4 (1): Enter on a focused button activates it instead of stepping search, and body Enter only steps active board", () => {
  const n1 = makeNode("n1", { type: "core.sticky", texts: { body: "Item alpha" } });
  const n2 = makeNode("n2", { type: "core.sticky", texts: { body: "Item beta" } });
  const fake1 = createFakeSession({ scene: makeScene([n1, n2]) });
  const fake2 = createFakeSession({ scene: makeScene([n1, n2]) });
  const exportClicked = { count: 0 };
  render(
    <>
      <section aria-label="Board one">
        <BoardProvider session={fake1.session} plugins={[]}>
          <Board.Header
            actions={
              <button
                type="button"
                onClick={() => {
                  exportClicked.count++;
                }}
              >
                Export
              </button>
            }
          />
          <div data-blanco-stage="" tabIndex={0} />
        </BoardProvider>
      </section>
      <section aria-label="Board two">
        <BoardProvider session={fake2.session} plugins={[]}>
          <Board.Header />
          <div data-blanco-stage="" tabIndex={0} />
        </BoardProvider>
      </section>
    </>,
  );
  const one = within(screen.getByRole("region", { name: "Board one" }));
  const two = within(screen.getByRole("region", { name: "Board two" }));

  // Open search result in Board two first, then Board one
  fireEvent.click(two.getByRole("button", { name: "Search" }));
  const input2 = two.getByRole("combobox", { name: "Search board" });
  fireEvent.change(input2, { target: { value: "Item" } });
  fireEvent.keyDown(input2, { key: "Enter" });

  fireEvent.click(one.getByRole("button", { name: "Search" }));
  const input1 = one.getByRole("combobox", { name: "Search board" });
  fireEvent.change(input1, { target: { value: "Item" } });
  fireEvent.keyDown(input1, { key: "Enter" });

  // Focus Export button in Board one and press Enter: should NOT step search
  const exportBtn = one.getByRole("button", { name: "Export" });
  exportBtn.focus();
  fireEvent.keyDown(exportBtn, { key: "Enter" });
  expect(one.getByRole("region", { name: "Search result" }).textContent).toContain("1 of 2");

  // Pressing Enter on document.body only steps Board one (last active), not Board two
  document.body.focus();
  fireEvent.keyDown(document.body, { key: "Enter" });
  expect(one.getByRole("region", { name: "Search result" }).textContent).toContain("2 of 2");
  expect(two.getByRole("region", { name: "Search result" }).textContent).toContain("1 of 2");
});

it("TASK-139 fix5 (4): Escape inside a dialog or menu does not close the search result bar", () => {
  const n1 = makeNode("s1", { type: "core.sticky", texts: { body: "Alpha" } });
  const n2 = makeNode("s2", { type: "core.sticky", texts: { body: "Alpha two" } });
  const { session } = createFakeSession({ scene: makeScene([n1, n2]) });
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Header />
      <div data-blanco-stage="" tabIndex={0} />
      <div role="dialog" aria-label="Export">
        <button type="button">Close</button>
      </div>
    </BoardProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  const input = screen.getByRole("combobox", { name: "Search board" });
  fireEvent.change(input, { target: { value: "Alpha" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(screen.getByRole("region", { name: "Search result" }).textContent).toContain("1 of 2");

  const closeBtn = screen.getByRole("button", { name: "Close" });
  closeBtn.focus();
  fireEvent.keyDown(closeBtn, { key: "Escape" });
  expect(screen.getByRole("region", { name: "Search result" }).textContent).toContain("1 of 2");
});

it("TASK-139 final: a hidden mounted modal dialog does not disable search Enter or Escape", () => {
  const n1 = makeNode("s1", { type: "core.sticky", texts: { body: "Alpha" } });
  const n2 = makeNode("s2", { type: "core.sticky", texts: { body: "Alpha two" } });
  const { session } = createFakeSession({ scene: makeScene([n1, n2]) });
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Header />
      <div data-blanco-stage="" tabIndex={0} />
      <div role="dialog" aria-modal="true" hidden>
        <button type="button">Hidden close</button>
      </div>
    </BoardProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  const input = screen.getByRole("combobox", { name: "Search board" });
  fireEvent.change(input, { target: { value: "Alpha" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(screen.getByRole("region", { name: "Search result" }).textContent).toContain("1 of 2");

  const stage = document.querySelector<HTMLElement>("[data-blanco-stage]")!;
  stage.focus();
  fireEvent.keyDown(stage, { key: "Enter" });
  expect(screen.getByRole("region", { name: "Search result" }).textContent).toContain("2 of 2");

  fireEvent.keyDown(stage, { key: "Escape" });
  expect(screen.queryByRole("region", { name: "Search result" })).toBeNull();
});
