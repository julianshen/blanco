import { describe, expect, it, vi } from "vitest";
import { createSceneIndex } from "@blanco/konva";
import { collectRuleSet } from "@blanco/editor";
import { makeNode, makeScene } from "./test-fake-session";
import { placeClearChip } from "./floating-placement";

const rules = collectRuleSet([]);
if (!rules.ok) throw new Error(rules.problem.message);
const shape = (type: string) => rules.value.shape(type);

describe("TASK-139 fix4 (2 & 3): placeClearChip", () => {
  it("places a chip among 2,000 objects using bounded spatial queries in under 5 ms", () => {
    const nodes = Array.from({ length: 2000 }, (_, i) =>
      makeNode(`n-${String(i)}`, {
        type: "core.rect",
        pose: { x: (i % 50) * 200, y: Math.floor(i / 50) * 200, w: 120, h: 80, r: 0 },
      }),
    );
    const index = createSceneIndex(shape);
    index.update(makeScene(nodes));
    const querySpy = vi.spyOn(index, "query");

    const boardBox = { x: 0, y: 0, width: 1440, height: 900 };
    const start = performance.now();
    const placed = placeClearChip(
      boardBox,
      { width: 220, height: 48 },
      60,
      [],
      index,
      { zoom: 1, offsetX: 0, offsetY: 0 },
      boardBox,
      new Set(["n-0"]),
    );
    const elapsed = performance.now() - start;

    expect(placed).toBeDefined();
    expect(elapsed).toBeLessThan(5);
    expect(querySpy.mock.calls.length).toBeLessThanOrEqual(8);
    index.dispose();
  });

  it("when a frame covers the viewport, falls back to a spot clear of the current match", () => {
    const frame = makeNode("frame", {
      type: "core.section",
      pose: { x: -200, y: -200, w: 2000, h: 1400, r: 0 },
    });
    const match = makeNode("match", {
      type: "core.sticky",
      pose: { x: 640, y: 80, w: 160, h: 160, r: 0 },
    });
    const index = createSceneIndex(shape);
    index.update(makeScene([frame, match]));

    const boardBox = { x: 0, y: 0, width: 1440, height: 900 };
    const chipSize = { width: 240, height: 48 };
    const placed = placeClearChip(
      boardBox,
      chipSize,
      60,
      [],
      index,
      { zoom: 1, offsetX: 0, offsetY: 0 },
      boardBox,
      new Set(["match"]),
    );

    expect(placed).toBeDefined();
    if (placed) {
      const overlapsMatch =
        placed.x < match.pose.x + match.pose.w &&
        placed.x + chipSize.width > match.pose.x &&
        placed.y < match.pose.y + match.pose.h &&
        placed.y + chipSize.height > match.pose.y;
      expect(overlapsMatch).toBe(false);
    }
    index.dispose();
  });
});
