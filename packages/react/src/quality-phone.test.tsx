// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import { createFakeSession, makeScene } from "./test-fake-session";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount() {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const fake = createFakeSession({ scene: makeScene([]) });
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Board.Header />
      <Board.Toolbar />
    </BoardProvider>,
  );
}

it("R-28 TASK-124a: phone More tools uses borderless tiles and borderless dock cells", () => {
  mount();
  const dock = screen.getByRole("toolbar", { name: "Phone tools" });
  expect(dock.className).toContain("blanco-phone-dock");

  fireEvent.click(within(dock).getByRole("button", { name: "More" }));
  const sheet = screen.getByRole("dialog", { name: "More tools" });
  const text = within(sheet).getByRole("button", { name: "Text" });
  expect(text.className).toContain("blanco-phone-tool");
  expect(text.querySelector("svg")).not.toBeNull();
  expect(text.textContent).toContain("Text");
});

it("R-28 TASK-124a: the phone save state keeps its accessible name", () => {
  mount();
  expect(screen.getByRole("status", { name: "Save state" }).textContent).toBe("Synced");
});
