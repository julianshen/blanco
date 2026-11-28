import { describe, expect, it } from "vitest";
import type { Point, Pose } from "@blanco/model";
import {
  IDENTITY_TRANSFORM,
  applyTransform,
  composeTransforms,
  invertTransform,
  poseCorners,
  poseToTransform,
  reparentPose,
  transformToPose,
  worldTransformOf,
} from "./transform";

const EPS = 1e-9;

function expectPointClose(actual: Point, expected: Point, eps = EPS): void {
  expect(Math.abs(actual.x - expected.x)).toBeLessThan(eps);
  expect(Math.abs(actual.y - expected.y)).toBeLessThan(eps);
}

describe("transform and pose math", () => {
  it("arch p5: pose {x:0, y:0, w:2, h:2, r:pi/2} maps local (0,0) to parent (2,0)", () => {
    const pose: Pose = { x: 0, y: 0, w: 2, h: 2, r: Math.PI / 2 };
    const t = poseToTransform(pose);
    expectPointClose(applyTransform(t, { x: 0, y: 0 }), { x: 2, y: 0 });
  });

  it("arch p5: rotation pivots clockwise about the local centre while x,y is unrotated top-left", () => {
    const pose: Pose = { x: 10, y: 20, w: 6, h: 4, r: Math.PI / 2 };
    const t = poseToTransform(pose);
    // Centre is (13, 22). Local (3, 2) is centre and stays fixed.
    expectPointClose(applyTransform(t, { x: 3, y: 2 }), { x: 13, y: 22 });
    // Local (0, 0) is (-3, -2) from centre -> clockwise 90 deg -> (+2, -3) -> (15, 19).
    expectPointClose(applyTransform(t, { x: 0, y: 0 }), { x: 15, y: 19 });
    // Local (6, 4) is (+3, +2) from centre -> (-2, +3) -> (11, 25).
    expectPointClose(applyTransform(t, { x: 6, y: 4 }), { x: 11, y: 25 });
  });

  it("arch p5: composeTransforms applies child then parent and is associative within 1e-9", () => {
    const a = poseToTransform({ x: 12, y: -5, w: 40, h: 20, r: 0.4 });
    const b = poseToTransform({ x: -3, y: 8, w: 18, h: 10, r: -0.9 });
    const c = poseToTransform({ x: 5, y: 6, w: 4, h: 8, r: 1.2 });

    const left = composeTransforms(composeTransforms(a, b), c);
    const right = composeTransforms(a, composeTransforms(b, c));
    for (let i = 0; i < 6; i++) {
      expect(Math.abs(left[i]! - right[i]!)).toBeLessThan(EPS);
    }

    const p: Point = { x: 2, y: 3 };
    const stepByStep = applyTransform(a, applyTransform(b, applyTransform(c, p)));
    expectPointClose(applyTransform(left, p), stepByStep);
  });

  it("arch p5: composeTransforms is not commutative for translation and rotation", () => {
    const translate = poseToTransform({ x: 10, y: 0, w: 2, h: 2, r: 0 });
    const rotate = poseToTransform({ x: 0, y: 0, w: 2, h: 2, r: Math.PI / 2 });
    const p: Point = { x: 0, y: 0 };

    const tr = applyTransform(composeTransforms(translate, rotate), p);
    const rt = applyTransform(composeTransforms(rotate, translate), p);
    const dist = Math.hypot(tr.x - rt.x, tr.y - rt.y);
    expect(dist).toBeGreaterThan(1);
  });

  it("arch p5: local -> world -> local round-trips within 1e-9 for rotated nested poses", () => {
    const grandparent: Pose = { x: 100, y: 50, w: 200, h: 120, r: 0.35 };
    const parent: Pose = { x: 25, y: 15, w: 80, h: 60, r: -0.7 };
    const child: Pose = { x: 10, y: 12, w: 30, h: 20, r: 1.1 };

    const world = worldTransformOf([grandparent, parent, child]);
    const inv = invertTransform(world);
    expect(inv.ok).toBe(true);
    if (!inv.ok) return;

    const local: Point = { x: 7.5, y: 14.25 };
    const inWorld = applyTransform(world, local);
    const roundTripped = applyTransform(inv.value, inWorld);
    expectPointClose(roundTripped, local);
  });

  it("arch p5 reparenting: moving into a rotated parent preserves all four world corners within 1e-9", () => {
    const oldParent: Pose = { x: 40, y: 30, w: 100, h: 80, r: 0.25 };
    const node: Pose = { x: 15, y: 20, w: 30, h: 12, r: 0.6 };
    const newParent: Pose = { x: -20, y: 60, w: 140, h: 90, r: -1.05 };

    const nodeWorld = worldTransformOf([oldParent, node]);
    const newParentWorld = worldTransformOf([newParent]);
    const reparented = reparentPose(nodeWorld, newParentWorld, { w: node.w, h: node.h });
    expect(reparented.ok).toBe(true);
    if (!reparented.ok) return;

    const afterWorld = composeTransforms(newParentWorld, poseToTransform(reparented.value));
    const localCorners = poseCorners({ x: 0, y: 0, w: node.w, h: node.h, r: 0 });
    for (const corner of localCorners) {
      expectPointClose(applyTransform(afterWorld, corner), applyTransform(nodeWorld, corner));
    }
  });

  it("arch p5 reparenting: moving out to the root (null parent) preserves all four world corners within 1e-9", () => {
    const oldParent: Pose = { x: 50, y: 70, w: 120, h: 60, r: 0.8 };
    const node: Pose = { x: 12, y: 8, w: 24, h: 16, r: -0.4 };

    const nodeWorld = worldTransformOf([oldParent, node]);
    const reparented = reparentPose(nodeWorld, null, { w: node.w, h: node.h });
    expect(reparented.ok).toBe(true);
    if (!reparented.ok) return;

    const afterWorld = poseToTransform(reparented.value);
    const localCorners = poseCorners({ x: 0, y: 0, w: node.w, h: node.h, r: 0 });
    for (const corner of localCorners) {
      expectPointClose(applyTransform(afterWorld, corner), applyTransform(nodeWorld, corner));
    }
  });

  it("transformToPose recovers a pose from a pure rotation plus translation within 1e-9", () => {
    const original: Pose = { x: -14.5, y: 33.25, w: 48, h: 22, r: 2.1 };
    const t = poseToTransform(original);
    const recovered = transformToPose(t, { w: original.w, h: original.h });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) return;

    expect(Math.abs(recovered.value.x - original.x)).toBeLessThan(EPS);
    expect(Math.abs(recovered.value.y - original.y)).toBeLessThan(EPS);
    expect(recovered.value.w).toBe(original.w);
    expect(recovered.value.h).toBe(original.h);
    expect(Math.abs(recovered.value.r - original.r)).toBeLessThan(EPS);
  });

  it("transformToPose rejects scaled, skewed, and reflected transforms with non-rigid-transform", () => {
    const scaled = [2, 0, 0, 2, 10, 20] as const;
    const nonUniform = [1, 0, 0, 1.5, 0, 0] as const;
    const col1NearBoundary = [1 + 0.75e-9, 0, 0, 1, 0, 0] as const;
    const skewed = [1, 0, 0.3, 1, 0, 0] as const;
    const reflected = [-1, 0, 0, 1, 0, 0] as const;

    for (const t of [scaled, nonUniform, col1NearBoundary, skewed, reflected]) {
      const res = transformToPose(t, { w: 10, h: 10 });
      expect(res).toEqual({ ok: false, error: "non-rigid-transform" });
    }
  });

  it("transformToPose rejects non-finite entries and avoids overflowing centre", () => {
    expect(transformToPose([1, 0, 0, 1, Number.NaN, 0], { w: 10, h: 10 })).toEqual({
      ok: false,
      error: "non-finite",
    });
    expect(transformToPose([1, 0, 0, 1, 1.7e308, 0], { w: 1.7e308, h: 2 })).toEqual({
      ok: true,
      value: { x: 1.7e308, y: 0, w: 1.7e308, h: 2, r: 0 },
    });
  });

  it("transformToPose rejects non-positive width or height with invalid-pose", () => {
    expect(transformToPose(IDENTITY_TRANSFORM, { w: 0, h: 10 })).toEqual({
      ok: false,
      error: "invalid-pose",
    });
    expect(transformToPose(IDENTITY_TRANSFORM, { w: 10, h: -5 })).toEqual({
      ok: false,
      error: "invalid-pose",
    });
  });

  it("invertTransform returns singular-matrix for a zero-determinant matrix instead of NaN", () => {
    const singular = [1, 2, 2, 4, 5, 6] as const;
    expect(invertTransform(singular)).toEqual({ ok: false, error: "singular-matrix" });

    const nonFinite = [1, 0, 0, Number.POSITIVE_INFINITY, 0, 0] as const;
    expect(invertTransform(nonFinite)).toEqual({ ok: false, error: "non-finite" });
  });

  it("IDENTITY_TRANSFORM is frozen at runtime and worldTransformOf([]) stays identity after mutation attempt", () => {
    expect(Object.isFrozen(IDENTITY_TRANSFORM)).toBe(true);
    expect(() => {
      Object.assign(IDENTITY_TRANSFORM, { 4: 123 });
    }).toThrow(TypeError);
    expect(worldTransformOf([])).toEqual([1, 0, 0, 1, 0, 0]);
  });

  it("transform functions do not mutate input objects and return fresh values", () => {
    const pose: Pose = { x: 1, y: 2, w: 10, h: 20, r: 0.5 };
    const pt: Point = { x: 3, y: 4 };
    const poseCopy = { ...pose };
    const ptCopy = { ...pt };

    const t = poseToTransform(pose);
    const out = applyTransform(t, pt);
    expect(pose).toEqual(poseCopy);
    expect(pt).toEqual(ptCopy);
    expect(out).not.toBe(pt);
    expect(worldTransformOf([])).not.toBe(IDENTITY_TRANSFORM);
  });
});
