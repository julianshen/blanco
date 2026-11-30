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
