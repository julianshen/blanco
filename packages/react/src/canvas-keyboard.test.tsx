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
  act(() => fake.emitScene(makeScene([makeNode("c")])));
  fireEvent.keyDown(stage, { key: "Tab" });
  expect(document.activeElement?.getAttribute("data-blanco-keyboard-object")).toBe("c");
  ui.unmount();
  editor.dispose();
});
