// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Konva from "konva";
import { createSceneIndex } from "./scene-index";
import { drawPresence, type StagePresenceMember } from "./presence-overlay";

function installCanvas(): void {
  const noop = new Proxy(
    {
      canvas: null as unknown as HTMLCanvasElement,
      measureText: (text: string) => ({ width: text.length * 7 }),
      createImageData: () => ({ data: new Uint8ClampedArray(4) }),
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    } as unknown as CanvasRenderingContext2D,
    {
      get(target, property) {
        if (property in target) return Reflect.get(target, property) as unknown;
        return () => undefined;
      },
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(noop);
}

beforeEach(() => {
  installCanvas();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function makeMember(
  actorId: string,
  name: string,
  color: StagePresenceMember["color"],
  x: number,
  y: number,
): StagePresenceMember {
  return {
    actorId,
    name,
    color,
    value: {
      cursor: { x, y },
      selection: [],
      device: "desktop",
    },
  };
}

describe("§3.6 presence-overlay clamping and collision stacking", () => {
  it("clamps cursor chips at least 8 px inside all viewport edges", () => {
    const layer = new Konva.Layer();
    const index = createSceneIndex(() => undefined);
    const camera = { zoom: 1, offsetX: 0, offsetY: 0 };

    drawPresence(
      layer,
      [
        makeMember("a", "TopLeft", "presence.2", -20, -30),
        makeMember("b", "BottomRight", "presence.3", 395, 295),
      ],
      index,
      camera,
      { width: 400, height: 300 },
    );

    const chips = layer.find<Konva.Label>(".presence-chip");
    expect(chips).toHaveLength(2);
    for (const chip of chips) {
      const text = chip.getText();
      expect(chip.x()).toBeGreaterThanOrEqual(8);
      expect(chip.y()).toBeGreaterThanOrEqual(8);
      expect(chip.x() + text.width()).toBeLessThanOrEqual(400 - 8);
      expect(chip.y() + text.height()).toBeLessThanOrEqual(300 - 8);
    }
    layer.destroy();
  });

  it("stacks colliding chips in roster order and collapses overflow into a +N count", () => {
    const layer = new Konva.Layer();
    const index = createSceneIndex(() => undefined);
    const camera = { zoom: 1, offsetX: 0, offsetY: 0 };

    drawPresence(
      layer,
      [
        makeMember("m1", "Alice", "presence.2", 100, 100),
        makeMember("m2", "Bob", "presence.3", 100, 100),
        makeMember("m3", "Cara", "presence.4", 100, 100),
        makeMember("m4", "Dan", "presence.5", 100, 100),
        makeMember("m5", "Eve", "presence.6", 100, 100),
      ],
      index,
      camera,
      { width: 400, height: 300 },
    );

    const chips = layer.find<Konva.Label>(".presence-chip");
    expect(chips.map((c) => c.getText().text())).toEqual(["Alice", "Bob", "Cara"]);
    const [c0, c1, c2] = chips;
    if (!c0 || !c1 || !c2) throw new Error("Expected 3 stacked chips");
    expect(c1.y()).toBeGreaterThan(c0.y() + c0.getText().height());
    expect(c2.y()).toBeGreaterThan(c1.y() + c1.getText().height());

    const overflow = layer.find<Konva.Label>(".presence-overflow");
    expect(overflow).toHaveLength(1);
    expect(overflow[0]?.getText().text()).toBe("+2");
    layer.destroy();
  });
});
