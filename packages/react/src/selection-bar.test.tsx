// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Editor, Plugin, ToolPointer } from "@blanco/editor";
import type { SceneNode } from "@blanco/model";
import { BoardProvider, useBoardContext } from "./board-provider";
import { SelectionBar } from "./selection-bar";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

afterEach(cleanup);

const pointer: ToolPointer = {
  world: { x: 20, y: 20 },
  pointerType: "mouse",
  buttons: 1,
  modifiers: { alt: false, meta: false, shift: false },
  targets: ["sticky"],
};

const statePlugin: Plugin = {
  manifest: {
    id: "test.state",
    version: "1.0.0",
    sdkMajor: 1,
    shapeTypes: [],
    commands: ["test.state.focus"],
    requires: [],
    optional: [],
  },
  activate(registry) {
    const tool = registry.registerTool({
      id: "test.state.preview",
      onPointerDown(context) {
        context.setPreview({ nodes: [], edges: [] });
      },
      onPointerMove: () => undefined,
      onPointerUp(context) {
        context.setPreview(null);
      },
      cancel(context) {
        context.setPreview(null);
      },
    });
    if (!tool.ok) return tool;
    const focus = registry.registerCommand({
      id: "test.state.focus",
      describe: () => "Focus text",
      availability: () => ({ available: true }),
      run(context) {
        context.setView({ focus: { nodeId: "sticky", field: "body" } });
        return { ok: true, value: { affected: [] } };
      },
    });
    if (!focus.ok) return focus;
    return {
      ok: true,
      value: () => {
        tool.value();
        focus.value();
      },
    };
  },
};

let editor: Editor | undefined;

function Harness({
  ids,
  label = "select",
}: {
  readonly ids: readonly string[];
  readonly label?: string;
}) {
  const context = useBoardContext();
  editor = context.editor;
  return (
    <div data-blanco-board="">
      <div data-blanco-stage="" tabIndex={0} />
      <button
        type="button"
        onClick={() => {
          context.editor.execute("core.select.set", { ids: [...ids] }, "host");
        }}
      >
        {label}
      </button>
      <SelectionBar />
    </div>
  );
}

function renderBar(
  nodes: readonly SceneNode[],
  ids: readonly string[] = nodes.map((node) => node.id),
  plugins: readonly Plugin[] = [],
) {
  const fake = createFakeSession({ scene: makeScene(nodes), role: "editor" });
  const submit = vi.spyOn(fake.session, "submit");
  render(
    <BoardProvider session={fake.session} plugins={plugins}>
      <Harness ids={ids} />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByText("select"));
  return { fake, submit };
}

it("R-28, G-13: the bar sits above the selection and flips near the top edge", () => {
  const node = makeNode("sticky", {
    type: "core.sticky",
    pose: { x: 20, y: 300, w: 160, h: 160, r: 0 },
  });
  const { fake } = renderBar([node]);
  const bar = screen.getByRole("toolbar", { name: "Selection style" });
  expect(bar.getAttribute("data-flipped")).toBeNull();
  expect(Number.parseFloat(bar.style.top)).toBeLessThan(300);

  act(() => {
    fake.emitScene(makeScene([{ ...node, pose: { ...node.pose, y: 10 } }]));
  });
  expect(
    screen.getByRole("toolbar", { name: "Selection style" }).getAttribute("data-flipped"),
  ).toBe("");
  expect(
    Number.parseFloat(screen.getByRole("toolbar", { name: "Selection style" }).style.top),
  ).toBeGreaterThan(10);
});

it("hard rule 3: two boards on one page have independent selection bars", () => {
  const left = createFakeSession({ scene: makeScene([makeNode("left")]) });
  const right = createFakeSession({ scene: makeScene([makeNode("right")]) });
  render(
    <>
      <section aria-label="Left board">
        <BoardProvider session={left.session} plugins={[]}>
          <Harness ids={["left"]} label="select left" />
        </BoardProvider>
      </section>
      <section aria-label="Right board">
        <BoardProvider session={right.session} plugins={[]}>
          <Harness ids={["right"]} label="select right" />
        </BoardProvider>
      </section>
    </>,
  );
  fireEvent.click(screen.getByText("select left"));
  expect(screen.getAllByRole("toolbar", { name: "Selection style" })).toHaveLength(1);
  fireEvent.click(screen.getByText("select right"));
  expect(screen.getAllByRole("toolbar", { name: "Selection style" })).toHaveLength(2);
});

