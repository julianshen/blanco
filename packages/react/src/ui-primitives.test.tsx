// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, expect, it } from "vitest";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import { createFakeSession } from "./test-fake-session";
import { Button } from "./ui/button";
import { uiCss } from "./ui/styles";
import { Dialog, DialogTitle } from "./ui/dialog";

afterEach(cleanup);

function toolbar() {
  return (
    <BoardProvider session={createFakeSession().session} plugins={[]}>
      <Board.Toolbar />
    </BoardProvider>
  );
}

it.each(["Enter", " ", "ArrowDown"])(
  "R-27: Shapes opens with %s, moves and returns focus on Escape",
  async (key) => {
    render(toolbar());
    const trigger = screen.getByRole("button", { name: "Shapes" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key });
    const chooser = screen.getByRole("group", { name: "Shape choices" });
    const rectangle = within(chooser).getByRole("button", { name: "Rectangle" });
    const ellipse = within(chooser).getByRole("button", { name: "Ellipse" });
    await waitFor(() => {
      expect(document.activeElement).toBe(rectangle);
    });
    fireEvent.keyDown(rectangle, { key: "ArrowDown" });
    await waitFor(() => {
      expect(document.activeElement).toBe(ellipse);
    });
    fireEvent.keyDown(ellipse, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("group", { name: "Shape choices" })).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });
  },
);

it("R-27 and hard rule 3: opening Shapes keeps the other board closed and does not move its focus", async () => {
  render(
    <>
      <section aria-label="Left">{toolbar()}</section>
      <section aria-label="Right">{toolbar()}</section>
    </>,
  );
  const left = within(screen.getByRole("region", { name: "Left" }));
  const right = within(screen.getByRole("region", { name: "Right" }));
  const trigger = left.getByRole("button", { name: "Shapes" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  const chooser = left.getByRole("group", { name: "Shape choices" });
  await waitFor(() => {
    expect(chooser.contains(document.activeElement)).toBe(true);
  });
  expect(right.queryByRole("group", { name: "Shape choices" })).toBeNull();
  expect(right.getByRole("button", { name: "Shapes" }).getAttribute("aria-expanded")).toBe("false");
});

it("Q-04: modal content traps focus, closes on Escape, and restores its board trigger", async () => {
  function Example() {
    const root = useRef<HTMLDivElement>(null);
    return (
      <div ref={root} data-blanco-board="">
        <Dialog container={root} trigger={<button type="button">Open example</button>}>
          <section>
            <DialogTitle>
              <h2>Example</h2>
            </DialogTitle>
            <button type="button">First</button>
            <button type="button">Last</button>
          </section>
        </Dialog>
      </div>
    );
  }
  render(<Example />);
  const opener = screen.getByRole("button", { name: "Open example" });
  opener.focus();
  fireEvent.click(opener);
  const panel = await screen.findByRole("dialog", { name: "Example" });
  expect(panel.closest("[data-blanco-board]")).toBe(opener.parentElement);
  const first = within(panel).getByRole("button", { name: "First" });
  const last = within(panel).getByRole("button", { name: "Last" });
  await waitFor(() => {
    expect(document.activeElement).toBe(first);
  });
  fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(last);
  fireEvent.keyDown(last, { key: "Tab" });
  expect(document.activeElement).toBe(first);
  fireEvent.keyDown(first, { key: "Escape" });
  await waitFor(() => {
    expect(document.activeElement).toBe(opener);
  });
});

it("R-27: a tool tooltip gives its name and shortcut on pointer hover and keyboard focus", async () => {
  render(toolbar());
  const sticky = screen.getByRole("button", { name: "Sticky note" });
  fireEvent.pointerMove(sticky, { pointerType: "mouse" });
  expect((await screen.findByRole("tooltip")).textContent).toBe("Sticky note · N");
  fireEvent.keyDown(sticky, { key: "Escape" });
  await waitFor(() => {
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
  fireEvent.focus(sticky);
  expect((await screen.findByRole("tooltip")).textContent).toBe("Sticky note · N");
});

it("R-27 and hard rule 3: Search handles Escape in its own board", () => {
  render(
    <>
      <section aria-label="Left">
        <BoardProvider session={createFakeSession().session} plugins={[]}>
          <Board.Header />
        </BoardProvider>
      </section>
      <section aria-label="Right">
        <BoardProvider session={createFakeSession().session} plugins={[]}>
          <Board.Header />
        </BoardProvider>
      </section>
    </>,
  );
  const left = within(screen.getByRole("region", { name: "Left" }));
  const right = within(screen.getByRole("region", { name: "Right" }));
  const leftTrigger = left.getByRole("button", { name: "Search" });
  const rightTrigger = right.getByRole("button", { name: "Search" });
  fireEvent.click(leftTrigger);
  rightTrigger.focus();
  fireEvent.keyDown(rightTrigger, { key: "Escape" });
  const leftInput = left.getByRole("combobox", { name: "Search board" });
  expect(document.activeElement).toBe(rightTrigger);
  fireEvent.click(rightTrigger);
  const rightInput = right.getByRole("combobox", { name: "Search board" });
  leftInput.focus();
  fireEvent.keyDown(leftInput, { key: "Escape" });
  expect(left.queryByRole("dialog", { name: "Search board" })).toBeNull();
  expect(document.activeElement).toBe(leftTrigger);
  expect(right.getByRole("combobox", { name: "Search board" })).toBe(rightInput);
});

it("Q-01: a primary button switches both contrast colours together when enabled", () => {
  const example = (disabled: boolean) => (
    <div data-blanco-board="">
      <style>{uiCss}</style>
      <Button variant="primary" disabled={disabled}>
        Download
      </Button>
    </div>
  );
  const { rerender } = render(example(true));
  const button = screen.getByRole("button", { name: "Download" });
  const restingInk = getComputedStyle(button).color;
  rerender(example(false));
  const enabled = getComputedStyle(button);
  expect(enabled.color).not.toBe(restingInk);
  expect(enabled.transitionProperty).toBe("box-shadow");
});

it("K1: closing Shapes preserves focus claimed by the next editor", async () => {
  render(
    <BoardProvider session={createFakeSession().session} plugins={[]}>
      <Board.Toolbar />
      <div data-blanco-stage="" tabIndex={0} />
      <textarea aria-label="Next editor" />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Shapes" }));
  const menu = screen.getByRole("group", { name: "Shape choices" });
  const closed = new Promise<void>((resolve) => {
    menu.addEventListener(
      "focusScope.autoFocusOnUnmount",
      () => {
        resolve();
      },
      { once: true },
    );
  });
  fireEvent.click(within(menu).getByRole("button", { name: "Rectangle" }));
  const next = screen.getByRole("textbox", { name: "Next editor" });
  next.focus();
  await closed;
  expect(document.activeElement).toBe(next);
});
