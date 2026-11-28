import { describe, expect, it } from "vitest";
import type { Point, Pose } from "@blanco/model";
import { hitToleranceInWorld } from "./camera";
import {
  distancePointToSegment,
  pointInPose,
  segmentIntersectsPose,
  segmentIntersectsSegment,
} from "./hit";
import { applyTransform, invertTransform, poseToTransform } from "./transform";
import type { Segment } from "./types";

describe("hit testing", () => {
  it("pointInPose agrees with transforming the point to local space and testing 0..w, 0..h", () => {
    const pose: Pose = { x: 15, y: -10, w: 30, h: 16, r: 0.75 };
    const inv = invertTransform(poseToTransform(pose));
    expect(inv.ok).toBe(true);
    if (!inv.ok) return;

    const samples: Point[] = [
      { x: 30, y: -2 },
      { x: 15, y: -10 },
      { x: 0, y: 0 },
      { x: 40, y: 5 },
      { x: 25, y: 10 },
    ];

    for (const p of samples) {
      const local = applyTransform(inv.value, p);
      const expected = local.x >= 0 && local.x <= pose.w && local.y >= 0 && local.y <= pose.h;
      expect(pointInPose(pose, p)).toBe(expected);
    }
  });

  it("pointInPose respects world tolerance converted from CSS pixels at zoom 0.5 and zoom 4", () => {
    const pose: Pose = { x: 0, y: 0, w: 20, h: 10, r: Math.PI / 4 };
    const t = poseToTransform(pose);

    for (const zoom of [0.5, 4]) {
      const tol = hitToleranceInWorld(4, zoom);
      expect(tol.ok).toBe(true);
      if (!tol.ok) continue;

      const worldPoint = applyTransform(t, { x: pose.w + 3 / zoom, y: pose.h / 2 });
      expect(pointInPose(pose, worldPoint, 0)).toBe(false);
      expect(pointInPose(pose, worldPoint, tol.value)).toBe(true);
    }
  });

  it("pointInPose and segmentIntersectsPose include closed rotated corners and exact edges while rejecting 1e-6 outside", () => {
    const pose: Pose = { x: 0, y: 0, w: 2, h: 2, r: Math.PI / 2 };
    expect(pointInPose(pose, { x: 0, y: 0 })).toBe(true);
    expect(segmentIntersectsPose({ a: { x: 0, y: 0 }, b: { x: 0, y: 0 } }, pose)).toBe(true);

    const scale = Math.max(pose.w, pose.h);
    expect(pointInPose(pose, { x: -1e-6 * scale, y: 1 })).toBe(false);
    expect(pointInPose({ x: 0, y: 0, w: 10, h: 5, r: 0 }, { x: 10 + 2, y: 2.5 }, 2)).toBe(true);
  });

  it("distancePointToSegment handles perpendicular projection, endpoints, underflow, and zero-length segments without NaN", () => {
    const seg: Segment = { a: { x: 0, y: 0 }, b: { x: 10, y: 0 } };
    expect(distancePointToSegment({ x: 4, y: 3 }, seg)).toBeCloseTo(3, 9);
    expect(distancePointToSegment({ x: -3, y: 4 }, seg)).toBeCloseTo(5, 9);
    expect(distancePointToSegment({ x: 13, y: -4 }, seg)).toBeCloseTo(5, 9);

    const tinySeg: Segment = { a: { x: 0, y: 0 }, b: { x: 1e-200, y: 0 } };
    expect(distancePointToSegment({ x: 5e-201, y: 0 }, tinySeg)).toBe(0);

    const zeroSeg: Segment = { a: { x: 2, y: 3 }, b: { x: 2, y: 3 } };
    const d = distancePointToSegment({ x: 5, y: 7 }, zeroSeg);
    expect(Number.isNaN(d)).toBe(false);
    expect(d).toBeCloseTo(5, 9);
  });

  it("segmentIntersectsSegment detects crossing, endpoint touch, parallel disjoint, and collinear overlap", () => {
    expect(
      segmentIntersectsSegment(
        { a: { x: 0, y: 0 }, b: { x: 4, y: 4 } },
        { a: { x: 0, y: 4 }, b: { x: 4, y: 0 } },
      ),
    ).toBe(true);
    expect(
      segmentIntersectsSegment(
        { a: { x: 0, y: 0 }, b: { x: 2, y: 0 } },
        { a: { x: 2, y: 0 }, b: { x: 2, y: 3 } },
      ),
    ).toBe(true);
    expect(
      segmentIntersectsSegment(
        { a: { x: 0, y: 0 }, b: { x: 4, y: 0 } },
        { a: { x: 0, y: 1 }, b: { x: 4, y: 1 } },
      ),
    ).toBe(false);
    expect(
      segmentIntersectsSegment(
        { a: { x: 0, y: 0 }, b: { x: 4, y: 0 } },
        { a: { x: 2, y: 0 }, b: { x: 6, y: 0 } },
      ),
    ).toBe(true);
    expect(
      segmentIntersectsSegment(
        { a: { x: 0, y: 0 }, b: { x: 2, y: 0 } },
        { a: { x: 3, y: 0 }, b: { x: 5, y: 0 } },
      ),
    ).toBe(false);
  });

  it("segmentIntersectsPose detects segments crossing, contained in, touching within tolerance, and missing a rotated pose", () => {
    const pose: Pose = { x: 10, y: 10, w: 20, h: 10, r: Math.PI / 6 };
    const t = poseToTransform(pose);
    const insideA = applyTransform(t, { x: 5, y: 5 });
    const insideB = applyTransform(t, { x: 15, y: 5 });
    const outsideTop = applyTransform(t, { x: 10, y: -5 });
    const outsideBottom = applyTransform(t, { x: 10, y: 15 });
    const nearEdgeA = applyTransform(t, { x: 2, y: -1.5 });
    const nearEdgeB = applyTransform(t, { x: 18, y: -1.5 });
    const farA = applyTransform(t, { x: -20, y: -20 });
    const farB = applyTransform(t, { x: 40, y: -20 });

    expect(segmentIntersectsPose({ a: insideA, b: insideB }, pose)).toBe(true);
    expect(segmentIntersectsPose({ a: outsideTop, b: outsideBottom }, pose)).toBe(true);
    expect(segmentIntersectsPose({ a: nearEdgeA, b: nearEdgeB }, pose, 0)).toBe(false);
    expect(segmentIntersectsPose({ a: nearEdgeA, b: nearEdgeB }, pose, 2)).toBe(true);
    expect(segmentIntersectsPose({ a: farA, b: farB }, pose, 2)).toBe(false);
  });

  it("hit functions are total on finite inputs and never mutate arguments", () => {
    const pose: Pose = { x: 1, y: 2, w: 3, h: 4, r: 0.2 };
    const seg: Segment = { a: { x: 0, y: 0 }, b: { x: 5, y: 5 } };
    const poseCopy = { ...pose };
    const segCopy = { a: { ...seg.a }, b: { ...seg.b } };

    expect(typeof pointInPose(pose, { x: 0, y: 0 })).toBe("boolean");
    expect(typeof segmentIntersectsPose(seg, pose)).toBe("boolean");
    expect(pose).toEqual(poseCopy);
    expect(seg).toEqual(segCopy);
  });
});
