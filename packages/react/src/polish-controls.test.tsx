// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Board } from "./board";
import { BoardProvider, useBoardContext } from "./board-provider";
import { SelectionBar } from "./selection-bar";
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
}

function Select({ ids }: { readonly ids: readonly string[] }) {
  const { editor } = useBoardContext();
  return (
    <button
      type="button"
      onClick={() => {
        editor.execute("core.select.set", { ids: [...ids] }, "host");
      }}
    >
      select
    </button>
  );
}

it("R-28, G-10: every More tools entry uses the tool class and disabled entries expose a reason", () => {
  phoneLayout();
  const { session } = createFakeSession({ scene: makeScene([makeNode("n")]) });
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Toolbar />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  const entries = [
    ...document.querySelectorAll<HTMLElement>(".blanco-phone-menu .blanco-phone-tool"),
  ];
  expect(entries.length).toBeGreaterThan(5);
  for (const entry of entries) expect(entry.classList.contains("blanco-phone-tool")).toBe(true);

  const undo = screen.getByRole<HTMLButtonElement>("button", { name: /^Undo/ });
  expect(undo.getAttribute("aria-disabled")).toBe("true");
  const reason = undo.getAttribute("aria-describedby");
  expect(reason).toBeTruthy();
  expect(document.getElementById(reason ?? "")?.textContent).toBe(
    "This board does not keep history",
  );
  expect(screen.getByRole("switch", { name: "Snap to grid" })).toBeTruthy();
});

it("R-28, G-10: disabled controls have no background fill in the shared button CSS", () => {
  const { session } = createFakeSession({ scene: makeScene([makeNode("n")]) });
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Toolbar />
    </BoardProvider>,
  );
  const redo = screen.getByRole("button", { name: /^Redo/ });
  expect(redo.getAttribute("aria-disabled")).toBe("true");
  const reason = redo.getAttribute("aria-describedby");
  expect(document.getElementById(reason ?? "")?.textContent).toContain(
    "This board does not keep history",
  );
  expect(redo.getAttribute("data-variant")).toBe("ghost");
  const styles = [...document.querySelectorAll("style")].map((s) => s.textContent).join("\n");
  expect(styles).toMatch(
    /\.blanco-ui-button:is\(:disabled, \[aria-disabled="true"\], \[data-disabled\]\)\s*\{\s*color:\s*#676478;/u,
  );
});

it("R-28, G-10: the Fill menu has no heading for a single colour", () => {
  const node = makeNode("sticky", {
    type: "core.sticky",
    props: { color: "yellow" },
    pose: { x: 20, y: 300, w: 160, h: 160, r: 0 },
  });
  const { session } = createFakeSession({ scene: makeScene([node]) });
  render(
    <BoardProvider session={session} plugins={[]}>
      <div data-blanco-board="">
        <div data-blanco-stage="" tabIndex={0} />
        <Select ids={["sticky"]} />
        <SelectionBar />
      </div>
    </BoardProvider>,
  );
  fireEvent.click(screen.getByText("select"));
  fireEvent.click(screen.getByRole("button", { name: "Fill" }));
  expect(document.querySelector(".blanco-selection-mixed")).toBeNull();
  expect(screen.getByRole("menuitem", { name: "Yellow" })).toBeTruthy();
});

it("R-28, G-10: the inspector colour field offers named swatches and one transaction", () => {
  const node = makeNode("sticky", {
    type: "core.sticky",
    props: { color: "yellow" },
    texts: { body: "Colour" },
  });
  const { session } = createFakeSession({ scene: makeScene([node]) });
  const submit = vi.spyOn(session, "submit");
  render(
    <BoardProvider session={session} plugins={[]}>
      <Select ids={["sticky"]} />
      <Board.Inspector />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByText("select"));
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  const group = screen.getByRole("group", { name: "Colour" });
  expect(within(group).getByRole("button", { name: "Yellow" }).getAttribute("aria-pressed")).toBe(
    "true",
  );
  act(() => {
    fireEvent.click(within(group).getByRole("button", { name: "Purple" }));
  });
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit.mock.calls[0]?.[0]).toEqual([
    {
      op: "field.set",
      target: "node",
      id: "sticky",
      path: ["color"],
      value: "purple",
    },
  ]);
});
