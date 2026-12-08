// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SceneNode } from "@blanco/model";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";
import { useSelection } from "./hooks";

afterEach(cleanup);

function Selection() {
  const sel = useSelection();
  return <div data-testid="sel">{sel.join(",")}</div>;
}

it("ObjectList: arrow keys move focus, Enter selects, names come from accessibleName", () => {
  const nodes: SceneNode[] = [
    makeNode("sec", { type: "core.section", order: "a0", texts: { title: "Section A" } }),
    makeNode("r1", {
      type: "core.rect",
      parentId: "sec",
      order: "a1",
      texts: { label: "Rect 1" },
    }),
    makeNode("s1", { type: "core.sticky", order: "a2", texts: { body: "Sticky 1" } }),
  ];
  const fake = createFakeSession({ scene: makeScene(nodes) });
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Board.ObjectList />
      <Selection />
    </BoardProvider>,
  );

  const options = screen.getAllByRole("option");
  expect(options.map((o) => o.getAttribute("aria-label"))).toEqual([
    "Section: Section A",
    "Rectangle: Rect 1",
    "Sticky note: Sticky 1",
  ]);
  options[0]!.focus();
  fireEvent.keyDown(options[0]!, { key: "ArrowDown" });
  expect(document.activeElement).toBe(options[1]);
  fireEvent.keyDown(options[1]!, { key: "Enter" });
  expect(screen.getByTestId("sel").textContent).toBe("r1");
});

it("RV25-09: object list follows compareOrder, not array order", () => {
  const nodes: SceneNode[] = [
    makeNode("b", { type: "core.rect", order: "a4", texts: { label: "B" } }),
    makeNode("a", { type: "core.rect", order: "a1", texts: { label: "A" } }),
  ];
  const fake = createFakeSession({ scene: makeScene(nodes) });
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Board.ObjectList />
    </BoardProvider>,
  );
  expect(screen.getAllByRole("option").map((o) => o.getAttribute("aria-label"))).toEqual([
    "Rectangle: A",
    "Rectangle: B",
  ]);
});

it("P17: outline names a connector by its endpoints (Idea → Plan)", () => {
  const idea = makeNode("idea", { type: "core.sticky", order: "a1", texts: { body: "Idea" } });
  const plan = makeNode("plan", { type: "core.sticky", order: "a2", texts: { body: "Plan" } });
  const scene = {
    ...makeScene([idea, plan]),
    edges: [
      {
        id: "c1",
        type: "core.connector",
        v: 1,
        order: "a3",
        a: { kind: "bound" as const, target: "idea", portId: "e", fallback: { x: 160, y: 80 } },
        b: { kind: "bound" as const, target: "plan", portId: "w", fallback: { x: 0, y: 80 } },
        props: {},
        texts: {},
      },
    ],
  };
  const fake = createFakeSession({ scene });
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Board.ObjectList />
    </BoardProvider>,
  );
  const options = screen.getAllByRole("option");
  expect(options.map((o) => o.getAttribute("aria-label"))).toContain("Idea → Plan");
});
