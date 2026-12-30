// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Result } from "@blanco/model";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import { createFakeSession } from "./test-fake-session";

afterEach(cleanup);
const plugins = [] as const;
const saved = { ok: true, value: undefined } as const;

function header(rename: (name: string) => Promise<Result<void>>, title = "Original") {
  return (
    <BoardProvider session={createFakeSession().session} plugins={plugins}>
      <Board.Header title={title} onRename={rename} />
      <button type="button">Elsewhere</button>
    </BoardProvider>
  );
}

function edit() {
  fireEvent.click(screen.getByRole("button", { name: "Original" }));
  const input = screen.getByRole("textbox", { name: "Board title" });
  if (!(input instanceof HTMLInputElement)) throw new Error("Missing title input");
  fireEvent.change(input, { target: { value: "Trip" } });
  return input;
}

it.each(["Enter", "blur"])(
  "R8-N: failed blur keeps the draft and focus outside until retry via %s",
  async (retry) => {
    const rename = vi
      .fn<(name: string) => Promise<Result<void>>>()
      .mockResolvedValueOnce({
        ok: false,
        problem: {
          code: "UNAVAILABLE",
          requestId: "test",
          retryable: true,
          message: "Write failed",
        },
      })
      .mockResolvedValue(saved);
    render(header(rename));
    const input = edit();
    input.setSelectionRange(2, 2);
    const other = screen.getByText("Elsewhere");
    await act(async () => {
      other.focus();
      await Promise.resolve();
    });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(other);
    expect(screen.getByRole("alert").textContent).toBe("Write failed");
    expect(input.value).toBe("Trip");
    expect(input.dataset["blancoPendingText"]).toBe("true");
    expect([input.selectionStart, input.selectionEnd]).toEqual([2, 2]);
    await act(async () => {
      input.focus();
      if (retry === "Enter") fireEvent.submit(input.form!);
      else other.focus();
      await Promise.resolve();
    });
    expect(rename.mock.calls).toEqual([["Trip"], ["Trip"]]);
    expect(input.isConnected).toBe(false);
    expect(document.activeElement).toBe(retry === "Enter" ? screen.getByText("Original") : other);
  },
);

it("R8-N: Enter then blur writes once and stays pending even if the title updates before confirmation", async () => {
  let confirm!: () => void;
  const rename = vi.fn(
    () =>
      new Promise<typeof saved>((resolve) => {
        confirm = () => {
          resolve(saved);
        };
      }),
  );
  const fake = createFakeSession();
  const view = (title: string) => (
    <BoardProvider session={fake.session} plugins={plugins}>
      <Board.Header title={title} onRename={rename} />
      <button type="button">Elsewhere</button>
    </BoardProvider>
  );
  const { rerender } = render(view("Original"));
  const input = edit();
  const other = screen.getByText("Elsewhere");
  act(() => {
    fireEvent.submit(input.form!);
    other.focus();
  });
  rerender(view("Trip"));
  expect(input.dataset["blancoPendingText"]).toBe("true");
  expect(rename).toHaveBeenCalledTimes(1);
  await act(async () => {
    confirm();
    await Promise.resolve();
  });
  expect(input.isConnected).toBe(false);
  expect(document.activeElement).toBe(other);
});

it.each(["before", "after"])(
  "R8-N: leaving mid-composition with final input %s compositionend affects only that board",
  async (order) => {
    const first = vi.fn(() => Promise.resolve(saved));
    const second = vi.fn(() => Promise.resolve(saved));
    render(
      <>
        {header(first)}
        {header(second, "Second")}
      </>,
    );
    const input = edit();
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: "に" } });
    fireEvent.submit(input.form!);
    const other = screen.getByRole("button", { name: "Second" });
    act(() => {
      other.focus();
    });
    fireEvent.click(other);
    const secondField = document.activeElement;
    expect(secondField).toBeInstanceOf(HTMLInputElement);
    expect(secondField).not.toBe(input);
    expect(first).not.toHaveBeenCalled();
    await act(async () => {
      const end = () => fireEvent.compositionEnd(input, { data: "日本" });
      if (order === "after") end();
      fireEvent.change(input, { target: { value: "日本" } });
      if (order === "before") end();
      await Promise.resolve();
    });
    expect(first.mock.calls).toEqual([["日本"]]);
    expect(second).not.toHaveBeenCalled();
    expect(input.isConnected).toBe(false);
    expect(document.activeElement).toBe(secondField);
  },
);

it("R8-N: losing window focus, inert, disabled and removal are not edits", async () => {
  const rename = vi.fn(() => Promise.resolve(saved));
  const { unmount } = render(header(rename));
  const input = edit();
  const other = screen.getByText("Elsewhere");
  fireEvent.blur(window);
  fireEvent.blur(input, { relatedTarget: null });
  const root = input.closest(".blanco-root")!;
  root.setAttribute("inert", "");
  fireEvent.blur(input, { relatedTarget: other });
  root.removeAttribute("inert");
  input.disabled = true;
  fireEvent.blur(input, { relatedTarget: other });
  input.disabled = false;
  await act(async () => {
    await Promise.resolve();
  });
  expect(input.isConnected).toBe(true);
  expect(input.value).toBe("Trip");
  expect(input.dataset["blancoPendingText"]).toBe("true");
  unmount();
  expect(rename).not.toHaveBeenCalled();
});
