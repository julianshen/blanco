// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import { createFakeSession, makeScene } from "./test-fake-session";

afterEach(cleanup);

function mount(choose = vi.fn()) {
  const fake = createFakeSession({ scene: makeScene([]) });
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Board.Empty onChooseExample={choose} />
    </BoardProvider>,
  );
  return choose;
}

it("R-28 TASK-124a: the empty board uses a hint and three quiet chips", () => {
  mount();
  expect(screen.getByText("Start with a sticky, an object or an example.")).toBeTruthy();
  const choices = screen.getByRole("group", { name: "Empty board choices" });
  const sticky = screen.getByRole("button", { name: "Add a sticky" });
  const object = screen.getByRole("button", { name: "Add object" });
  const example = screen.getByRole("button", { name: "Choose example" });
  expect(choices.contains(sticky)).toBe(true);
  expect(choices.contains(object)).toBe(true);
  expect(choices.contains(example)).toBe(true);
  expect(sticky.getAttribute("data-variant")).toBe("primary");
  expect(object.getAttribute("data-variant")).toBe("ghost");
  expect(example.getAttribute("data-variant")).toBe("ghost");
});

it("R-28 TASK-124a: Choose example remains the host action", () => {
  const choose = mount();
  fireEvent.click(screen.getByRole("button", { name: "Choose example" }));
  expect(choose).toHaveBeenCalledTimes(1);
});
