// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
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
