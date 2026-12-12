// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { BoardProvider, useBoardContext } from "./board-provider";
import { PHONE_TOOL } from "./phone-interaction";
import { createFakeSession, makeScene } from "./test-fake-session";

afterEach(cleanup);

it("X-08: phone line presets support free drags and taps, repeat, and exit on Escape", () => {
  const fake = createFakeSession({ scene: makeScene([]) });
  let board!: ReturnType<typeof useBoardContext>;
  function Probe() {
    board = useBoardContext();
    return null;
  }
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Probe />
    </BoardProvider>,
  );
  const { phone, editor } = board;
  editor.execute("core.tool.set", { tool: PHONE_TOOL }, "touch");
  phone.armLine("elbowArrow");
  const point = (phase: "down" | "up", x: number, y: number) => {
    editor.pointer(phase, {
      world: { x, y },
      pointerType: "touch",
      buttons: phase === "down" ? 1 : 0,
      targets: [],
      modifiers: { shift: false, alt: false, meta: false },
    });
  };
  point("down", 100, 100);
  point("up", 200, 200);
  expect(fake.submitted[0]?.ops).toMatchObject([
    { op: "edge.put", props: { route: "elbow", endArrow: "arrow" } },
  ]);
  expect(phone.read()).toMatchObject({ mode: "connect", source: null, linePreset: "elbowArrow" });
  point("down", 250, 100);
  point("up", 250, 100);
  point("down", 300, 200);
  point("up", 300, 200);
  expect(fake.submitted).toHaveLength(2);
  expect(phone.read().linePreset).toBe("elbowArrow");
  point("down", 400, 100);
  point("up", 400, 100);
  expect(phone.back()).toBe(true);
  expect(phone.read()).toMatchObject({ mode: "select", source: null, linePreset: undefined });
});
