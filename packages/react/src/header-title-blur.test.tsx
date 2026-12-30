// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import { createFakeSession } from "./test-fake-session";

afterEach(cleanup);

function open() {
  const { session } = createFakeSession();
  const plugins = [] as const;
  const rename = vi.fn(() => Promise.resolve({ ok: true, value: undefined } as const));
  const view = (title: string, writable = true) => (
    <BoardProvider session={session} plugins={plugins}>
      <Board.Header title={title} onRename={writable ? rename : undefined} />
      <button type="button">Other</button>
    </BoardProvider>
  );
  const { rerender } = render(view("Original"));
  fireEvent.click(screen.getByRole("button", { name: "Original" }));
  const field = () => screen.getByRole("textbox", { name: "Board title" });
  const leave = async () => {
    await act(async () => {
      screen.getByText("Other").focus();
      await Promise.resolve();
    });
  };
  return {
    rename,
    field,
    leave,
    update: (name: string, writable?: boolean) => {
      rerender(view(name, writable));
    },
  };
}

it("R8-N: leaving an untouched title preserves a newer name", async () => {
  const { rename, field, leave, update } = open();
  const input = field();
  update("Remote");
  expect(field()).toBe(input);
  await leave();
  expect(rename).not.toHaveBeenCalled();
  expect(input.isConnected).toBe(false);
  expect(screen.getByRole("button", { name: "Remote" })).toBeTruthy();
});

it.each(["leave", "Escape"])(
  "R8-N: restoring write access after composition allows %s",
  async (action) => {
    const { rename, field, leave, update } = open();
    const input = field();
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: "Trip" } });
    update("Original", false);
    expect(input.isConnected).toBe(false);
    update("Original", true);
    const restored = field();
    expect(document.activeElement).toBe(restored);
    if (action === "leave") await leave();
    else fireEvent.keyDown(restored, { key: "Escape" });
    expect(rename.mock.calls).toEqual(action === "leave" ? [["Trip"]] : []);
    expect(restored.isConnected).toBe(false);
  },
);

it.each(["pointercancel", "dragend"])(
  "R8-N: %s clears an outside press before a bare blur",
  async (type) => {
    const { rename, field } = open();
    const input = field();
    fireEvent.change(input, { target: { value: "Trip" } });
    const outside = screen.getByText("Other");
    fireEvent.mouseDown(outside);
    if (type === "pointercancel") fireEvent.pointerCancel(outside);
    else fireEvent.dragEnd(outside);
    await act(async () => {
      fireEvent.blur(input, { relatedTarget: null });
      await Promise.resolve();
    });
    expect(rename).not.toHaveBeenCalled();
    expect(field()).toBe(input);
  },
);
