import { describe, expect, it } from "vitest";
import type { Pose } from "@blanco/model";
import {
  boundsContainsPoint,
  boundsIntersects,
  pointsBounds,
  poseBounds,
  unionBounds,
} from "./bounds";
import { poseCorners } from "./transform";

const EPS = 1e-9;

describe("bounds", () => {
  it("poseBounds of a rotated pose contains all four corners and is tight", () => {
    const pose: Pose = { x: 10, y: 20, w: 30, h: 10, r: 0.6 };
    const box = poseBounds(pose);
    const corners = poseCorners(pose);

    for (const c of corners) {
      expect(c.x).toBeGreaterThanOrEqual(box.minX - EPS);
      expect(c.x).toBeLessThanOrEqual(box.maxX + EPS);
      expect(c.y).toBeGreaterThanOrEqual(box.minY - EPS);
      expect(c.y).toBeLessThanOrEqual(box.maxY + EPS);
    }

    expect(Math.min(...corners.map((c) => c.x))).toBeCloseTo(box.minX, 9);
    expect(Math.max(...corners.map((c) => c.x))).toBeCloseTo(box.maxX, 9);
    expect(Math.min(...corners.map((c) => c.y))).toBeCloseTo(box.minY, 9);
    expect(Math.max(...corners.map((c) => c.y))).toBeCloseTo(box.maxY, 9);
  });

  it("poseBounds of an axis-aligned pose matches [x, y, x+w, y+h]", () => {
    const box = poseBounds({ x: 5, y: -3, w: 20, h: 12, r: 0 });
    expect(box).toEqual({ minX: 5, minY: -3, maxX: 25, maxY: 9 });
  });

  it("unionBounds contains every input box and is tight", () => {
    const a = { minX: -4, minY: 2, maxX: 6, maxY: 8 };
    const b = { minX: 1, minY: -5, maxX: 12, maxY: 4 };
    const u = unionBounds([a, b]);
    expect(u).toEqual({ minX: -4, minY: -5, maxX: 12, maxY: 8 });
  });

  it("pointsBounds returns a tight literal box for unsorted points with negative coordinates", () => {
    const box = pointsBounds([
      { x: 4, y: -2 },
      { x: -12, y: 9 },
      { x: 0, y: -15 },
      { x: 7, y: 3 },
    ]);
    expect(box).toEqual({ minX: -12, minY: -15, maxX: 7, maxY: 9 });
  });

  it("unionBounds and pointsBounds return null for empty input, never zeros", () => {
    expect(unionBounds([])).toBeNull();
    expect(pointsBounds([])).toBeNull();
  });

  it("boundsContainsPoint and boundsIntersects handle edges and tolerance accurately", () => {
    const box = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
    expect(boundsContainsPoint(box, { x: 10, y: 5 })).toBe(true);
    expect(boundsContainsPoint(box, { x: 11, y: 5 })).toBe(false);
    expect(boundsContainsPoint(box, { x: 11, y: 5 }, 1)).toBe(true);

    expect(boundsIntersects(box, { minX: 10, minY: 0, maxX: 15, maxY: 5 })).toBe(true);
    expect(boundsIntersects(box, { minX: 11, minY: 0, maxX: 15, maxY: 5 })).toBe(false);
  });

  it("bounds functions do not mutate input objects", () => {
    const a = { minX: 1, minY: 2, maxX: 3, maxY: 4 };
    const b = { minX: 5, minY: 6, maxX: 7, maxY: 8 };
    const aCopy = { ...a };
    const bCopy = { ...b };
    const u = unionBounds([a, b]);
    expect(a).toEqual(aCopy);
    expect(b).toEqual(bCopy);
    expect(u).not.toBe(a);
    expect(u).not.toBe(b);
  });
});