it("R-28, G-13: Fill applies one transaction across three stickies and shows Mixed", async () => {
  const nodes = [
    makeNode("a", { type: "core.sticky", props: { color: "yellow" } }),
    makeNode("b", { type: "core.sticky", props: { color: "yellow" } }),
    makeNode("c", { type: "core.sticky", props: { color: "purple" } }),
  ];
  const { submit } = renderBar(nodes);
  fireEvent.click(screen.getByRole("button", { name: "Fill" }));
  expect(await screen.findByText("Mixed")).toBeTruthy();
  fireEvent.click(screen.getByRole("menuitem", { name: "Purple" }));
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit.mock.calls[0]?.[0]).toEqual([
    { op: "field.set", target: "node", id: "a", path: ["color"], value: "purple" },
    { op: "field.set", target: "node", id: "b", path: ["color"], value: "purple" },
    { op: "field.set", target: "node", id: "c", path: ["color"], value: "purple" },
  ]);
});

it("R-28, G-13: Move to frame uses the existing non-drag move path", async () => {
  const section = makeNode("review", {
    type: "core.section",
    texts: { title: "Review" },
    pose: { x: 0, y: 0, w: 800, h: 600, r: 0 },
  });
  const sticky = makeNode("sticky", { type: "core.sticky" });
  const { submit } = renderBar([section, sticky], ["sticky"]);
  fireEvent.click(screen.getByRole("button", { name: "Selection actions" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Move to frame…" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Review" }));
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit.mock.calls[0]?.[0]).toEqual([
    {
      op: "node.place",
      id: "sticky",
      parentId: "review",
      order: "h",
      pose: { ...sticky.pose, x: 16, y: 16 },
      between: { after: null, before: null },
    },
  ]);
});

it("hard rule 6, Q-04: the bar hides during a drag and while editing text", () => {
  const node = makeNode("sticky", {
    type: "core.sticky",
    pose: { x: 20, y: 300, w: 160, h: 160, r: 0 },
  });
  renderBar([node], ["sticky"], [statePlugin]);
  expect(screen.getByRole("toolbar", { name: "Selection style" })).toBeTruthy();
  act(() => {
    editor?.execute("core.tool.set", { tool: "test.state.preview" }, "host");
    editor?.pointer("down", pointer);
  });
  expect(screen.queryByRole("toolbar", { name: "Selection style" })).toBeNull();
  act(() => {
    editor?.pointer("up", pointer);
    editor?.execute("test.state.focus", {}, "host");
  });
  expect(screen.queryByRole("toolbar", { name: "Selection style" })).toBeNull();
});

it("Q-04: Alt+Enter reaches the bar, arrows move, Escape returns to the stage", () => {
  const node = makeNode("sticky", {
    type: "core.sticky",
    props: { color: "yellow" },
    pose: { x: 20, y: 300, w: 160, h: 160, r: 0 },
  });
  renderBar([node]);
  fireEvent.keyDown(document, { key: "Enter", altKey: true });
  const fill = screen.getByRole("button", { name: "Fill" });
  expect(document.activeElement).toBe(fill);
  fireEvent.keyDown(fill, { key: "ArrowRight" });
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Selection actions" }));
  fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
  expect(document.activeElement).toBe(document.querySelector("[data-blanco-stage]"));
});

it("R-28, G-13: a multi-selection exposes Align and its distribute commands", async () => {
  const nodes = [makeNode("a"), makeNode("b"), makeNode("c")];
  renderBar(nodes);
  fireEvent.click(screen.getByRole("button", { name: "Align" }));
  const menu = await screen.findByRole("menu", { name: "Align" });
  expect(within(menu).getByRole("menuitem", { name: "Left" })).toBeTruthy();
  expect(within(menu).getByRole("menuitem", { name: "Distribute horizontally" })).toBeTruthy();
});

it("P10 & P12: lock button unlocks and disabled selection menu items have aria-disabled", () => {
  const locked = makeNode("locked-1", { type: "core.sticky", locked: true });
  const { fake } = renderBar([locked]);
  const unlock = screen.getByRole("button", { name: "Unlock" });
  expect(unlock.getAttribute("title")).toBe("Unlock");
  fireEvent.click(unlock);
  expect(fake.submitted.some((s) => s.ops.some((op) => op.op === "node.lock" && !op.locked))).toBe(
    true,
  );

  fireEvent.click(screen.getByRole("button", { name: "Selection actions" }));
  const del = screen.getByRole("menuitem", { name: /Delete/u });
  expect(del.getAttribute("aria-disabled")).toBe("true");
});
