import { expect, it } from "vitest";
import { size } from "@blanco/theme";
import {
  centreDelta,
  visibleWorld,
  mapTransform,
  mapToWorld,
  mapPanStep,
} from "./minimap-geometry";
it("X-03 maps the visible world and distant content to and from the overview", () => {
  const viewport = { width: 200, height: 100 };
  for (const zoom of [0.5, 1, 2]) {
    const view = visibleWorld({ zoom, offsetX: -100, offsetY: 40 }, viewport);
    expect(view).toEqual({ minX: 100 / zoom, minY: -40 / zoom, maxX: 300 / zoom, maxY: 60 / zoom });
    for (const content of [null, { minX: -400, minY: -100, maxX: -200, maxY: 400 }, view]) {
      const m = mapTransform(content, view);
      for (const b of [view, content ?? view]) {
        const x = m.x + b.minX * m.scale,
          y = m.y + b.maxY * m.scale;
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(size["minimap.height"]);
        const p = mapToWorld(m, x, y);
        expect(p.x).toBeCloseTo(b.minX);
        expect(p.y).toBeCloseTo(b.maxY);
      }
    }
  }
  expect(mapPanStep("ArrowRight", false)).toEqual({ dx: -size["target.min"], dy: 0 });
  expect(mapPanStep("ArrowUp", true)).toEqual({ dx: 0, dy: 10 * size["target.min"] });
});
it("X-03: known world bounds project into a padded 200 by 140 map and a click recentres both axes", () => {
  const map = mapTransform(
    { minX: -100, minY: 0, maxX: 100, maxY: 100 },
    { minX: 0, minY: 0, maxX: 100, maxY: 100 },
  );
  expect(map).toEqual({ scale: 0.92, x: 100, y: 24 });
  const point = mapToWorld(map, 54, 70);
  expect(point).toEqual({ x: -50, y: 50 });
  expect(
    centreDelta({ zoom: 2, offsetX: 0, offsetY: 0 }, { width: 200, height: 100 }, point),
  ).toEqual({ dx: 200, dy: -50 });
});
