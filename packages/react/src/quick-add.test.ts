import { describe, expect, it } from "vitest";
import { handleMetrics } from "@blanco/konva";
import { size } from "@blanco/theme";
import { freePlace } from "./floating-placement";
import { sideArea } from "./quick-add";

describe("TASK-170 dot inset in review 8 corner case", () => {
  it("places a quick-add dot flush with its object edge (clearance 0 +/- 0.5 px)", () => {
    const area = { x: 0, y: 0, width: 390, height: 844 };
    const bounds = { left: 200, right: 334, top: 100, bottom: 220 };
    const target = size["target.min"];
    const handleInset = target / 2 + handleMetrics.touchHit / 2;
    const preferred = {
      x: bounds.right + handleInset - target / 2,
      y: bounds.top + (bounds.bottom - bounds.top) * 0.75 - target / 2,
      width: target,
      height: target,
    };

    const position = freePlace(sideArea(area, bounds, "right"), preferred, []);
    expect(position).toBeDefined();
    const clearance = position!.x - bounds.right;
    expect(Math.abs(clearance)).toBeLessThanOrEqual(0.5);
  });
});
