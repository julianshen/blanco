// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createEditor } from "@blanco/editor";
import { useCanvasKeyboard } from "./canvas-keyboard";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

afterEach(cleanup);
it("X-05: navigation reuses reading order across optimistic snapshot wrappers until a scene change", () => {
  const fake = createFakeSession({ scene: makeScene([makeNode("a"), makeNode("b")]) });
  const session = {
    ...fake.session,
    snapshot: () => {
      const shot = fake.session.snapshot();
      return { ...shot, pendingIds: ["txn"], scene: { ...shot.scene } };
    },
  };
  const editor = createEditor(session, { plugins: [], newId: () => "id" });
  const lookup = vi.spyOn(editor, "shape");
  function Stage() {
    const keys = useCanvasKeyboard(editor, "core.select");
    return (
      <div
        tabIndex={0}
        data-testid="stage"
        data-blanco-stage=""
        onKeyDown={(e) => {
          keys.handle(e, e.target as Element, true);
        }}
      >
        {keys.ring}
      </div>
    );
  }
  const ui = render(<Stage />);
  const stage = screen.getByTestId("stage");
  fireEvent.keyDown(stage, { key: "Tab" });
  const first = lookup.mock.calls.length;
  expect(first).toBeGreaterThan(0);
  fireEvent.keyDown(document.activeElement!, { key: "Tab" });
  expect(lookup.mock.calls.length).toBe(first);
  act(() => {
    fake.emitScene(makeScene([makeNode("c")]));
  });
  fireEvent.keyDown(stage, { key: "Tab" });
  expect(document.activeElement?.getAttribute("data-blanco-keyboard-object")).toBe("c");
  ui.unmount();
  editor.dispose();
});

it("X-11: after pointer selection Tab leaves the stage for its quick-add buttons", () => {
  const fake = createFakeSession();
  const editor = createEditor(fake.session, { plugins: [], newId: () => "id" });
  const handled = vi.fn();
  function Stage() {
    const keys = useCanvasKeyboard(editor, "core.select");
    return (
      <div>
        <div
          tabIndex={0}
          data-testid="stage"
          data-blanco-stage=""
          onPointerDown={() => {
            keys.clear();
            editor.execute("core.select.set", { ids: ["n1"] }, "host");
          }}
          onKeyDown={(e) => {
            handled(keys.handle(e, e.target as Element, true));
          }}
        >
          {keys.ring}
        </div>
        <button data-blanco-quick-add="">Add above</button>
      </div>
    );
  }
  const ui = render(<Stage />);
  const stage = screen.getByTestId("stage");
  fireEvent.pointerDown(stage);
  expect(fireEvent.keyDown(stage, { key: "Tab" })).toBe(true);
  expect(handled).toHaveBeenCalledWith(false);
  expect(editor.view().selection).toEqual(["n1"]);
  ui.unmount();
  editor.dispose();
});
