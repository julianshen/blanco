import { describe, expect, it } from "vitest";
import { distancePointToSegment, thinPolyline } from "./index";

describe("thinPolyline", () => {
  it("keeps a single-point dot as a dot", () => {
    expect(thinPolyline([{ x: 10, y: 20 }])).toEqual([{ x: 10, y: 20 }]);
  });

  it("keeps endpoints, reduces points, and stays within tolerance", () => {
    // 200 points along a gentle curve with small jitter
    const points = Array.from({ length: 200 }, (_, i) => ({
      x: i * 2,
      y: Math.sin(i / 20) * 10 + (i % 2 === 0 ? 0.2 : -0.2),
    }));
    const tolerance = 1.5;
    const thinned = thinPolyline(points, tolerance);
    expect(thinned.length).toBeLessThan(points.length / 4);
    expect(thinned[0]).toEqual(points[0]);
    expect(thinned.at(-1)).toEqual(points.at(-1));

    // Every original point must be within tolerance of some segment in the thinned polyline.
    for (const p of points) {
      let minDist = Infinity;
      for (let i = 0; i < thinned.length - 1; i++) {
        const a = thinned[i];
        const b = thinned[i + 1];
        if (!a || !b) continue;
        const d = distancePointToSegment(p, { a, b });
        if (d < minDist) minDist = d;
      }
      expect(minDist).toBeLessThanOrEqual(tolerance + 1e-9);
    }
  });
});
