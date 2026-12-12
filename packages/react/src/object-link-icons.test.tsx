// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createEditor } from "@blanco/editor";
import { size } from "@blanco/theme";
import { ObjectLinkIcons } from "./object-link-icons";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";
import { TooltipProvider } from "./ui/tooltip";

afterEach(cleanup);

it("positions a nested link through both rotations without measuring unrelated shapes", () => {
  const frame = makeNode("frame", {
    type: "core.section",
    pose: { x: 100, y: 200, w: 200, h: 200, r: Math.PI / 2 },
    texts: { title: "Frame" },
  });
  const source = makeNode("source", {
    parentId: frame.id,
    type: "core.sticky",
    pose: { x: 20, y: 30, w: 100, h: 100, r: -Math.PI / 2 },
    props: { link: { kind: "node", id: frame.id } },
  });
  const scene = makeScene([source, frame, makeNode("unrelated")]);
  const editor = createEditor(createFakeSession({ scene }).session, {
    plugins: [],
    newId: () => "id",
  });
  const lookup = vi.spyOn(editor, "shape");
  const stage = { current: document.createElement("div") };
  Object.defineProperties(stage.current, {
    clientWidth: { value: 800 },
    clientHeight: { value: 600 },
  });
  function icons(zoom: number, phone = false, currentScene = scene) {
    return (
      <TooltipProvider>
        <ObjectLinkIcons
          editor={editor}
          scene={currentScene}
          camera={{ zoom, offsetX: 0, offsetY: 0 }}
          stage={stage}
          phone={phone}
        />
      </TooltipProvider>
    );
  }
  const { rerender } = render(icons(1));
  const button = screen.getByRole("button", { name: "Open link" });
  expect(button.title).toBe("Frame");
  expect(parseFloat(button.style.left)).toBeCloseTo(270 - size["target.chip"]);
  expect(parseFloat(button.style.top)).toBeCloseTo(220);
  rerender(icons(1, false, makeScene([source, { ...frame, pose: { ...frame.pose, x: 150 } }])));
  expect(parseFloat(button.style.left)).toBeCloseTo(320 - size["target.chip"]);
  expect(lookup).not.toHaveBeenCalled();

  // An 80px object fits the desktop target but crowds the larger phone target.
  rerender(icons(0.8));
  expect(screen.queryByRole("button")).toBeTruthy();
  rerender(icons(0.8, true));
  expect(screen.queryByRole("button")).toBeNull();
  rerender(icons(0.5));
  expect(screen.queryByRole("button")).toBeNull();
  editor.dispose();
});
