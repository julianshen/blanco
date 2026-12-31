// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BoardProvider, useBoardContext } from "./board-provider";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

afterEach(cleanup);

function openDialog(linked = false, viewer = false) {
  const source = makeNode("source", {
    type: "core.sticky",
    props: linked ? { link: { kind: "url", href: "https://example.com/" } } : {},
  });
  const target = makeNode("target", { type: "core.section", texts: { title: "Marketing" } });
  const fake = createFakeSession({
    scene: makeScene([source, target]),
    role: viewer ? "viewer" : "editor",
  });
  function Trigger() {
    const { objectLinks } = useBoardContext();
    return (
      <button
        onClick={() => {
          objectLinks.edit(source.id);
        }}
      >
        Edit object link
      </button>
    );
  }
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Trigger />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByText("Edit object link"));
  return fake;
}

it("X-09: removing an object link submits one unset", () => {
  const fake = openDialog(true);
  fireEvent.click(screen.getByRole("button", { name: "Remove link" }));
  expect(fake.submitted.map((s) => s.ops)).toEqual([
    [{ op: "field.unset", target: "node", id: "source", path: ["link"] }],
  ]);
});
it("X-09: search by type finds a named frame and excludes the source", () => {
  const fake = openDialog();
  fireEvent.click(screen.getByRole("button", { name: "Link to object…" }));
  const query = screen.getByRole("textbox", { name: "Search objects" });
  fireEvent.change(query, { target: { value: "section" } });
  expect(screen.getByRole("button", { name: "Marketing" })).toBeTruthy();
  fireEvent.keyDown(query, { key: "Enter" });
  expect(fake.submitted.map((s) => s.ops)).toEqual([
    [
      {
        op: "field.set",
        target: "node",
        id: "source",
        path: ["link"],
        value: { kind: "node", id: "target" },
      },
    ],
  ]);
});
it("X-09: the link editor stays closed for viewers", () => {
  const fake = openDialog(true, true);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(fake.submitted).toHaveLength(0);
});

it.each(["URL", "picker", "Remove link"])(
  "R8-O: a refused %s keeps the message in the 88 px dialog without moving focus",
  (source) => {
    const fake = openDialog(source === "Remove link");
    const message = "This change could not be saved. Try again.";
    vi.spyOn(fake.session, "submit").mockReturnValue({
      ok: false,
      problem: { code: "UNAVAILABLE", requestId: "test", retryable: true, message },
    });
    if (source === "picker")
      fireEvent.click(screen.getByRole("button", { name: "Link to object…" }));
    const dialog = screen.getByRole("dialog");
    const input = screen.getByRole("textbox");
    if (source === "URL") fireEvent.change(input, { target: { value: "https://example.org/" } });
    const name = source === "picker" ? "Marketing" : source === "URL" ? "Save" : "Remove link";
    const button = screen.getByRole("button", { name });
    button.focus();
    // jsdom has no layout. Model a clipped lower pane with the action scrolled into view.
    Object.defineProperty(dialog, "clientHeight", { value: 88 });
    dialog.scrollTop = 130;
    const boxes = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this === dialog) return new DOMRect(0, 0, 320, 88);
      if (this === input) return new DOMRect(0, 66 - dialog.scrollTop, 294, 48);
      if (this.matches('[role="alert"]')) return new DOMRect(0, 118 - dialog.scrollTop, 294, 41);
      return new DOMRect();
    });
    try {
      fireEvent.click(button);
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toBe(message);
      expect(document.activeElement).toBe(button);
      const rect = alert.getBoundingClientRect();
      expect(rect.top).toBeGreaterThanOrEqual(0);
      expect(rect.bottom).toBeLessThanOrEqual(88);
      expect(input.getBoundingClientRect().bottom).toBeGreaterThan(0);
    } finally {
      boxes.mockRestore();
    }
  },
);
